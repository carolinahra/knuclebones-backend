import { describe, it, expect, vi } from 'vitest'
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
    findByUuid: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
  } as unknown as PlayerRepository
}

describe('PlayerService.getOrCreate', () => {
  it('returns existing player when UUID is found', async () => {
    const repo = makeMockRepo()
    vi.mocked(repo.findByUuid).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    const result = await service.getOrCreate('uuid-abc', 'Alice')

    expect(result).toEqual(mockPlayer)
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('creates player when UUID is not found', async () => {
    const repo = makeMockRepo()
    vi.mocked(repo.findByUuid).mockResolvedValue(null)
    vi.mocked(repo.create).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    const result = await service.getOrCreate('uuid-abc', 'Alice')

    expect(repo.create).toHaveBeenCalledWith('uuid-abc', 'Alice')
    expect(result).toEqual(mockPlayer)
  })
})

describe('PlayerService.validateExists', () => {
  it('returns true when player exists', async () => {
    const repo = makeMockRepo()
    vi.mocked(repo.findByUuid).mockResolvedValue(mockPlayer)
    const service = new PlayerService(repo)

    await expect(service.validateExists('uuid-abc')).resolves.toBe(true)
  })

  it('throws SessionExpiredError when player does not exist', async () => {
    const repo = makeMockRepo()
    vi.mocked(repo.findByUuid).mockResolvedValue(null)
    const service = new PlayerService(repo)

    await expect(service.validateExists('unknown')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
  })
})
