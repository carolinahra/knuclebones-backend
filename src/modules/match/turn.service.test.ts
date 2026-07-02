import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fn, mocked, assertCalledWith } from '../../test-utils/mock'
import { TurnService } from './turn.service'
import type { TurnRepository } from './turn.repository'
import { MatchTurn } from './turn'

const boardState = {
  p1: [[1, 2, 3], [0, 0, 0], [0, 0, 0]],
  p2: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
}

function makeMockTurnRepository(): TurnRepository {
  return {
    insert: fn(),
    getByMatchId: fn(),
  } as unknown as TurnRepository
}

describe('TurnService.saveTurn', () => {
  it('inserts turn with player, diceValue, columnIndex, and boardState', async () => {
    const turnRepository = makeMockTurnRepository()
    mocked(turnRepository.insert).mockResolvedValue(undefined)
    const turnService = new TurnService(turnRepository)

    await turnService.saveTurn(1, 1, 'p1', 4, 0, boardState)

    assertCalledWith(mocked(turnRepository.insert), 1, 1, 'p1', 4, 0, boardState)
  })

  it('delegates insert for a second player', async () => {
    const turnRepository = makeMockTurnRepository()
    mocked(turnRepository.insert).mockResolvedValue(undefined)
    const turnService = new TurnService(turnRepository)

    await turnService.saveTurn(5, 1, 'p2', 6, 2, boardState)

    assertCalledWith(mocked(turnRepository.insert), 5, 1, 'p2', 6, 2, boardState)
  })
})

describe('TurnService.getByMatchId', () => {
  it('delegates to repository', async () => {
    const turnRepository = makeMockTurnRepository()
    const expectedTurns = [
      new MatchTurn({ id: 1, matchId: 1, matchRound: 1, player: 'p1', diceValue: 3, columnIndex: 0, boardState }),
    ]
    mocked(turnRepository.getByMatchId).mockResolvedValue(expectedTurns)
    const turnService = new TurnService(turnRepository)

    const result = await turnService.getByMatchId(1)

    assert.deepStrictEqual(result, expectedTurns)
  })
})
