import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import { KnuckleBonesHarness } from './utils/harness'

const GRACE_MS = 200

describe('Forfeit / Disconnect', () => {
  const harness = new KnuckleBonesHarness({ graceMs: GRACE_MS })
  before(() => harness.setup())
  afterEach(() => harness.cleanDb())
  after(() => harness.teardown())

  async function createPlayer(): Promise<{ uuid: string }> {
    const uuid = randomUUID()
    await harness.dbAsker.insertPlayer(uuid)
    return { uuid }
  }

  async function createPvpMatch(player1Uuid: string, player2Uuid: string): Promise<number> {
    return harness.dbAsker.insertMatch(player1Uuid, player2Uuid, 'pvp_private')
  }

  function connect(uuid: string): ClientSocket {
    return Client(harness.socketUrl, { auth: { uuid } })
  }

  function joinGame(socket: ClientSocket, matchId: number): Promise<void> {
    return new Promise((resolve) => {
      socket.once('game_state', () => resolve())
      socket.emit('join_game', { matchId })
    })
  }

  it('opponent_disconnected is emitted when p1 disconnects mid-game', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)

    await Promise.all([joinGame(client1, matchId), joinGame(client2, matchId)])

    const disconnectEvent = await new Promise<{ gracePeriodMs: number }>((resolve) => {
      client2.once('opponent_disconnected', resolve)
      client1.disconnect()
    })

    assert.strictEqual(disconnectEvent.gracePeriodMs, GRACE_MS)
    client2.disconnect()
  })

  it('opponent_reconnected is emitted when p1 reconnects within the grace period', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)

    try {
      await Promise.all([joinGame(client1, matchId), joinGame(client2, matchId)])

      // player1 disconnects
      await new Promise<void>((resolve) => {
        client2.once('opponent_disconnected', () => resolve())
        client1.disconnect()
      })

      // player1 reconnects before grace expires
      const client1b = connect(player1.uuid)
      try {
        const [reconnectEvent] = await Promise.all([
          new Promise<void>((resolve) => client2.once('opponent_reconnected', resolve)),
          joinGame(client1b, matchId),
        ])
        // If we get here, opponent_reconnected was emitted
        assert.strictEqual(reconnectEvent, undefined) // event has no payload
      } finally {
        client1b.disconnect()
      }
    } finally {
      client2.disconnect()
    }
  })

  it('match_forfeited is emitted after grace period expires without reconnect', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)

    try {
      await Promise.all([joinGame(client1, matchId), joinGame(client2, matchId)])

      // player1 disconnects and does NOT reconnect
      await new Promise<void>((resolve) => {
        client2.once('opponent_disconnected', () => resolve())
        client1.disconnect()
      })

      // Wait for match_forfeited (grace is 200ms; add buffer)
      const forfeited = await new Promise<{ winnerUuid: string; loserUuid: string }>((resolve) => {
        client2.once('match_forfeited', resolve)
      })

      assert.strictEqual(forfeited.loserUuid, player1.uuid)
      assert.strictEqual(forfeited.winnerUuid, player2.uuid)

      const match = await harness.dbAsker.getMatch(matchId)
      assert.strictEqual(match!.status, 'abandoned')

      const gameState = await harness.dbAsker.getGameState(matchId)
      assert.strictEqual(gameState, null)
    } finally {
      client2.disconnect()
    }
  })

  it('leave_game causes immediate forfeit without waiting for grace period', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)

    try {
      await Promise.all([joinGame(client1, matchId), joinGame(client2, matchId)])

      const forfeited = await new Promise<{ winnerUuid: string; loserUuid: string }>((resolve) => {
        client2.once('match_forfeited', resolve)
        client1.emit('leave_game', { matchId })
      })

      assert.strictEqual(forfeited.loserUuid, player1.uuid)
      assert.strictEqual(forfeited.winnerUuid, player2.uuid)

      const match = await harness.dbAsker.getMatch(matchId)
      assert.strictEqual(match!.status, 'abandoned')

      const gameState = await harness.dbAsker.getGameState(matchId)
      assert.strictEqual(gameState, null)
    } finally {
      client1.disconnect()
      client2.disconnect()
    }
  })
})
