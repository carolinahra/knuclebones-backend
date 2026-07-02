import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import type { AddressInfo } from 'net'
import { MatchHandler, ForfeitTracker } from './match.handler'
import { container } from '../../shared/container'
import { SessionExpiredException } from '../../shared/exceptions'
import { fn, assertCalledWith, assertNotCalled } from '../../test-utils/mock'

const GRACE_MS = 50

const mockMatchService = {
  getGameState: fn().mockResolvedValue({}),
  getById: fn(),
  forfeitMatch: fn(),
  setDisconnectDeadline: fn().mockResolvedValue(undefined),
  clearDisconnectDeadline: fn().mockResolvedValue(false),
  resolveExpiredForfeit: fn().mockResolvedValue(null),
  expireMatch: fn().mockResolvedValue(undefined),
}
const mockPlayerService = {
  validateExists: fn().mockResolvedValue(true),
}

function createTestServer(): Promise<{ port: number; close: () => Promise<void>; tracker: ForfeitTracker }> {
  return new Promise(resolve => {
    const httpServer = createServer()
    const io = new Server(httpServer)

    io.use(async (socket, next) => {
      try {
        await mockPlayerService.validateExists(socket.handshake.auth?.uuid)
        next()
      } catch (e) {
        next(e as Error)
      }
    })

    const tracker = new ForfeitTracker()
    io.on('connection', socket => {
      new MatchHandler(io, socket, container.exceptionService, mockMatchService as any, GRACE_MS, tracker).register()
    })

    httpServer.listen(0, () => {
      const port = (httpServer.address() as AddressInfo).port
      resolve({ port, tracker, close: () => new Promise(r => httpServer.close(() => r())) })
    })
  })
}

function connect(port: number, uuid: string): ClientSocket {
  return Client(`http://localhost:${port}`, { auth: { uuid }, transports: ['websocket'], reconnection: false })
}

