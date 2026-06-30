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

interface RoundTableDef {
  id: Generated<number>
  match_id: number
  round_number: number
  state: string | Record<string, unknown>  // mysql2 returns JSON columns pre-parsed
}

export type RoundTuple = Selectable<RoundTableDef>

export interface RoundTable {
  round: RoundTableDef
}
