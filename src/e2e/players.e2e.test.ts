import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { KnuckleBonesHarness } from './utils/harness'

describe('Players API', () => {
  const harness = new KnuckleBonesHarness()
  before(() => harness.setup())
  afterEach(() => harness.cleanDb())
  after(() => harness.teardown())

  it('POST /players/guest creates a guest player with empty username', async () => {
    const res = await harness.api('POST', '/players/guest')
    assert.strictEqual(res.status, 200)
    assert.strictEqual(typeof res.body.uuid, 'string')
    assert.strictEqual(res.body.username, '')
    assert.strictEqual(typeof res.body.id, 'number')
  })

  it('POST /players creates a named player', async () => {
    const res = await harness.api('POST', '/players', { body: { uuid: 'player-alice', username: 'Alice' } })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.uuid, 'player-alice')
    assert.strictEqual(res.body.username, 'Alice')
  })

  it('POST /players with existing uuid returns the existing player', async () => {
    await harness.api('POST', '/players', { body: { uuid: 'player-bob', username: 'Bob' } })
    const res = await harness.api('POST', '/players', { body: { uuid: 'player-bob', username: 'BobV2' } })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.username, 'Bob')
  })

  it('GET /players/:uuid returns player with balance and daily status', async () => {
    const uuid = randomUUID()
    await harness.dbAsker.insertPlayer(uuid)
    const res = await harness.api('GET', `/players/${uuid}`)
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.uuid, uuid)
    assert.strictEqual(typeof res.body.balance, 'number')
    assert.strictEqual(typeof res.body.canClaimDaily, 'boolean')
    assert.strictEqual(res.body.canClaimDaily, true)
    assert.strictEqual(res.body.dailyAmount, 100)
  })

  it('PATCH /players/:uuid updates the username', async () => {
    const uuid = randomUUID()
    await harness.dbAsker.insertPlayer(uuid)
    const res = await harness.api('PATCH', `/players/${uuid}`, { body: { username: 'UpdatedName' } })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.username, 'UpdatedName')
  })

  it('GET /players/unknown-uuid returns 404 PLAYER_NOT_FOUND', async () => {
    const res = await harness.api('GET', '/players/does-not-exist-xyz')
    assert.strictEqual(res.status, 404)
    assert.strictEqual(res.body.code, 'PLAYER_NOT_FOUND')
  })
})
