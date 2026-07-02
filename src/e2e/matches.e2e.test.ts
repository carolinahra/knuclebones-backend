import { describe, it, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { KnuckleBonesHarness } from './utils/harness'

describe('Matches API', () => {
  const harness = new KnuckleBonesHarness()
  let player1Uuid: string
  let player2Uuid: string

  before(() => harness.setup())

  beforeEach(async () => {
    player1Uuid = randomUUID()
    player2Uuid = randomUUID()
    await Promise.all([
      harness.dbAsker.insertPlayer(player1Uuid),
      harness.dbAsker.insertPlayer(player2Uuid),
    ])
  })

  afterEach(() => harness.cleanDb())
  after(() => harness.teardown())

  it('POST /matches creates a pvp match and returns matchId + gameState', async () => {
    const res = await harness.api('POST', '/matches', {
      auth: player1Uuid,
      body: { opponentUuid: player2Uuid, mode: 'pvp_private' },
    })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(typeof res.body.matchId, 'number')
    assert.strictEqual(res.body.myRole, 'p1')
    assert.ok(res.body.gameState !== undefined)
    assert.strictEqual(res.body.gameState.currentTurn, 'p1')

    const gameState = await harness.dbAsker.getGameState(res.body.matchId)
    assert.ok(gameState !== null)
    assert.strictEqual(gameState!.currentTurn, 'p1')
    assert.strictEqual(typeof gameState!.diceValue, 'number')
    assert.ok(Array.isArray(gameState!.state.p1))
    assert.ok(Array.isArray(gameState!.state.p2))
  })

  it('POST /matches is persisted in DB', async () => {
    const { body } = await harness.api('POST', '/matches', {
      auth: player1Uuid,
      body: { opponentUuid: player2Uuid, mode: 'pvp_private' },
    })
    const match = await harness.dbAsker.getMatch(body.matchId)
    assert.notStrictEqual(match, null)
    assert.strictEqual(match!.status, 'in_progress')
  })

  it('POST /matches/room creates a room and returns a roomCode', async () => {
    const res = await harness.api('POST', '/matches/room', { auth: player1Uuid, body: {} })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(typeof res.body.roomCode, 'string')
    assert.strictEqual(typeof res.body.joinUrl, 'string')
    assert.strictEqual(typeof res.body.qrCode, 'string')
  })

  it('POST /matches/room/:code/join creates a match and returns p2 perspective', async () => {
    const { body: room } = await harness.api('POST', '/matches/room', { auth: player1Uuid, body: {} })
    const res = await harness.api('POST', `/matches/room/${room.roomCode}/join`, { auth: player2Uuid })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(typeof res.body.matchId, 'number')
    assert.strictEqual(res.body.myRole, 'p2')
    assert.strictEqual(res.body.opponentUuid, player1Uuid)

    const matchRow = await harness.dbAsker.getMatch(res.body.matchId)
    assert.notStrictEqual(matchRow, null)
    assert.strictEqual(matchRow!.status, 'in_progress')
  })

  it('GET /matches/:id returns match data', async () => {
    const { body: created } = await harness.api('POST', '/matches', {
      auth: player1Uuid,
      body: { opponentUuid: player2Uuid, mode: 'pvp_private' },
    })
    const res = await harness.api('GET', `/matches/${created.matchId}`, { auth: player1Uuid })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.id, created.matchId)
    assert.strictEqual(res.body.status, 'in_progress')
  })

  it('GET /matches/player/:uuid returns match history', async () => {
    const { body: created } = await harness.api('POST', '/matches', {
      auth: player1Uuid,
      body: { opponentUuid: player2Uuid, mode: 'pvp_private' },
    })

    await harness.container.database
      .updateTable('match')
      .set({ status: 'completed' })
      .where('id', '=', created.matchId)
      .execute()

    const res = await harness.api('GET', `/matches/player/${player1Uuid}`, { auth: player1Uuid })
    assert.strictEqual(res.status, 200)
    assert.ok(Array.isArray(res.body))
    assert.ok(res.body.length > 0)
  })

  it('POST /matches/room/:code/join by room creator returns CANNOT_JOIN_OWN_ROOM', async () => {
    const { body: room } = await harness.api('POST', '/matches/room', { auth: player1Uuid, body: {} })
    const res = await harness.api('POST', `/matches/room/${room.roomCode}/join`, { auth: player1Uuid })
    assert.strictEqual(res.status, 400)
    assert.strictEqual(res.body.code, 'CANNOT_JOIN_OWN_ROOM')
  })

  it('POST /matches without Authorization returns 401', async () => {
    const res = await harness.api('POST', '/matches', {
      body: { opponentUuid: player2Uuid, mode: 'pvp_private' },
    })
    assert.strictEqual(res.status, 401)
  })
})
