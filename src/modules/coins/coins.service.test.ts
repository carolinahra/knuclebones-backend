import { describe, it, expect, vi } from 'vitest'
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
    getByUuid: vi.fn(),
    claimDailyReward: vi.fn(),
    transferCoins: vi.fn(),
  } as unknown as PlayerService
}

describe('CoinsService.getBalance', () => {
  it('returns coinsBalance from player', async () => {
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ coinsBalance: 500 }))
    const service = new CoinsService(playerService)

    expect(await service.getBalance('uuid-1')).toBe(500)
  })

  it('returns 0 when player not found', async () => {
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(null)
    const service = new CoinsService(playerService)

    expect(await service.getBalance('uuid-1')).toBe(0)
  })
})

describe('CoinsService.getDailyStatus', () => {
  it('returns canClaimDaily: true when lastDailyClaim is null', async () => {
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: null }))
    const service = new CoinsService(playerService)

    const result = await service.getDailyStatus('uuid-1')

    expect(result.canClaimDaily).toBe(true)
    expect(result.dailyAmount).toBe(100)
  })

  it('returns canClaimDaily: true when lastDailyClaim is yesterday', async () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: yesterday }))
    const service = new CoinsService(playerService)

    expect((await service.getDailyStatus('uuid-1')).canClaimDaily).toBe(true)
  })

  it('returns canClaimDaily: false when lastDailyClaim is today', async () => {
    const today = new Date()
    today.setHours(1, 0, 0, 0)
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: today }))
    const service = new CoinsService(playerService)

    expect((await service.getDailyStatus('uuid-1')).canClaimDaily).toBe(false)
  })
})

describe('CoinsService.claimDaily', () => {
  it('claims reward when lastDailyClaim is null', async () => {
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: null }))
    vi.mocked(playerService.claimDailyReward).mockResolvedValue()
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    expect(result.claimed).toBe(true)
    expect(result.amount).toBe(100)
    expect(playerService.claimDailyReward).toHaveBeenCalledWith(1, 100)
  })

  it('returns claimed: false when already claimed today', async () => {
    const playerService = makeMockPlayerService()
    const today = new Date()
    today.setHours(1, 0, 0, 0)
    vi.mocked(playerService.getByUuid).mockResolvedValue(makePlayer({ lastDailyClaim: today }))
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    expect(result.claimed).toBe(false)
    expect(result.amount).toBe(0)
    expect(playerService.claimDailyReward).not.toHaveBeenCalled()
  })

  it('returns claimed: false when player not found', async () => {
    const playerService = makeMockPlayerService()
    vi.mocked(playerService.getByUuid).mockResolvedValue(null)
    const service = new CoinsService(playerService)

    const result = await service.claimDaily('uuid-1')

    expect(result.claimed).toBe(false)
    expect(playerService.claimDailyReward).not.toHaveBeenCalled()
  })
})
