import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import { KnuckleBonesHarness } from './utils/harness'

describe('Lobby Socket', () => {
  const harness = new KnuckleBonesHarness()
  before(() => harness.setup())
  afterEach(() => harness.cleanDb())
  after(() => harness.teardown())

  async function createPlayer(): Promise<{ uuid: string }> {
    const uuid = randomUUID()
    await harness.dbAsker.insertPlayer(uuid)
    return { uuid }
  }

  function connect(uuid: string): ClientSocket {
    return Client(harness.socketUrl, { auth: { uuid } })
  }

  function waitForConnect(socket: ClientSocket): Promise<void> {
    return new Promise((resolve) => socket.once('connect', resolve))
  }

  it('two players with matching params get matched', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)

    try {
      await Promise.all([waitForConnect(client1), waitForConnect(client2)])

      const params = { gridSize: 3, bestOf: 1, coinsBet: 0 }

      // player1 joins first — wait for lobby_count confirming player1 is queued
      await new Promise<void>((resolve) => {
        client1.once('lobby_count', () => resolve())
        client1.emit('join_queue', params)
      })

      // player2 joins — both get match_found
      const [match1, match2] = await Promise.all([
        new Promise<any>((resolve) => client1.once('match_found', resolve)),
        new Promise<any>((resolve) => client2.once('match_found', resolve)),
        Promise.resolve().then(() => client2.emit('join_queue', params)),
      ])

      assert.strictEqual(typeof match1.matchId, 'number')
      assert.strictEqual(match1.matchId, match2.matchId)
      assert.deepStrictEqual([match1.myRole, match2.myRole].sort(), ['p1', 'p2'])

      const matchRow = await harness.dbAsker.getMatch(match1.matchId)
      assert.notStrictEqual(matchRow, null)
      assert.strictEqual(matchRow!.status, 'in_progress')

      const gameState = await harness.dbAsker.getGameState(match1.matchId)
      assert.ok(gameState !== null)
      assert.strictEqual(gameState!.currentTurn, 'p1')
      assert.ok(Array.isArray(gameState!.state.p1))
      assert.ok(Array.isArray(gameState!.state.p2))
    } finally {
      client1.disconnect()
      client2.disconnect()
    }
  })

  it('first player to join receives lobby_count', async () => {
    const player = await createPlayer()
    const client = connect(player.uuid)
    try {
      await waitForConnect(client)
      const count = await new Promise<{ count: number }>((resolve) => {
        client.once('lobby_count', resolve)
        client.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 0 })
      })
      assert.ok(count.count > 0)
    } finally {
      client.disconnect()
    }
  })

  it('join_queue with invalid gridSize emits INVALID_QUEUE_PARAMS', async () => {
    const player = await createPlayer()
    const client = connect(player.uuid)
    try {
      await waitForConnect(client)
      const err = await new Promise<{ code: string }>((resolve) => {
        client.once('error', resolve)
        client.emit('join_queue', { gridSize: 7, bestOf: 1, coinsBet: 0 })
      })
      assert.strictEqual(err.code, 'INVALID_QUEUE_PARAMS')
    } finally {
      client.disconnect()
    }
  })

  it('leave_queue removes the player from the queue', async () => {
    const player = await createPlayer()
    const client = connect(player.uuid)
    try {
      await waitForConnect(client)
      // Join queue
      await new Promise<void>((resolve) => {
        client.once('lobby_count', () => resolve())
        client.emit('join_queue', { gridSize: 3, bestOf: 1, coinsBet: 0 })
      })
      // Leave queue
      const status = await new Promise<{ count: number }>((resolve) => {
        // leave_queue broadcasts lobby_count via this.io.emit
        client.once('lobby_count', resolve)
        client.emit('leave_queue')
      })
      assert.ok(status.count >= 0)
    } finally {
      client.disconnect()
    }
  })

  it('socket without uuid in auth is rejected', async () => {
    const client = Client(harness.socketUrl) // no auth
    try {
      const err = await new Promise<Error>((resolve) => client.once('connect_error', resolve))
      assert.strictEqual(err.message, 'missing_uuid')
    } finally {
      client.disconnect()
    }
  })
})
