import type { RoundTuple } from '../../shared/database-models/match.database-model'
import type { BoardState } from '../../shared/types'

export interface RoundProps {
  id: number
  matchId: number
  roundNumber: number
  state: BoardState
}

export class Round {
  readonly id: number
  readonly matchId: number
  readonly roundNumber: number
  readonly state: BoardState

  constructor(props: RoundProps) {
    this.id = props.id
    this.matchId = props.matchId
    this.roundNumber = props.roundNumber
    this.state = props.state
  }

  static fromTuple(row: RoundTuple): Round {
    return new Round({
      id: row.id,
      matchId: row.match_id,
      roundNumber: row.round_number,
      state: (typeof row.state === 'string' ? JSON.parse(row.state) : row.state) as BoardState,
    })
  }
}
