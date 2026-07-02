import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fn, mocked, assertCalledWith, assertNotCalled } from '../../test-utils/mock'
import { CoinsService } from './coins.service'
import type { PlayerService } from '../player/player.service'
import { Player } from '../player/player'

function makePlayer(overrides: Partial<{ coinsBalance: number; lastDailyClaim: Date | null }> = {}) {
  return new Player({
    id: 1, uuid: 'uuid-1', username: 'Alice',
    gamesPlayed: 0, wonGames: 0, lostGames: 0, isBot: false,
    coinsBalance: overrides.coinsBalance ?? 500,
    lastDailyClaim: overrides.lastDailyClaim ?? null,
  })
}

function makeMockPlayerService(): PlayerService {
  return {
    getByUuid: fn(),
    claimDailyReward: fn(),
    transferCoins: fn(),
  } as unknown as PlayerService
}

describe('CoinsService.getBalance', () => {
  it('returns coinsBalance from player', async () => {
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ coinsBalance: 500 }))
    const service = new CoinsService(playerService)

    assert.strictEqual(await service.getBalance('uuid-1'), 500)
  })

  it('returns 0 when player not found', async () => {
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(null)
    const service = new CoinsService(playerService)

    assert.strictEqual(await service.getBalance('uuid-1'), 0)
  })
})

describe('CoinsService.getDailyStatus', () => {
  it('returns canClaimDaily: true when lastDailyClaim is null', async () => {
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: null }))
    const service = new CoinsService(playerService)

    const result = await service.getDailyStatus('uuid-1')

    assert.strictEqual(result.canClaimDaily, true)
    assert.strictEqual(result.dailyAmount, 100)
  })

  it('returns canClaimDaily: true when lastDailyClaim is yesterday', async () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: yesterday }))
    const service = new CoinsService(playerService)

    assert.strictEqual((await service.getDailyStatus('uuid-1')).canClaimDaily, true)
  })

  it('returns canClaimDaily: false when lastDailyClaim is today', async () => {
    const today = new Date()
    today.setHours(1, 0, 0, 0)
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: today }))
    const service = new CoinsService(playerService)

    assert.strictEqual((await service.getDailyStatus('uuid-1')).canClaimDaily, false)
  })
})

describe('CoinsService.claimDaily', () => {
  it('claims reward when lastDailyClaim is null', async () => {
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: null }))
    mocked(playerService.claimDailyReward).mockResolvedValue(undefined as any)
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    assert.strictEqual(result.claimed, true)
    assert.strictEqual(result.amount, 100)
    assertCalledWith(mocked(playerService.claimDailyReward), 1, 100)
  })

  it('returns claimed: false when already claimed today', async () => {
    const playerService = makeMockPlayerService()
    const today = new Date()
    today.setHours(1, 0, 0, 0)
    mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: today }))
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    assert.strictEqual(result.claimed, false)
    assert.strictEqual(result.amount, 0)
    assertNotCalled(mocked(playerService.claimDailyReward))
  })

  it('returns claimed: false when player not found', async () => {
    const playerService = makeMockPlayerService()
    mocked(playerService.getByUuid).mockResolvedValue(null)
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    assert.strictEqual(result.claimed, false)
    assertNotCalled(mocked(playerService.claimDailyReward))
  })
})
