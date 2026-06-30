import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MatchService } from './match.service'
import type { MatchRepository } from './match.repository'
import type { BotService } from '../bot/bot.service'
import type { CoinsService } from '../coins/coins.service'
import type { PlayerService } from '../player/player.service'
import type { MatchWithPlayers } from './match.types'
import { Round } from './round'

const mockMatchData: MatchWithPlayers = {
  id: 1, gridSize: 3, bestOf: 1, coinsBet: 0,
  mode: 'pvp_private', status: 'in_progress',
  player1Id: 1, player1Uuid: 'uuid-p1',
  player2Id: 2, player2Uuid: 'uuid-p2',
  winnerUuid: null, endedAt: null,
}

const freshGameState = {
  currentTurn: 'p1' as const,
  diceValue: 4,
  turnExpiresAt: null,
  state: {
    p1: [[0,0,0],[0,0,0],[0,0,0]],
    p2: [[0,0,0],[0,0,0],[0,0,0]],
  },
}

const mockRedis = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
}))

function makeMockMatchRepo(): MatchRepository {
  return {
    create: vi.fn(),
    findById: vi.fn(),
    insertRound: vi.fn(),
    getRounds: vi.fn(),
    endMatch: vi.fn(),
    getHistoryByPlayerUuid: vi.fn(),
  } as unknown as MatchRepository
}

function makeMockBotService(): BotService {
  return { decide: vi.fn() } as unknown as BotService
}

function makeMockCoinsService(): CoinsService {
  return { transfer: vi.fn(), getBalance: vi.fn(), claimDaily: vi.fn() } as unknown as CoinsService
}

function makeMockPlayerService(): PlayerService {
  return {
    getByUuid: vi.fn(),
    getOrCreate: vi.fn(),
    updateUsername: vi.fn(),
    updateStats: vi.fn().mockResolvedValue(undefined),
  } as unknown as PlayerService
}

describe('MatchService.placeDie', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    vi.mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    mockRedis.set.mockResolvedValue('OK')
    vi.mocked(matchRepo.getRounds).mockResolvedValue([])
  })

  it('throws SessionExpiredError when game not found in Redis', async () => {
    mockRedis.get.mockResolvedValue(null)
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await expect(service.placeDie(1, 'uuid-p1', 0))
      .rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
  })

  it('throws NotYourTurnError when wrong player tries to place', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await expect(service.placeDie(1, 'uuid-p2', 0))
      .rejects.toMatchObject({ code: 'NOT_YOUR_TURN' })
  })

  it('throws NotMatchParticipantException when caller is not a participant of the match', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await expect(service.placeDie(1, 'uuid-outsider', 0))
      .rejects.toMatchObject({ code: 'NOT_MATCH_PARTICIPANT' })
  })

  it('throws InvalidMoveError when column is full', async () => {
    const stateWithFullCol = {
      ...freshGameState,
      state: { p1: [[6,3,2],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] },
    }
    mockRedis.get.mockResolvedValue(JSON.stringify(stateWithFullCol))
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await expect(service.placeDie(1, 'uuid-p1', 0))
      .rejects.toMatchObject({ code: 'INVALID_MOVE' })
  })

  it('returns updated game state with outcome turn_changed after valid placement', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    const result = await service.placeDie(1, 'uuid-p1', 0)

    expect(result.outcome).toBe('turn_changed')
    expect(result.gameState.currentTurn).toBe('p2')
    expect(result.gameState.state.p1[0][0]).toBe(4)
  })

  it('increments stats for winner and loser when match ends', async () => {
    // p1 board one slot from full: col 0 has one empty slot, cols 1+2 full
    // diceValue=3, p1 places in col 0 → board fills → round ends → p1 wins (bestOf:1)
    const nearFinalState = {
      currentTurn: 'p1' as const,
      diceValue: 3,
      turnExpiresAt: null,
      state: {
        p1: [[1,2,0],[3,4,5],[6,1,2]],
        p2: [[1,2,3],[4,5,6],[1,2,3]],
      },
    }
    const finalBoardState = {
      p1: [[1,2,3],[3,4,5],[6,1,2]],
      p2: [[1,2,0],[4,5,6],[1,2,3]],
    }
    mockRedis.get.mockResolvedValue(JSON.stringify(nearFinalState))
    vi.mocked(matchRepo.getRounds)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([new Round({ id: 1, matchId: 1, roundNumber: 1, state: finalBoardState })])
    vi.mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)

    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)
    const result = await service.placeDie(1, 'uuid-p1', 0)

    expect(result.outcome).toBe('match_ended')
    expect(playerService.updateStats).toHaveBeenCalledWith('uuid-p1', 'win')
    expect(playerService.updateStats).toHaveBeenCalledWith('uuid-p2', 'loss')
  })
})

