import { describe, it, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { fn, mocked, assertCalledWith, assertNotCalled } from '../../test-utils/mock'
import { MatchService } from './match.service'
import type { MatchRepository } from './match.repository'
import type { BotService } from '../bot/bot.service'
import type { CoinsService } from '../coins/coins.service'
import type { PlayerService } from '../player/player.service'
import type { TurnService } from './turn.service'
import { MatchTurn } from './turn'
import type { MatchWithPlayers } from './match.types'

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
  matchRoundNumber: 1,
  state: {
    p1: [[0,0,0],[0,0,0],[0,0,0]],
    p2: [[0,0,0],[0,0,0],[0,0,0]],
  },
}

const mockRedis = {
  get: fn(),
  set: fn(),
  del: fn(),
}

function makeMockMatchRepo(): MatchRepository {
  return {
    create: fn(),
    findById: fn(),
    endMatch: fn(),
    getHistoryByPlayerUuid: fn(),
  } as unknown as MatchRepository
}

function makeMockTurnService(): TurnService {
  return {
    saveTurn: fn(),
    getByMatchId: fn(),
  } as unknown as TurnService
}

function makeMockBotService(): BotService {
  return { decide: fn() } as unknown as BotService
}

function makeMockCoinsService(): CoinsService {
  return { transfer: fn(), getBalance: fn(), claimDaily: fn() } as unknown as CoinsService
}

function makeMockPlayerService(): PlayerService {
  return {
    getByUuid: fn(),
    getOrCreate: fn(),
    updateUsername: fn(),
    updateStats: fn().mockResolvedValue(undefined),
  } as unknown as PlayerService
}

describe('MatchService.placeDie', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService
  let turnService: TurnService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    turnService = makeMockTurnService()
    mockRedis.get.mockReset()
    mockRedis.set.mockReset()
    mockRedis.del.mockReset()
    mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    mockRedis.set.mockResolvedValue('OK')
  })

  it('throws SessionExpiredError when game not found in Redis', async () => {
    mockRedis.get.mockResolvedValue(null)
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await assert.rejects(service.placeDie(1, 'uuid-p1', 0), (e: any) => {
      assert.strictEqual(e.code, 'SESSION_EXPIRED')
      return true
    })
  })

  it('throws NotYourTurnError when wrong player tries to place', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await assert.rejects(service.placeDie(1, 'uuid-p2', 0), (e: any) => {
      assert.strictEqual(e.code, 'NOT_YOUR_TURN')
      return true
    })
  })

  it('throws NotMatchParticipantException when caller is not a participant of the match', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await assert.rejects(service.placeDie(1, 'uuid-outsider', 0), (e: any) => {
      assert.strictEqual(e.code, 'NOT_MATCH_PARTICIPANT')
      return true
    })
  })

  it('throws InvalidMoveError when column is full', async () => {
    const stateWithFullCol = {
      ...freshGameState,
      state: { p1: [[6,3,2],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] },
    }
    mockRedis.get.mockResolvedValue(JSON.stringify(stateWithFullCol))
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await assert.rejects(service.placeDie(1, 'uuid-p1', 0), (e: any) => {
      assert.strictEqual(e.code, 'INVALID_MOVE')
      return true
    })
  })

  it('returns updated game state with outcome turn_changed after valid placement', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    const result = await service.placeDie(1, 'uuid-p1', 0)

    assert.strictEqual(result.outcome, 'turn_changed')
    assert.strictEqual(result.gameState.currentTurn, 'p2')
    assert.strictEqual(result.gameState.state.p1[0][0], 4)
    assertCalledWith(mocked(turnService.saveTurn), 1, 1, 'p1', 4, 0, result.gameState.state)
  })

  it('emits round_ended with correct scores when board fills but match continues', async () => {
    const nearFinalState = {
      currentTurn: 'p1' as const,
      diceValue: 3,
      turnExpiresAt: null,
      matchRoundNumber: 1,
      state: {
        p1: [[1,2,0],[3,4,5],[6,1,2]],
        p2: [[1,2,3],[4,5,6],[1,2,3]],
      },
    }
    const finalBoardState = {
      p1: [[1,2,3],[3,4,5],[6,1,2]],
      p2: [[1,2,0],[4,5,6],[1,2,3]],
    }
    const bestOf3Match = { ...mockMatchData, bestOf: 3, gridSize: 3 }
    mockRedis.get.mockResolvedValue(JSON.stringify(nearFinalState))
    mocked(matchRepo.findById).mockResolvedValue(bestOf3Match)
    mocked(turnService.saveTurn).mockResolvedValue(undefined)
    // Only 1 round completed — not enough to win bestOf:3
    mocked(turnService.getByMatchId).mockResolvedValue([
      new MatchTurn({ id: 1, matchId: 1, matchRound: 1, player: 'p1', diceValue: 3, columnIndex: 0, boardState: finalBoardState }),
    ])

    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)
    const result = await service.placeDie(1, 'uuid-p1', 0)

    assert.strictEqual(result.outcome, 'round_ended')
    assert.strictEqual(result.roundWinner, 'p1')
    assert.strictEqual(typeof result.p1Score, 'number')
    assert.strictEqual(typeof result.p2Score, 'number')
    assertNotCalled(mocked(matchRepo.endMatch))
    // matchRoundNumber must increment to 2 in the new game state written to Redis
    const setCall = mockRedis.set.mock.calls.find(c => c.arguments[0] === 'game:1')
    assert.ok(setCall, 'redis.set should have been called with game:1')
    const writtenState = JSON.parse(setCall!.arguments[1] as string)
    assert.strictEqual(writtenState.matchRoundNumber, 2)
  })

  it('increments stats for winner and loser when match ends', async () => {
    // p1 board one slot from full: col 0 has one empty slot, cols 1+2 full
    // diceValue=3, p1 places in col 0 → board fills → round ends → p1 wins (bestOf:1)
    const nearFinalState = {
      currentTurn: 'p1' as const,
      diceValue: 3,
      turnExpiresAt: null,
      matchRoundNumber: 1,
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
    mocked(turnService.saveTurn).mockResolvedValue(undefined)
    mocked(turnService.getByMatchId).mockResolvedValue([
      new MatchTurn({ id: 1, matchId: 1, matchRound: 1, player: 'p1', diceValue: 3, columnIndex: 0, boardState: finalBoardState }),
    ])
    mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)

    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)
    const result = await service.placeDie(1, 'uuid-p1', 0)

    assert.strictEqual(result.outcome, 'match_ended')
    assertCalledWith(mocked(playerService.updateStats), 'uuid-p1', 'win')
    assertCalledWith(mocked(playerService.updateStats), 'uuid-p2', 'loss')
  })
})

