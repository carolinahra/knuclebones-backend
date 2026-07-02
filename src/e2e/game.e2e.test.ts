import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import { KnuckleBonesHarness } from './utils/harness'

describe('Game Socket', () => {
  const harness = new KnuckleBonesHarness()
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

  async function createBotMatch(playerUuid: string): Promise<number> {
    return harness.dbAsker.insertMatch(playerUuid, 'bot-easy', 'bot_easy')
  }

  function connect(uuid: string): ClientSocket {
    return Client(harness.socketUrl, { auth: { uuid } })
  }

  /** Connects a socket and waits for the initial game_state after join_game */
  function joinGame(socket: ClientSocket, matchId: number): Promise<any> {
    return new Promise((resolve) => {
      socket.once('game_state', resolve)
      socket.emit('join_game', { matchId })
    })
  }

  /** Picks the first column that has an empty slot (value 0) */
  function firstValidColumn(board: number[][]): number {
    return board.findIndex((col) => col.includes(0))
  }

  /** Drives a bot match to completion by placing dice until match_end */
  function playBotMatchToEnd(socket: ClientSocket, matchId: number): Promise<{ winner: string; coinsTransferred: boolean }> {
    return new Promise((resolve, reject) => {
      const onGameState = (state: { currentTurn: string; state: { p1: number[][] } }) => {
        if (state.currentTurn !== 'p1') return
        const col = firstValidColumn(state.state.p1)
        if (col === -1) return
        socket.emit('place_die', { matchId, column: col })
      }
      socket.on('game_state', onGameState)
      socket.once('match_end', (result) => {
        socket.off('game_state', onGameState)
        resolve(result)
      })
      socket.once('error', (err) => {
        socket.off('game_state', onGameState)
        reject(new Error(err.message ?? String(err)))
      })
    })
  }

  it('join_game emits game_state to the joining socket', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    try {
      const state = await joinGame(client1, matchId)
      assert.strictEqual(state.currentTurn, 'p1')
      assert.ok(state.state.p1 !== undefined)
      assert.ok(state.state.p2 !== undefined)
      assert.strictEqual(typeof state.diceValue, 'number')

      const redisState = await harness.dbAsker.getGameState(matchId)
      assert.ok(redisState !== null)
      assert.strictEqual(redisState!.currentTurn, 'p1')
      assert.ok(Array.isArray(redisState!.state.p1))
      assert.ok(Array.isArray(redisState!.state.p2))
    } finally {
      client1.disconnect()
    }
  })

  it('place_die updates game_state for both players in the room', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    const client2 = connect(player2.uuid)
    try {
      await Promise.all([joinGame(client1, matchId), joinGame(client2, matchId)])

      const [state1, state2] = await Promise.all([
        new Promise<any>((resolve) => client1.once('game_state', resolve)),
        new Promise<any>((resolve) => client2.once('game_state', resolve)),
        Promise.resolve().then(() => client1.emit('place_die', { matchId, column: 0 })),
      ])

      assert.strictEqual(state1.currentTurn, 'p2')
      assert.strictEqual(state2.currentTurn, 'p2')

      const redisState = await harness.dbAsker.getGameState(matchId)
      assert.ok(redisState !== null)
      assert.strictEqual(redisState!.currentTurn, 'p2')
    } finally {
      client1.disconnect()
      client2.disconnect()
    }
  })

  it('place_die out of turn returns NOT_YOUR_TURN error', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    try {
      await joinGame(client1, matchId)

      // p1 places a die (valid) — wait for game_state confirming it's now p2's turn
      await new Promise<void>((resolve) => {
        client1.once('game_state', () => resolve())
        client1.emit('place_die', { matchId, column: 0 })
      })

      // p1 tries to place again — it's p2's turn
      const err = await new Promise<{ code: string }>((resolve) => {
        client1.once('error', resolve)
        client1.emit('place_die', { matchId, column: 0 })
      })

      assert.strictEqual(err.code, 'NOT_YOUR_TURN')
    } finally {
      client1.disconnect()
    }
  })

  it('place_die with invalid params returns INVALID_PLACE_DIE_PARAMS', async () => {
    const [player1, player2] = await Promise.all([createPlayer(), createPlayer()])
    const matchId = await createPvpMatch(player1.uuid, player2.uuid)
    const client1 = connect(player1.uuid)
    try {
      await joinGame(client1, matchId)
      const err = await new Promise<{ code: string }>((resolve) => {
        client1.once('error', resolve)
        client1.emit('place_die', { matchId: -1, column: 0 })
      })
      assert.strictEqual(err.code, 'INVALID_PLACE_DIE_PARAMS')
    } finally {
      client1.disconnect()
    }
  })

  it('bot match: place_die emits two game_state events (player + bot response)', async () => {
    const player = await createPlayer()
    const matchId = await createBotMatch(player.uuid)
    const client = connect(player.uuid)
    try {
      await joinGame(client, matchId)

      let stateCount = 0
      const states: any[] = []
      await new Promise<void>((resolve) => {
        client.on('game_state', (s) => {
          stateCount++
          states.push(s)
          if (stateCount >= 2) {
            client.off('game_state', () => {})
            resolve()
          }
        })
        client.emit('place_die', { matchId, column: 0 })
      })

      assert.ok(stateCount >= 2)
      // First state: after p1 move (p2's turn), second state: after bot move (p1's turn again)
      assert.strictEqual(states[0].currentTurn, 'p2')
      assert.strictEqual(states[1].currentTurn, 'p1')
    } finally {
      client.disconnect()
    }
  })

  it('bot match played to completion emits match_end', { timeout: 40000 }, async () => {
    // bot-easy think delay is 1200–2000 ms; a 3×3 game needs up to 9 bot moves (~18 s worst-case)
    const player = await createPlayer()
    const matchId = await createBotMatch(player.uuid)
    const client = connect(player.uuid)
    try {
      const initialState = await joinGame(client, matchId)
      // Start the game-driving helper BEFORE placing the first die
      const resultPromise = playBotMatchToEnd(client, matchId)
      // Trigger: place die in the first valid column from the initial state
      const col = firstValidColumn(initialState.state.p1)
      client.emit('place_die', { matchId, column: col })
      const result = await resultPromise

      assert.strictEqual(typeof result.winner, 'string')
      assert.strictEqual(result.coinsTransferred, true)

      const matchRow = await harness.dbAsker.getMatch(matchId)
      assert.strictEqual(matchRow!.status, 'completed')
      assert.notStrictEqual(matchRow!.winnerId, null)

      const turns = await harness.dbAsker.getTurns(matchId)
      assert.ok(turns.length >= 1)

      const gameState = await harness.dbAsker.getGameState(matchId)
      assert.strictEqual(gameState, null)
    } finally {
      client.disconnect()
    }
  })
})