describe('MatchService.forfeitMatch', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    vi.mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    vi.mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)
    mockRedis.del.mockResolvedValue(1)
  })

  it('ends the match as abandoned, awarding the win to the opponent', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    const result = await service.forfeitMatch(1, 'uuid-p1')

    expect(result).toEqual({ winnerUuid: 'uuid-p2', loserUuid: 'uuid-p1' })
    expect(matchRepo.endMatch).toHaveBeenCalledWith(1, mockMatchData.player2Id, 'abandoned')
    expect(playerService.updateStats).toHaveBeenCalledWith('uuid-p2', 'win')
    expect(playerService.updateStats).toHaveBeenCalledWith('uuid-p1', 'loss')
    expect(mockRedis.del).toHaveBeenCalledWith('game:1')
  })

  it('returns null when the match is already finished', async () => {
    vi.mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, status: 'completed' })
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    const result = await service.forfeitMatch(1, 'uuid-p1')

    expect(result).toBeNull()
    expect(matchRepo.endMatch).not.toHaveBeenCalled()
  })

  it('returns null when the match does not exist', async () => {
    vi.mocked(matchRepo.findById).mockResolvedValue(null)
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    const result = await service.forfeitMatch(999, 'uuid-p1')

    expect(result).toBeNull()
  })

  it('transfers the coin bet from loser to winner when there is a bet', async () => {
    vi.mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, coinsBet: 50 })
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await service.forfeitMatch(1, 'uuid-p1')

    expect(coinsService.transfer).toHaveBeenCalledWith('uuid-p1', 'uuid-p2', 50, 1)
  })

  it('clears any persisted disconnect deadline and player match reference', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)

    await service.forfeitMatch(1, 'uuid-p1')

    expect(mockRedis.del).toHaveBeenCalledWith('forfeit:1')
    expect(mockRedis.del).toHaveBeenCalledWith('player_match:uuid-p1')
  })
})

describe('MatchService disconnect deadline persistence', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService
  let service: MatchService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    vi.mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    vi.mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)
    mockRedis.set.mockResolvedValue('OK')
    mockRedis.del.mockResolvedValue(1)
    service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any)
  })

  it('setDisconnectDeadline persists the uuid and expiry with a TTL covering the grace period', async () => {
    vi.useFakeTimers().setSystemTime(1_000_000)

    await service.setDisconnectDeadline(1, 'uuid-p1', 60_000)

    expect(mockRedis.set).toHaveBeenCalledWith(
      'forfeit:1',
      JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 + 60_000 }),
      'PX',
      65_000,
    )
    expect(mockRedis.set).toHaveBeenCalledWith('player_match:uuid-p1', '1', 'PX', 65_000)
    vi.useRealTimers()
  })

  it('clearDisconnectDeadline returns true when a deadline existed', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    mockRedis.del.mockResolvedValue(1)
    const result = await service.clearDisconnectDeadline(1)
    expect(result).toBe(true)
    expect(mockRedis.del).toHaveBeenCalledWith('forfeit:1')
  })

  it('clearDisconnectDeadline returns false when no deadline existed', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.clearDisconnectDeadline(1)
    expect(result).toBe(false)
    expect(mockRedis.del).not.toHaveBeenCalled()
  })

  it('clearDisconnectDeadline also removes the player match reference when uuid is provided', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    mockRedis.del.mockResolvedValue(1)
    await service.clearDisconnectDeadline(1, 'uuid-p1')
    expect(mockRedis.del).toHaveBeenCalledWith('forfeit:1')
    expect(mockRedis.del).toHaveBeenCalledWith('player_match:uuid-p1')
  })

  it('clearDisconnectDeadline returns false and leaves key intact when uuid does not match stored uuid', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    const result = await service.clearDisconnectDeadline(1, 'uuid-p2')
    expect(result).toBe(false)
    expect(mockRedis.del).not.toHaveBeenCalled()
  })

  it('getActiveMatchForPlayer returns matchId when match is in_progress', async () => {
    mockRedis.get.mockResolvedValue('42')
    vi.mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, id: 42 })
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    expect(result).toBe(42)
    expect(mockRedis.get).toHaveBeenCalledWith('player_match:uuid-p1')
  })

  it('getActiveMatchForPlayer returns null when no active match exists', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    expect(result).toBeNull()
    expect(matchRepo.findById).not.toHaveBeenCalled()
  })

  it('getActiveMatchForPlayer deletes stale key and returns null when match not found', async () => {
    mockRedis.get.mockResolvedValue('42')
    vi.mocked(matchRepo.findById).mockResolvedValue(null)
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    expect(result).toBeNull()
    expect(mockRedis.del).toHaveBeenCalledWith('player_match:uuid-p1')
  })

  it('getActiveMatchForPlayer deletes stale key and returns null when match is not in_progress', async () => {
    mockRedis.get.mockResolvedValue('42')
    vi.mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, id: 42, status: 'abandoned' })
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    expect(result).toBeNull()
    expect(mockRedis.del).toHaveBeenCalledWith('player_match:uuid-p1')
  })

  it('resolveExpiredForfeit returns null when no deadline is persisted', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.resolveExpiredForfeit(1)
    expect(result).toBeNull()
    expect(matchRepo.endMatch).not.toHaveBeenCalled()
  })

  it('resolveExpiredForfeit returns null when the deadline has not yet elapsed', async () => {
    vi.useFakeTimers().setSystemTime(1_000_000)
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 + 5_000 }))

    const result = await service.resolveExpiredForfeit(1)

    expect(result).toBeNull()
    expect(matchRepo.endMatch).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('resolveExpiredForfeit forfeits the match once the deadline has elapsed', async () => {
    vi.useFakeTimers().setSystemTime(1_000_000)
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 - 1 }))

    const result = await service.resolveExpiredForfeit(1)

    expect(result).toEqual({ winnerUuid: 'uuid-p2', loserUuid: 'uuid-p1' })
    expect(matchRepo.endMatch).toHaveBeenCalledWith(1, mockMatchData.player2Id, 'abandoned')
    vi.useRealTimers()
  })
})

