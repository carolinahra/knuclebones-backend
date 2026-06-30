import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { KnuckleBonesHarness } from './utils/harness'

describe('Players API', () => {
  const harness = new KnuckleBonesHarness()
  beforeAll(() => harness.setup())
  afterAll(() => harness.teardown())

  it('POST /players/guest creates a guest player with empty username', async () => {
    const res = await request(harness.baseUrl).post('/players/guest')
    expect(res.status).toBe(200)
    expect(typeof res.body.uuid).toBe('string')
    expect(res.body.username).toBe('')
    expect(typeof res.body.id).toBe('number')
  })

  it('POST /players creates a named player', async () => {
    const res = await request(harness.baseUrl)
      .post('/players')
      .send({ uuid: 'player-alice', username: 'Alice' })
    expect(res.status).toBe(200)
    expect(res.body.uuid).toBe('player-alice')
    expect(res.body.username).toBe('Alice')
  })

  it('POST /players with existing uuid returns the existing player', async () => {
    await request(harness.baseUrl).post('/players').send({ uuid: 'player-bob', username: 'Bob' })
    const res = await request(harness.baseUrl).post('/players').send({ uuid: 'player-bob', username: 'BobV2' })
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('Bob')
  })

  it('GET /players/:uuid returns player with balance and daily status', async () => {
    const { body: player } = await request(harness.baseUrl).post('/players/guest')
    const res = await request(harness.baseUrl).get(`/players/${player.uuid}`)
    expect(res.status).toBe(200)
    expect(res.body.uuid).toBe(player.uuid)
    expect(typeof res.body.balance).toBe('number')
    expect(typeof res.body.canClaimDaily).toBe('boolean')
    expect(res.body.canClaimDaily).toBe(true)
    expect(res.body.dailyAmount).toBe(100)
  })

  it('PATCH /players/:uuid updates the username', async () => {
    const { body: player } = await request(harness.baseUrl).post('/players/guest')
    const res = await request(harness.baseUrl)
      .patch(`/players/${player.uuid}`)
      .send({ username: 'UpdatedName' })
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('UpdatedName')
  })

  it('GET /players/unknown-uuid returns 404 PLAYER_NOT_FOUND', async () => {
    const res = await request(harness.baseUrl).get('/players/does-not-exist-xyz')
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('PLAYER_NOT_FOUND')
  })
})
