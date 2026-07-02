import type { BoardState, Turn } from '../../shared/types'
import type { TurnRepository } from './turn.repository'
import type { MatchTurn } from './turn'

export class TurnService {
  constructor(private readonly turnRepository: TurnRepository) {}

  async saveTurn(
    matchId: number,
    matchRound: number,
    player: Turn,
    diceValue: number,
    columnIndex: number,
    boardState: BoardState,
  ): Promise<void> {
    // Retry risk: if Redis writeGameState fails after this insert, a retry will insert a duplicate board state row. Winner determination is unaffected (last row per matchRound wins); replay may show a duplicate move.
    await this.turnRepository.insert(matchId, matchRound, player, diceValue, columnIndex, boardState)
  }

  async getByMatchId(matchId: number): Promise<MatchTurn[]> {
    return this.turnRepository.getByMatchId(matchId)
  }
}
