import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { KnuckleBonesHarness } from './utils/harness'

describe('Coins API', () => {
  const harness = new KnuckleBonesHarness()
  before(() => harness.setup())
  afterEach(() => harness.cleanDb())
  after(() => harness.teardown())

  it('POST /coins/daily-claim credits 100 coins and returns claimed: true', async () => {
    const playerUuid = randomUUID()
    await harness.dbAsker.insertPlayer(playerUuid)
    const res = await harness.api('POST', '/coins/daily-claim', { auth: playerUuid })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.claimed, true)
    assert.strictEqual(res.body.amount, 100)
  })

  it('POST /coins/daily-claim a second time the same day returns claimed: false', async () => {
    const playerUuid = randomUUID()
    await harness.dbAsker.insertPlayer(playerUuid)
    await harness.api('POST', '/coins/daily-claim', { auth: playerUuid })
    const res = await harness.api('POST', '/coins/daily-claim', { auth: playerUuid })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body.claimed, false)
    assert.strictEqual(res.body.amount, 0)
  })

  it('balance on GET /players/:uuid reflects the daily claim', async () => {
    const playerUuid = randomUUID()
    await harness.dbAsker.insertPlayer(playerUuid)
    const before = await harness.api('GET', `/players/${playerUuid}`)
    assert.strictEqual(before.body.balance, 100) // DB default is 100

    await harness.api('POST', '/coins/daily-claim', { auth: playerUuid })

    const after = await harness.api('GET', `/players/${playerUuid}`)
    assert.strictEqual(after.body.balance, 200) // 100 default + 100 claim
    assert.strictEqual(after.body.canClaimDaily, false)
  })

  it('daily claim also written to DB via dbAsker', async () => {
    const playerUuid = randomUUID()
    await harness.dbAsker.insertPlayer(playerUuid)
    await harness.api('POST', '/coins/daily-claim', { auth: playerUuid })
    const balance = await harness.dbAsker.getPlayerBalance(playerUuid)
    assert.strictEqual(balance, 200)
  })

  it('POST /coins/daily-claim without Authorization returns 401', async () => {
    const res = await harness.api('POST', '/coins/daily-claim')
    assert.strictEqual(res.status, 401)
    assert.strictEqual(res.body.code, 'MISSING_UUID')
  })
})