describe('MatchService.forfeitMatch', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService
  let turnService: TurnService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    turnService = makeMockTurnService()
    mockRedis.get.mockReset()
    mockRedis.set.mockReset()
    mockRedis.del.mockReset()
    mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)
    mockRedis.del.mockResolvedValue(1)
  })

  it('ends the match as abandoned, awarding the win to the opponent', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    const result = await service.forfeitMatch(1, 'uuid-p1')

    assert.deepStrictEqual(result, { winnerUuid: 'uuid-p2', loserUuid: 'uuid-p1' })
    assertCalledWith(mocked(matchRepo.endMatch), 1, mockMatchData.player2Id, 'abandoned')
    assertCalledWith(mocked(playerService.updateStats), 'uuid-p2', 'win')
    assertCalledWith(mocked(playerService.updateStats), 'uuid-p1', 'loss')
    assertCalledWith(mockRedis.del, 'game:1')
  })

  it('returns null when the match is already finished', async () => {
    mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, status: 'completed' })
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    const result = await service.forfeitMatch(1, 'uuid-p1')

    assert.strictEqual(result, null)
    assertNotCalled(mocked(matchRepo.endMatch))
  })

  it('returns null when the match does not exist', async () => {
    mocked(matchRepo.findById).mockResolvedValue(null)
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    const result = await service.forfeitMatch(999, 'uuid-p1')

    assert.strictEqual(result, null)
  })

  it('transfers the coin bet from loser to winner when there is a bet', async () => {
    mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, coinsBet: 50 })
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await service.forfeitMatch(1, 'uuid-p1')

    assertCalledWith(mocked(coinsService.transfer), 'uuid-p1', 'uuid-p2', 50, 1)
  })

  it('clears any persisted disconnect deadline and player match reference', async () => {
    const service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)

    await service.forfeitMatch(1, 'uuid-p1')

    assertCalledWith(mockRedis.del, 'forfeit:1')
    assertCalledWith(mockRedis.del, 'player_match:uuid-p1')
  })
})

