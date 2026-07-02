import { Kysely } from 'kysely'
import { Repository } from '../../shared/repository'
import type { TurnTable } from '../../shared/database-models/match.database-model'
import type { BoardState, Turn } from '../../shared/types'
import { MatchTurn } from './turn'

export abstract class TurnRepository extends Repository {
  abstract insert(
    matchId: number,
    matchRound: number,
    player: Turn,
    diceValue: number,
    columnIndex: number,
    boardState: BoardState,
  ): Promise<void>

  abstract getByMatchId(matchId: number): Promise<MatchTurn[]>
}

export class KyselyTurnRepository extends TurnRepository {
  constructor(private readonly db: Kysely<TurnTable>) {
    super()
  }

  async insert(
    matchId: number,
    matchRound: number,
    player: Turn,
    diceValue: number,
    columnIndex: number,
    boardState: BoardState,
  ): Promise<void> {
    await this.db
      .insertInto('turn')
      .values({
        match_id: matchId,
        match_round: matchRound,
        player,
        dice_value: diceValue,
        column_index: columnIndex,
        board_state: JSON.stringify(boardState),
      })
      .execute()
  }

  async getByMatchId(matchId: number): Promise<MatchTurn[]> {
    const rows = await this.db
      .selectFrom('turn')
      .selectAll()
      .where('match_id', '=', matchId)
      .orderBy('id', 'asc')
      .execute()
    return rows.map(MatchTurn.fromTuple)
  }
}
