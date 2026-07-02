import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fn, mocked, assertCalledWith, assertNotCalled } from '../../test-utils/mock'
import { PlayerService } from './player.service'
import type { PlayerRepository } from './player.repository'
import { Player } from './player'

const mockPlayer = new Player({
  id: 1, uuid: 'uuid-abc', username: 'Alice',
  gamesPlayed: 0, wonGames: 0, lostGames: 0, isBot: false,
  coinsBalance: 100, lastDailyClaim: null,
})

function makeMockRepo(): PlayerRepository {
  return {
    findByUuid: fn(),
    findById: fn(),
    create: fn(),
  } as unknown as PlayerRepository
}

describe('PlayerService.getOrCreate', () => {
  it('returns existing player when UUID is found', async () => {
    const repo = makeMockRepo()
    mocked(repo.findByUuid).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    const result = await service.getOrCreate('uuid-abc', 'Alice')

    assert.deepStrictEqual(result, mockPlayer)
    assertNotCalled(mocked(repo.create))
  })

  it('creates player when UUID is not found', async () => {
    const repo = makeMockRepo()
    mocked(repo.findByUuid).mockResolvedValue(null)
    mocked(repo.create).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    const result = await service.getOrCreate('uuid-abc', 'Alice')

    assertCalledWith(mocked(repo.create), 'uuid-abc', 'Alice')
    assert.deepStrictEqual(result, mockPlayer)
  })
})

describe('PlayerService.validateExists', () => {
  it('returns true when player exists', async () => {
    const repo = makeMockRepo()
    mocked(repo.findByUuid).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    assert.strictEqual(await service.validateExists('uuid-abc'), true)
  })

  it('throws SessionExpiredError when player does not exist', async () => {
    const repo = makeMockRepo()
    mocked(repo.findByUuid).mockResolvedValue(null)
    const service = new PlayerService(repo)

    await assert.rejects(service.validateExists('unknown'), (e: any) => {
      assert.strictEqual(e.code, 'SESSION_EXPIRED')
      return true
    })
  })
})
