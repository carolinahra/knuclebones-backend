import { describe, it, expect, beforeEach } from 'vitest'
import { RulesEngine } from './rules'
import type { BoardState } from '../../shared/types'

let rules: RulesEngine

beforeEach(() => {
  rules = new RulesEngine()
})

describe('RulesEngine.makeEmptyBoard', () => {
  it('creates gridSize columns each with gridSize zeros', () => {
    expect(rules.makeEmptyBoard(3)).toEqual([[0,0,0],[0,0,0],[0,0,0]])
  })
})

describe('RulesEngine.getFirstEmptySlot', () => {
  it('returns 0 for empty column', () => {
    expect(rules.getFirstEmptySlot([0,0,0])).toBe(0)
  })

  it('returns 1 when first slot is filled', () => {
    expect(rules.getFirstEmptySlot([6,0,0])).toBe(1)
  })

  it('returns -1 when column is full', () => {
    expect(rules.getFirstEmptySlot([6,3,2])).toBe(-1)
  })
})

describe('RulesEngine.compactColumn', () => {
  it('moves non-zero values to front, zeros to end', () => {
    expect(rules.compactColumn([0,3,0])).toEqual([3,0,0])
  })

  it('is no-op when already compact', () => {
    expect(rules.compactColumn([6,3,0])).toEqual([6,3,0])
  })
})

describe('RulesEngine.placeOnBoard', () => {
  it('places die in first empty slot of the column', () => {
    const board: BoardState = { p1: [[0,0,0],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] }
    const result = rules.placeOnBoard(board, 'p1', 0, 6)
    expect(result.p1[0]).toEqual([6,0,0])
  })

  it('does not mutate the original board', () => {
    const board: BoardState = { p1: [[0,0,0],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] }
    rules.placeOnBoard(board, 'p1', 0, 6)
    expect(board.p1[0]).toEqual([0,0,0])
  })
})

describe('RulesEngine.cancelOpponentDice', () => {
  it('removes all matching dice from opponent column', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[6,6,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    expect(result.p2[0]).toEqual([0,0,0])
  })

  it('compacts remaining dice after removal', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[3,6,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    expect(result.p2[0]).toEqual([3,0,0])
  })

  it('does not affect other columns', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[6,0,0],[6,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    expect(result.p2[1]).toEqual([6,0,0])
  })

  it('no-op when opponent has no matching dice', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[3,0,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    expect(result.p2[0]).toEqual([3,0,0])
  })
})

describe('RulesEngine.scoreColumn', () => {
  it('returns 0 for empty column', () => {
    expect(rules.scoreColumn([0,0,0])).toBe(0)
  })

  it('scores a single die at face value', () => {
    expect(rules.scoreColumn([6,0,0])).toBe(6)
  })

  it('doubles score for a pair — 6×2² = 24', () => {
    expect(rules.scoreColumn([6,6,0])).toBe(24)
  })

  it('triples score for a triple — 6×3² = 54', () => {
    expect(rules.scoreColumn([6,6,6])).toBe(54)
  })

  it('handles mixed values — [6,6,3]: 6×4 + 3×1 = 27', () => {
    expect(rules.scoreColumn([6,6,3])).toBe(27)
  })
})

describe('RulesEngine.scoreBoard', () => {
  it('sums scores across all columns', () => {
    expect(rules.scoreBoard([[6,0,0],[6,6,0],[0,0,0]])).toBe(30)
  })
})

describe('RulesEngine.isBoardFull', () => {
  it('returns false for empty board', () => {
    expect(rules.isBoardFull([[0,0,0],[0,0,0],[0,0,0]])).toBe(false)
  })

  it('returns true when all slots are filled', () => {
    expect(rules.isBoardFull([[6,3,2],[1,4,5],[2,6,3]])).toBe(true)
  })
})

describe('RulesEngine.rollDice', () => {
  it('always returns an integer between 1 and 6', () => {
    for (let i = 0; i < 100; i++) {
      const v = rules.rollDice()
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(1)
      expect(v).toBeLessThanOrEqual(6)
    }
  })
})
