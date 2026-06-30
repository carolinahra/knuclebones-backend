import { Kysely, sql } from 'kysely'
import { Repository } from '../../shared/repository'
import type { PlayerTable } from '../../shared/database-models/player.database-model'
import type { CoinTransactionTable } from '../../shared/database-models/coins.database-model'
import { Player } from './player'

type DB = PlayerTable & CoinTransactionTable

export abstract class PlayerRepository extends Repository {
  abstract findByUuid(uuid: string): Promise<Player | null>
  abstract findById(id: number): Promise<Player | null>
  abstract create(uuid: string, username: string): Promise<Player>
  abstract updateUsername(uuid: string, username: string): Promise<Player | null>
  abstract seedBots(bots: { uuid: string; username: string }[]): Promise<void>
  abstract updateStats(uuid: string, result: 'win' | 'loss'): Promise<void>
  abstract claimDailyReward(playerId: number, amount: number): Promise<void>
  abstract transferCoins(fromPlayerId: number, toPlayerId: number, amount: number, matchId: number): Promise<void>
}

export class KyselyPlayerRepository extends PlayerRepository {
  constructor(private readonly db: Kysely<DB>) {
    super()
  }

  async findByUuid(uuid: string): Promise<Player | null> {
    const row = await this.db
      .selectFrom('player')
      .selectAll()
      .where('uuid', '=', uuid)
      .executeTakeFirst()
    return row ? Player.fromTuple(row) : null
  }

  async findById(id: number): Promise<Player | null> {
    const row = await this.db
      .selectFrom('player')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()
    return row ? Player.fromTuple(row) : null
  }

  async create(uuid: string, username: string): Promise<Player> {
    await this.db
      .insertInto('player')
      .values({ uuid, username, games_played: 0, won_games: 0, lost_games: 0, is_bot: 0 })
      .execute()
    return this.findByUuid(uuid) as Promise<Player>
  }

  async updateUsername(uuid: string, username: string): Promise<Player | null> {
    await this.db
      .updateTable('player')
      .set({ username })
      .where('uuid', '=', uuid)
      .execute()
    return this.findByUuid(uuid)
  }

  async seedBots(bots: { uuid: string; username: string }[]): Promise<void> {
    for (const bot of bots) {
      await this.db
        .insertInto('player')
        .ignore()
        .values({ uuid: bot.uuid, username: bot.username, games_played: 0, won_games: 0, lost_games: 0, is_bot: 1 })
        .execute()
    }
  }

  async updateStats(uuid: string, result: 'win' | 'loss'): Promise<void> {
    await this.db
      .updateTable('player')
      .set((eb) => ({
        games_played: eb('games_played', '+', 1),
        ...(result === 'win'
          ? { won_games: eb('won_games', '+', 1) }
          : { lost_games: eb('lost_games', '+', 1) }),
      }))
      .where('uuid', '=', uuid)
      .execute()
  }

  async claimDailyReward(playerId: number, amount: number): Promise<void> {
    await this.db
      .updateTable('player')
      .set({
        coins_balance: sql`coins_balance + ${amount}`,
        last_daily_claim: new Date(),
      })
      .where('id', '=', playerId)
      .execute()
  }

  async transferCoins(fromPlayerId: number, toPlayerId: number, amount: number, matchId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('player')
        .set({ coins_balance: sql`coins_balance - ${amount}` })
        .where('id', '=', fromPlayerId)
        .execute()

      await trx
        .updateTable('player')
        .set({ coins_balance: sql`coins_balance + ${amount}` })
        .where('id', '=', toPlayerId)
        .execute()

      await trx
        .insertInto('transaction')
        .values([
          { player_id: fromPlayerId, match_id: matchId, amount: -amount, type: 'bet_loss' },
          { player_id: toPlayerId, match_id: matchId, amount, type: 'bet_win' },
        ])
        .execute()
    })
  }
}
