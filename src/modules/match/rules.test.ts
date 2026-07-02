import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { RulesEngine } from './rules'
import type { BoardState } from '../../shared/types'

let rules: RulesEngine

beforeEach(() => {
  rules = new RulesEngine()
})

describe('RulesEngine.makeEmptyBoard', () => {
  it('creates gridSize columns each with gridSize zeros', () => {
    assert.deepStrictEqual(rules.makeEmptyBoard(3), [[0,0,0],[0,0,0],[0,0,0]])
  })
})

describe('RulesEngine.getFirstEmptySlot', () => {
  it('returns 0 for empty column', () => {
    assert.strictEqual(rules.getFirstEmptySlot([0,0,0]), 0)
  })

  it('returns 1 when first slot is filled', () => {
    assert.strictEqual(rules.getFirstEmptySlot([6,0,0]), 1)
  })

  it('returns -1 when column is full', () => {
    assert.strictEqual(rules.getFirstEmptySlot([6,3,2]), -1)
  })
})

describe('RulesEngine.compactColumn', () => {
  it('moves non-zero values to front, zeros to end', () => {
    assert.deepStrictEqual(rules.compactColumn([0,3,0]), [3,0,0])
  })

  it('is no-op when already compact', () => {
    assert.deepStrictEqual(rules.compactColumn([6,3,0]), [6,3,0])
  })
})

describe('RulesEngine.placeOnBoard', () => {
  it('places die in first empty slot of the column', () => {
    const board: BoardState = { p1: [[0,0,0],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] }
    const result = rules.placeOnBoard(board, 'p1', 0, 6)
    assert.deepStrictEqual(result.p1[0], [6,0,0])
  })

  it('does not mutate the original board', () => {
    const board: BoardState = { p1: [[0,0,0],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] }
    rules.placeOnBoard(board, 'p1', 0, 6)
    assert.deepStrictEqual(board.p1[0], [0,0,0])
  })
})

describe('RulesEngine.cancelOpponentDice', () => {
  it('removes all matching dice from opponent column', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[6,6,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    assert.deepStrictEqual(result.p2[0], [0,0,0])
  })

  it('compacts remaining dice after removal', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[3,6,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    assert.deepStrictEqual(result.p2[0], [3,0,0])
  })

  it('does not affect other columns', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[6,0,0],[6,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    assert.deepStrictEqual(result.p2[1], [6,0,0])
  })

  it('no-op when opponent has no matching dice', () => {
    const board: BoardState = { p1: [[6,0,0],[0,0,0],[0,0,0]], p2: [[3,0,0],[0,0,0],[0,0,0]] }
    const result = rules.cancelOpponentDice(board, 'p1', 0, 6)
    assert.deepStrictEqual(result.p2[0], [3,0,0])
  })
})

describe('RulesEngine.scoreColumn', () => {
  it('returns 0 for empty column', () => {
    assert.strictEqual(rules.scoreColumn([0,0,0]), 0)
  })

  it('scores a single die at face value', () => {
    assert.strictEqual(rules.scoreColumn([6,0,0]), 6)
  })

  it('doubles score for a pair — 6×2² = 24', () => {
    assert.strictEqual(rules.scoreColumn([6,6,0]), 24)
  })

  it('triples score for a triple — 6×3² = 54', () => {
    assert.strictEqual(rules.scoreColumn([6,6,6]), 54)
  })

  it('handles mixed values — [6,6,3]: 6×4 + 3×1 = 27', () => {
    assert.strictEqual(rules.scoreColumn([6,6,3]), 27)
  })
})

describe('RulesEngine.scoreBoard', () => {
  it('sums scores across all columns', () => {
    assert.strictEqual(rules.scoreBoard([[6,0,0],[6,6,0],[0,0,0]]), 30)
  })
})

describe('RulesEngine.isBoardFull', () => {
  it('returns false for empty board', () => {
    assert.strictEqual(rules.isBoardFull([[0,0,0],[0,0,0],[0,0,0]]), false)
  })

  it('returns true when all slots are filled', () => {
    assert.strictEqual(rules.isBoardFull([[6,3,2],[1,4,5],[2,6,3]]), true)
  })
})

describe('RulesEngine.rollDice', () => {
  it('always returns an integer between 1 and 6', () => {
    for (let i = 0; i < 100; i++) {
      const v = rules.rollDice()
      assert.ok(Number.isInteger(v))
      assert.ok(v >= 1)
      assert.ok(v <= 6)
    }
  })
})