describe('MatchService disconnect deadline persistence', () => {
  let matchRepo: MatchRepository
  let botService: BotService
  let coinsService: CoinsService
  let playerService: PlayerService
  let turnService: TurnService
  let service: MatchService

  beforeEach(() => {
    matchRepo = makeMockMatchRepo()
    botService = makeMockBotService()
    coinsService = makeMockCoinsService()
    playerService = makeMockPlayerService()
    turnService = makeMockTurnService()
    mockRedis.get.mockReset()
    mockRedis.set.mockReset()
    mockRedis.del.mockReset()
    mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mocked(matchRepo.endMatch).mockResolvedValue(undefined as any)
    mockRedis.set.mockResolvedValue('OK')
    mockRedis.del.mockResolvedValue(1)
    service = new MatchService(matchRepo, botService, coinsService, playerService, mockRedis as any, turnService)
  })

  it('setDisconnectDeadline persists the uuid and expiry with a TTL covering the grace period', async () => {
    mock.timers.enable(['Date'])
    mock.timers.setTime(1_000_000)

    await service.setDisconnectDeadline(1, 'uuid-p1', 60_000)

    assertCalledWith(mockRedis.set,
      'forfeit:1',
      JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 + 60_000 }),
      'PX',
      65_000,
    )
    assertCalledWith(mockRedis.set, 'player_match:uuid-p1', '1', 'PX', 65_000)
    mock.timers.reset()
  })

  it('clearDisconnectDeadline returns true when a deadline existed', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    mockRedis.del.mockResolvedValue(1)
    const result = await service.clearDisconnectDeadline(1)
    assert.strictEqual(result, true)
    assertCalledWith(mockRedis.del, 'forfeit:1')
  })

  it('clearDisconnectDeadline returns false when no deadline existed', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.clearDisconnectDeadline(1)
    assert.strictEqual(result, false)
    assertNotCalled(mockRedis.del)
  })

  it('clearDisconnectDeadline also removes the player match reference when uuid is provided', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    mockRedis.del.mockResolvedValue(1)
    await service.clearDisconnectDeadline(1, 'uuid-p1')
    assertCalledWith(mockRedis.del, 'forfeit:1')
    assertCalledWith(mockRedis.del, 'player_match:uuid-p1')
  })

  it('clearDisconnectDeadline returns false and leaves key intact when uuid does not match stored uuid', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: Date.now() + 60_000 }))
    const result = await service.clearDisconnectDeadline(1, 'uuid-p2')
    assert.strictEqual(result, false)
    assertNotCalled(mockRedis.del)
  })

  it('getActiveMatchForPlayer returns matchId when match is in_progress', async () => {
    mockRedis.get.mockResolvedValue('42')
    mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, id: 42 })
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    assert.strictEqual(result, 42)
    assertCalledWith(mockRedis.get, 'player_match:uuid-p1')
  })

  it('getActiveMatchForPlayer returns null when no active match exists', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    assert.strictEqual(result, null)
    assertNotCalled(mocked(matchRepo.findById))
  })

  it('getActiveMatchForPlayer deletes stale key and returns null when match not found', async () => {
    mockRedis.get.mockResolvedValue('42')
    mocked(matchRepo.findById).mockResolvedValue(null)
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    assert.strictEqual(result, null)
    assertCalledWith(mockRedis.del, 'player_match:uuid-p1')
  })

  it('getActiveMatchForPlayer deletes stale key and returns null when match is not in_progress', async () => {
    mockRedis.get.mockResolvedValue('42')
    mocked(matchRepo.findById).mockResolvedValue({ ...mockMatchData, id: 42, status: 'abandoned' })
    const result = await service.getActiveMatchForPlayer('uuid-p1')
    assert.strictEqual(result, null)
    assertCalledWith(mockRedis.del, 'player_match:uuid-p1')
  })

  it('resolveExpiredForfeit returns null when no deadline is persisted', async () => {
    mockRedis.get.mockResolvedValue(null)
    const result = await service.resolveExpiredForfeit(1)
    assert.strictEqual(result, null)
    assertNotCalled(mocked(matchRepo.endMatch))
  })

  it('resolveExpiredForfeit returns null when the deadline has not yet elapsed', async () => {
    mock.timers.enable(['Date'])
    mock.timers.setTime(1_000_000)
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 + 5_000 }))

    const result = await service.resolveExpiredForfeit(1)

    assert.strictEqual(result, null)
    assertNotCalled(mocked(matchRepo.endMatch))
    mock.timers.reset()
  })

  it('resolveExpiredForfeit forfeits the match once the deadline has elapsed', async () => {
    mock.timers.enable(['Date'])
    mock.timers.setTime(1_000_000)
    mockRedis.get.mockResolvedValue(JSON.stringify({ uuid: 'uuid-p1', expiresAt: 1_000_000 - 1 }))

    const result = await service.resolveExpiredForfeit(1)

    assert.deepStrictEqual(result, { winnerUuid: 'uuid-p2', loserUuid: 'uuid-p1' })
    assertCalledWith(mocked(matchRepo.endMatch), 1, mockMatchData.player2Id, 'abandoned')
    mock.timers.reset()
  })
})