describe('MatchHandler grace period enforcement', () => {
  let port: number
  let close: () => Promise<void>
  let tracker: ForfeitTracker
  let clientA: ClientSocket
  let clientA2: ClientSocket
  let clientB: ClientSocket

  beforeEach(async () => {
    ;({ port, close, tracker } = await createTestServer())
  })

  afterEach(async () => {
    if (clientA?.connected) clientA.disconnect()
    if (clientA2?.connected) clientA2.disconnect()
    if (clientB?.connected) clientB.disconnect()
    // Wait for server to process pending disconnects (and any schedule() calls)
    // before cancelAll(). cancelAll() now tracks every timer ID ever scheduled,
    // so even overwritten/leaked timers are cancelled.
    await new Promise(r => setTimeout(r, 20))
    tracker.cancelAll()
    await close()
    Object.values(mockMatchService).forEach(m => (m as any).mockReset?.())
    Object.values(mockPlayerService).forEach(m => (m as any).mockReset?.())
    mockMatchService.getGameState.mockResolvedValue({})
    mockMatchService.setDisconnectDeadline.mockResolvedValue(undefined)
    mockMatchService.clearDisconnectDeadline.mockResolvedValue(false)
    mockMatchService.resolveExpiredForfeit.mockResolvedValue(null)
    mockMatchService.expireMatch.mockResolvedValue(undefined)
    mockPlayerService.validateExists.mockResolvedValue(true)
  })

  it('forfeits the match in favor of the opponent once the grace period elapses without reconnect', async () => {
    mockMatchService.forfeitMatch.mockResolvedValue({ winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })

    clientA = connect(port, 'uuid-A')
    clientB = connect(port, 'uuid-B')
    await Promise.all([
      new Promise<void>(r => clientA.on('connect', r)),
      new Promise<void>(r => clientB.on('connect', r)),
    ])

    clientA.emit('join_game', { matchId: 1 })
    clientB.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))

    const forfeited = new Promise<any>(resolve => {
      clientB.on('match_forfeited', resolve)
    })

    clientA.disconnect()

    const result = await forfeited
    assertCalledWith(mockMatchService.forfeitMatch, 1, 'uuid-A')
    assert.deepStrictEqual(result, { winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })
  })

  it('cancels the forfeit and notifies the room when the disconnected player rejoins before the grace period elapses', async () => {
    mockMatchService.clearDisconnectDeadline.mockResolvedValue(true)

    clientA = connect(port, 'uuid-A')
    clientB = connect(port, 'uuid-B')
    await Promise.all([
      new Promise<void>(r => clientA.on('connect', r)),
      new Promise<void>(r => clientB.on('connect', r)),
    ])

    clientA.emit('join_game', { matchId: 1 })
    clientB.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))

    const reconnected = new Promise<void>(resolve => {
      clientB.on('opponent_reconnected', () => resolve())
    })

    clientA.disconnect()

    clientA = connect(port, 'uuid-A')
    await new Promise<void>(r => clientA.on('connect', r))
    clientA.emit('join_game', { matchId: 1 })

    await reconnected
    await new Promise(r => setTimeout(r, GRACE_MS + 30))

    assertNotCalled(mockMatchService.forfeitMatch)
  })

  it('forfeits immediately when a player explicitly leaves the game, with no grace period', async () => {
    mockMatchService.forfeitMatch.mockResolvedValue({ winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })

    clientA = connect(port, 'uuid-A')
    clientB = connect(port, 'uuid-B')
    await Promise.all([
      new Promise<void>(r => clientA.on('connect', r)),
      new Promise<void>(r => clientB.on('connect', r)),
    ])

    clientA.emit('join_game', { matchId: 1 })
    clientB.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))

    const forfeited = new Promise<any>(resolve => clientB.on('match_forfeited', resolve))
    clientA.emit('leave_game', { matchId: 1 })

    const result = await forfeited
    assertCalledWith(mockMatchService.forfeitMatch, 1, 'uuid-A')
    assert.deepStrictEqual(result, { winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })
  })

  it('does not start a forfeit timer when the disconnecting socket has another active tab in the same match', async () => {
    clientA = connect(port, 'uuid-A')
    clientA2 = connect(port, 'uuid-A')
    clientB = connect(port, 'uuid-B')
    await Promise.all([
      new Promise<void>(r => clientA.on('connect', r)),
      new Promise<void>(r => clientA2.on('connect', r)),
      new Promise<void>(r => clientB.on('connect', r)),
    ])

    clientA.emit('join_game', { matchId: 1 })
    clientA2.emit('join_game', { matchId: 1 })
    clientB.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))

    const disconnectedEvents: unknown[] = []
    clientB.on('opponent_disconnected', d => disconnectedEvents.push(d))

    clientA.disconnect()
    await new Promise(r => setTimeout(r, GRACE_MS + 30))

    assert.strictEqual(disconnectedEvents.length, 0)
    assertNotCalled(mockMatchService.forfeitMatch)
  })

  it('emits opponent_reconnected when disconnect fires during join_game async awaits (race condition)', async () => {
    // Simulates: A's new socket sends join_game, then A's old socket disconnect fires
    // while join_game is suspended at the Redis await. The late cancel() must catch it.
    mockMatchService.forfeitMatch.mockResolvedValue(null)

    clientA = connect(port, 'uuid-A')
    clientB = connect(port, 'uuid-B')
    await Promise.all([
      new Promise<void>(r => clientA.on('connect', r)),
      new Promise<void>(r => clientB.on('connect', r)),
    ])

    clientB.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))  // B joins completely (consumes default mock)

    // Set blocking mock NOW so only A's join_game is paused
    let resolveDeadlineClear!: (v: boolean) => void
    mockMatchService.clearDisconnectDeadline.mockReturnValueOnce(
      new Promise<boolean>(res => { resolveDeadlineClear = res })
    )

    // Use opponent_disconnected (emitted by disconnect handler) as the reliable
    // signal that the timer has been scheduled — stronger than a fixed sleep.
    const disconnectProcessed = new Promise<void>(r => clientB.once('opponent_disconnected', r))

    clientA.emit('join_game', { matchId: 1 })
    await new Promise(r => setTimeout(r, 20))  // ensure join_game has reached the await

    clientA.disconnect()
    await disconnectProcessed  // timer is now definitely scheduled

    resolveDeadlineClear(false)  // unblock join_game; late cancel() finds the timer

    const reconnected = await new Promise<void>((resolve, reject) => {
      clientB.on('opponent_reconnected', () => resolve())
      setTimeout(() => reject(new Error('timeout waiting for opponent_reconnected')), 500)
    })
    void reconnected
    assertNotCalled(mockMatchService.forfeitMatch)
  })

  it('resolves an already-expired forfeit deadline lazily on join_game, e.g. after a server restart', async () => {
    mockMatchService.resolveExpiredForfeit.mockResolvedValue({ winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })

    clientB = connect(port, 'uuid-B')
    await new Promise<void>(r => clientB.on('connect', r))

    const forfeited = new Promise<any>(resolve => clientB.on('match_forfeited', resolve))
    clientB.emit('join_game', { matchId: 1 })

    const result = await forfeited
    assert.deepStrictEqual(result, { winnerUuid: 'uuid-B', loserUuid: 'uuid-A' })
    assertNotCalled(mockMatchService.getGameState)
  })

  it('tells a late-joining client the match already ended instead of a generic error', async () => {
    mockMatchService.getGameState.mockRejectedValueOnce(new SessionExpiredException())
    mockMatchService.getById.mockResolvedValue({ status: 'abandoned', winnerUuid: 'uuid-B' })

    clientA = connect(port, 'uuid-A')
    await new Promise<void>(r => clientA.on('connect', r))

    const ended = new Promise<any>(resolve => clientA.on('match_already_ended', resolve))
    const errored = new Promise<any>(resolve => clientA.on('error', resolve))
    clientA.emit('join_game', { matchId: 1 })

    const result = await Promise.race([ended, errored.then(() => { throw new Error('got generic error instead') })])
    assert.deepStrictEqual(result, { status: 'abandoned', winnerUuid: 'uuid-B' })
  })
})
