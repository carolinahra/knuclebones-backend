import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import type { AddressInfo } from 'net'
import { LobbyHandler } from './lobby.handler'
import type { QueueEntry } from '../../shared/types'
import { container } from '../../shared/container'

const mockLobbyService = vi.hoisted(() => ({
  join: vi.fn(),
  leave: vi.fn(),
}))
const mockPlayerService = vi.hoisted(() => ({
  validateExists: vi.fn().mockResolvedValue(true),
  getByUuid: vi.fn(),
}))
const mockMatchService = vi.hoisted(() => ({
  createMatch: vi.fn(),
}))

function createTestServer(): Promise<{ port: number; close: () => Promise<void> }> {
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

    io.on('connection', socket => {
      new LobbyHandler(io, socket, mockLobbyService as any, mockPlayerService as any, mockMatchService as any, container.exceptionService).register()
    })

    httpServer.listen(0, () => {
      const port = (httpServer.address() as AddressInfo).port
      resolve({ port, close: () => new Promise(r => httpServer.close(() => r())) })
    })
  })
}

describe('LobbyHandler', () => {
  let port: number
  let close: () => Promise<void>
  let clientA: ClientSocket
  let clientB: ClientSocket

  beforeAll(async () => {
    ;({ port, close } = await createTestServer())
  })

  afterAll(() => close())

  afterEach(() => {
    if (clientA?.connected) clientA.disconnect()
    if (clientB?.connected) clientB.disconnect()
    vi.clearAllMocks()
    mockPlayerService.validateExists.mockResolvedValue(true)
  })

  it('broadcasts lobby_count when player joins with no waiter', () => {
    mockLobbyService.join.mockResolvedValue({ status: 'queued', count: 2 })

    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('lobby_count', ({ count }) => {
        expect(count).toBe(2)
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 50 })
      })
    })
  })

  it('emits error when join_queue params are invalid', () => {
    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('error', ({ code }) => {
        expect(code).toBe('INVALID_QUEUE_PARAMS')
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('join_queue', { gridSize: 99, bestOf: 1, coinsBet: 50 })
      })
    })
  })

  it('emits error when player is already in queue', () => {
    mockLobbyService.join.mockResolvedValue({ status: 'already_queued' })

    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('error', ({ code }) => {
        expect(code).toBe('ALREADY_IN_QUEUE')
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 50 })
      })
    })
  })

  it('emits error instead of crashing when lobbyService.join rejects', () => {
    mockLobbyService.join.mockRejectedValue(new Error('redis down'))

    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('error', ({ code }) => {
        expect(code).toBe('INTERNAL_ERROR')
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 50 })
      })
    })
  })

  it('emits match_found to both players when matched', () => {
    const fakePlayer = { id: 1, uuid: 'uuid-A', username: 'Test' }
    mockPlayerService.getByUuid.mockResolvedValue(fakePlayer)
    mockMatchService.createMatch.mockResolvedValue({ matchId: 42, gameState: {} })

    return new Promise<void>((resolve, reject) => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })

      clientA.on('connect', () => {
        mockLobbyService.join
          .mockResolvedValueOnce({ status: 'queued', count: 1 })
          .mockResolvedValueOnce({
            status: 'matched',
            opponent: {
              uuid: 'uuid-A',
              socketId: clientA.id as string,
              gridSize: 3,
              bestOf: 1,
              coinsBet: 50,
            } satisfies QueueEntry,
          })

        clientA.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 50 })
      })

      clientA.on('lobby_count', () => {
        clientB = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-B' } })

        clientB.on('match_found', ({ matchId, opponentUuid }) => {
          expect(matchId).toBe(42)
          expect(opponentUuid).toBe('uuid-A')
          done()
        })

        clientB.on('connect', () => {
          clientB.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 50 })
        })
      })

      let matched = 0
      const done = () => { if (++matched === 2) resolve() }

      clientA.on('match_found', ({ matchId, opponentUuid }) => {
        expect(matchId).toBe(42)
        expect(opponentUuid).toBe('uuid-B')
        done()
      })

      setTimeout(() => reject(new Error('timeout')), 3000)
    })
  })

  it('emits error instead of crashing when lobbyService.leave rejects on leave_queue', () => {
    mockLobbyService.leave.mockRejectedValue(new Error('redis down'))

    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('error', ({ code }) => {
        expect(code).toBe('INTERNAL_ERROR')
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('leave_queue')
      })
    })
  })

  it('does not crash the process when lobbyService.leave rejects on disconnect', async () => {
    mockLobbyService.leave.mockRejectedValue(new Error('redis down'))
    const onUnhandledRejection = vi.fn()
    process.on('unhandledRejection', onUnhandledRejection)

    clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
    await new Promise<void>(resolve => clientA.on('connect', resolve))
    clientA.disconnect()
    await new Promise(r => setTimeout(r, 50))

    process.off('unhandledRejection', onUnhandledRejection)
    expect(onUnhandledRejection).not.toHaveBeenCalled()
  })

  it('broadcasts lobby_count on leave_queue', () => {
    mockLobbyService.leave.mockResolvedValue({ count: 1 })

    return new Promise<void>(resolve => {
      clientA = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-A' } })
      clientA.on('lobby_count', ({ count }) => {
        expect(count).toBe(1)
        resolve()
      })
      clientA.on('connect', () => {
        clientA.emit('leave_queue')
      })
    })
  })
})
