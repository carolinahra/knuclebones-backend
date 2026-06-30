import type { Generated, Selectable } from 'kysely'

interface CoinTransactionTableDef {
  id: Generated<number>
  player_id: number
  match_id: number
  amount: number
  type: string
  created_at: Generated<Date>
}

export type CoinTransactionTuple = Selectable<CoinTransactionTableDef>

export interface CoinTransactionTable {
  transaction: CoinTransactionTableDef
}