describe('MatchService.createMatch', () => {
  it('creates match, writes game state to Redis, returns matchId and initial state', async () => {
    mockRedis.get.mockReset()
    mockRedis.set.mockReset()
    mockRedis.del.mockReset()
    const matchRepo = makeMockMatchRepo()
    mocked(matchRepo.create).mockResolvedValue(42)
    mockRedis.set.mockResolvedValue('OK')
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any, makeMockTurnService())

    const result = await service.createMatch({
      player1Id: 1, player2Id: 2, gridSize: 3, bestOf: 1, coinsBet: 0, mode: 'pvp_private',
    })

    assert.strictEqual(result.matchId, 42)
    assert.strictEqual(result.gameState.currentTurn, 'p1')
    assert.strictEqual(result.gameState.state.p1.length, 3)
    const setCall = mockRedis.set.mock.calls.find(c => c.arguments[0] === 'game:42')
    assert.ok(setCall, 'redis.set should have been called with game:42')
    assert.strictEqual(setCall!.arguments[2], 'EX')
    assert.strictEqual(setCall!.arguments[3], 3600)
  })

  it('throws BotsCannotBetException when betting against a bot', async () => {
    const matchRepo = makeMockMatchRepo()
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any, makeMockTurnService())

    await assert.rejects(service.createMatch({
      player1Id: 1, player2Id: 2, gridSize: 3, bestOf: 1, coinsBet: 50, mode: 'bot_easy',
    }), (e: any) => {
      assert.strictEqual(e.code, 'BOTS_CANNOT_BET')
      return true
    })
    assertNotCalled(mocked(matchRepo.create))
  })
})

describe('MatchService.botPlay', () => {
  it('throws when match is not a bot mode', async () => {
    const matchRepo = makeMockMatchRepo()
    mocked(matchRepo.findById).mockResolvedValue(mockMatchData)
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    const service = new MatchService(matchRepo, makeMockBotService(), makeMockCoinsService(), makeMockPlayerService(), mockRedis as any, makeMockTurnService())

    await assert.rejects(service.botPlay(1), (e: any) => {
      assert.strictEqual(e.code, 'NOT_BOT_MODE')
      return true
    })
  })

  it('calls botService.decide and places die as player2', async () => {
    const botMatchData: MatchWithPlayers = {
      ...mockMatchData, mode: 'bot_easy', player2Uuid: 'bot-easy',
    }
    const matchRepo = makeMockMatchRepo()
    mocked(matchRepo.findById).mockResolvedValue(botMatchData)
    mockRedis.get.mockReset()
    mockRedis.set.mockReset()
    mockRedis.get.mockResolvedValue(JSON.stringify(freshGameState))
    mockRedis.set.mockResolvedValue('OK')

    const botState = { ...freshGameState, currentTurn: 'p2' as const }
    mockRedis.get
      .mockResolvedValueOnce(JSON.stringify(botState))
      .mockResolvedValueOnce(JSON.stringify(botState))

    const botService = makeMockBotService()
    mocked(botService.decide).mockResolvedValue(0)
    const service = new MatchService(matchRepo, botService, makeMockCoinsService(), makeMockPlayerService(), mockRedis as any, makeMockTurnService())

    const result = await service.botPlay(1)

    assertCalledWith(mocked(botService.decide), botState, 'easy')
    assert.strictEqual(result.outcome, 'turn_changed')
  })
})