describe('MatchService.createMatch', () => {
  it('creates match, writes game state to Redis, returns matchId and initial state', async () => {
    const matchRepo = makeMockMatchRepo()
    vi.mocked(matchRepo.create).mockResolvedValue(42)
    mockRedis.set.mockResolvedValue('OK')
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any)

    const result = await service.createMatch({
      player1Id: 1, player2Id: 2, gridSize: 3, bestOf: 1, coinsBet: 0, mode: 'pvp_private',
    })

    expect(result.matchId).toBe(42)
    expect(result.gameState.currentTurn).toBe('p1')
    expect(result.gameState.state.p1).toHaveLength(3)
    expect(mockRedis.set).toHaveBeenCalledWith('game:42', expect.any(String), 'EX', 3600)
  })

  it('throws BotsCannotBetException when betting against a bot', async () => {
    const matchRepo = makeMockMatchRepo()
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any)

    await expect(service.createMatch({
      player1Id: 1, player2Id: 2, gridSize: 3, bestOf: 1, coinsBet: 50, mode: 'bot_easy',
    })).rejects.toMatchObject({ code: 'BOTS_CANNOT_BET' })
    expect(matchRepo.create).not.toHaveBeenCalled()
  })
})

describe('MatchService.botPlay', () => {
  it('throws when match is not a bot mode', async () => {
    const matchRepo = makeMockMatchRepo()
    vi.mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any)

    await expect(service.botPlay(1)).rejects.toMatchObject({ code: 'NOT_BOT_MODE' })
  })

  it('calls botService.decide and places die as player2', async () => {
    const botMatchData: MatchWithPlayers = {
      ...mockMatchData, mode: 'bot_easy', player2Uuid: 'bot-easy',
    }
    const matchRepo = makeMockMatchRepo()
    vi.mocked(matchRepo.findById).mockResolvedValue(botMatchData)
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    mockRedis.set.mockResolvedValue('OK')

    const botState = { ...freshGameState, currentTurn: 'p2' as const }
    mockRedis.get
      .mockResolvedValueOnce(JSON.stringify(botState))
      .mockResolvedValueOnce(JSON.stringify(botState))

    const botService = makeMockBotService()
    vi.mocked(botService.decide).mockResolvedValue(0)
    const service = new MatchService(matchRepo, botService, makeMockCoinsService(), makeMockPlayerService(), mockRedis as any)

    const result = await service.botPlay(1)

    expect(botService.decide).toHaveBeenCalledWith(botState, 'easy')
    expect(result.outcome).toBe('turn_changed')
  })
})
