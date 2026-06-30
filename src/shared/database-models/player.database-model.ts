import type { ColumnType, Generated, Selectable } from 'kysely'

interface PlayerTableDef {
  id: Generated<number>
  uuid: string
  username: string
  games_played: number
  won_games: number
  lost_games: number
  is_bot: number  // 0 or 1
  coins_balance: Generated<number>
  last_daily_claim: ColumnType<Date | null, Date | null | undefined, Date | null | undefined>
}

export type PlayerTuple = Selectable<PlayerTableDef>

export interface PlayerTable {
  player: PlayerTableDef
}
