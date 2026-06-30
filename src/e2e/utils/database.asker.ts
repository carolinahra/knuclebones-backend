import type { Kysely } from 'kysely'
import type { PlayerTable } from '../../shared/database-models/player.database-model'
import type { MatchTable } from '../../shared/database-models/match.database-model'
import type { CoinTransactionTable } from '../../shared/database-models/coins.database-model'

type DB = PlayerTable & MatchTable & CoinTransactionTable

export class DatabaseAsker {
  constructor(private readonly db: Kysely<DB>) {}

  async getPlayerBalance(playerUuid: string): Promise<number | null> {
    const row = await this.db
      .selectFrom('player')
      .select('coins_balance')
      .where('uuid', '=', playerUuid)
      .executeTakeFirst()
    return row?.coins_balance ?? null
  }

  async getMatch(matchId: number): Promise<{ status: string; winnerId: number | null } | null> {
    const row = await this.db
      .selectFrom('match')
      .select(['status', 'winner_id'])
      .where('id', '=', matchId)
      .executeTakeFirst()
    if (!row) return null
    return { status: row.status, winnerId: row.winner_id }
  }

  async getTransactions(matchId: number): Promise<Array<{ amount: number; type: string }>> {
    return this.db
      .selectFrom('transaction')
      .select(['amount', 'type'])
      .where('match_id', '=', matchId)
      .execute()
  }
}
