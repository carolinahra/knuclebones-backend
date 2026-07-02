import type { TurnTuple } from '../../shared/database-models/match.database-model'
import type { BoardState, Turn } from '../../shared/types'

export interface MatchTurnProps {
  id: number
  matchId: number
  matchRound: number
  player: Turn
  diceValue: number
  columnIndex: number
  boardState: BoardState
}

export class MatchTurn {
  readonly id: number
  readonly matchId: number
  readonly matchRound: number
  readonly player: Turn
  readonly diceValue: number
  readonly columnIndex: number
  readonly boardState: BoardState

  constructor(props: MatchTurnProps) {
    this.id = props.id
    this.matchId = props.matchId
    this.matchRound = props.matchRound
    this.player = props.player
    this.diceValue = props.diceValue
    this.columnIndex = props.columnIndex
    this.boardState = props.boardState
  }

  static fromTuple(row: TurnTuple): MatchTurn {
    return new MatchTurn({
      id: row.id,
      matchId: row.match_id,
      matchRound: row.match_round,
      player: row.player as Turn,
      diceValue: row.dice_value,
      columnIndex: row.column_index,
      boardState: (typeof row.board_state === 'string'
        ? JSON.parse(row.board_state)
        : row.board_state) as BoardState,
    })
  }
}
