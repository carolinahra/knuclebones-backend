import { describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { LocalAIBotService } from '../local-ai-bot.service'
import type { GameState } from '../../../shared/types'

function makeGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    currentTurn: 'p2',
    diceValue: 3,
    turnExpiresAt: null,
    state: {
      p1: [[0,0,0],[0,0,0],[0,0,0]],
      p2: [[0,0,0],[0,0,0],[0,0,0]]
    },
    ...overrides
  }
}

describe('LocalAIBotService.evaluateColumn', () => {
  const bot = new LocalAIBotService()

  it('myGain is the die value when placing on an empty column', () => {
    const gameState = makeGameState({ diceValue: 6 })
    const { myGain } = bot.evaluateColumn(gameState, 6, 0)
    assert.strictEqual(myGain, 6)
  })

  it('myGain accounts for multiplier when matching dice already exist', () => {
    const gameState = makeGameState({
      state: {
        p1: [[0,0,0],[0,0,0],[0,0,0]],
        p2: [[6,0,0],[0,0,0],[0,0,0]]
      }
    })
    const { myGain } = bot.evaluateColumn(gameState, 6, 0)
    assert.strictEqual(myGain, 18)
  })

  it('theirLoss is 0 when opponent has no matching dice in the column', () => {
    const gameState = makeGameState({
      diceValue: 6,
      state: {
        p1: [[3,0,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[0,0,0],[0,0,0]]
      }
    })
    const { theirLoss } = bot.evaluateColumn(gameState, 6, 0)
    assert.strictEqual(theirLoss, 0)
  })

  it('theirLoss equals the score contribution of cancelled opponent dice', () => {
    const gameState = makeGameState({
      state: {
        p1: [[6,6,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[0,0,0],[0,0,0]]
      }
    })
    const { theirLoss } = bot.evaluateColumn(gameState, 6, 0)
    assert.strictEqual(theirLoss, 24)
  })

  it('theirLoss only cancels the matching value, leaves others intact', () => {
    const gameState = makeGameState({
      state: {
        p1: [[6,3,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[0,0,0],[0,0,0]]
      }
    })
    const { theirLoss } = bot.evaluateColumn(gameState, 6, 0)
    assert.strictEqual(theirLoss, 6)
  })
})

describe('LocalAIBotService.decide — easy', () => {
  it('returns a valid column index', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState()

    const promise = bot.decide(gameState, 'easy')
    mock.timers.runAll()
    const column = await promise

    assert.ok([0, 1, 2].includes(column))
    mock.timers.reset()
  })

  it('never returns a full column', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState({
      state: {
        p1: [[0,0,0],[0,0,0],[0,0,0]],
        p2: [[6,3,4],[0,0,0],[0,0,0]]
      }
    })

    const promise = bot.decide(gameState, 'easy')
    mock.timers.runAll()
    const column = await promise

    assert.notStrictEqual(column, 0)
    mock.timers.reset()
  })
})

describe('LocalAIBotService.decide — medium', () => {
  it('picks the column with the highest score gain for the bot', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState({
      diceValue: 3,
      state: {
        p1: [[0,0,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[3,0,0],[0,0,0]]
      }
    })

    const promise = bot.decide(gameState, 'medium')
    mock.timers.runAll()
    const column = await promise

    assert.strictEqual(column, 1)
    mock.timers.reset()
  })

  it('ignores opponent cancellation when choosing column', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState({
      diceValue: 6,
      state: {
        p1: [[6,6,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[6,0,0],[0,0,0]]
      }
    })

    const promise = bot.decide(gameState, 'medium')
    mock.timers.runAll()
    const column = await promise

    assert.strictEqual(column, 1)
    mock.timers.reset()
  })
})

describe('LocalAIBotService.decide — hard', () => {
  it('picks the column with the highest combined score (myGain + theirLoss)', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState({
      diceValue: 6,
      state: {
        p1: [[6,6,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[6,0,0],[0,0,0]]
      }
    })

    const promise = bot.decide(gameState, 'hard')
    mock.timers.runAll()
    const column = await promise

    assert.strictEqual(column, 0)
    mock.timers.reset()
  })

  it('picks highest myGain column when no cancellation is possible', async () => {
    mock.timers.enable(['setTimeout'])
    const bot = new LocalAIBotService()
    const gameState = makeGameState({
      diceValue: 4,
      state: {
        p1: [[0,0,0],[0,0,0],[0,0,0]],
        p2: [[0,0,0],[4,0,0],[0,0,0]]
      }
    })

    const promise = bot.decide(gameState, 'hard')
    mock.timers.runAll()
    const column = await promise

    assert.strictEqual(column, 1)
    mock.timers.reset()
  })
})
