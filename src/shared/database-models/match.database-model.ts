import type { Generated, Selectable } from 'kysely'

interface MatchTableDef {
  id: Generated<number>
  player1_id: number
  player2_id: number
  grid_size: number
  best_of: number
  coins_bet: number
  mode: string
  winner_id: number | null
  status: string
  created_at: Generated<Date>
  ended_at: Date | null
}

export type MatchTuple = Selectable<MatchTableDef>

export interface MatchTable {
  match: MatchTableDef
}

interface TurnTableDef {
  id: Generated<number>
  match_id: number
  match_round: number
  player: string
  dice_value: number
  column_index: number
  board_state: string | Record<string, unknown>  // mysql2 returns JSON pre-parsed
}

export type TurnTuple = Selectable<TurnTableDef>

export interface TurnTable {
  turn: TurnTableDef
}
