import type { Kysely } from "kysely";
import type Redis from "ioredis";
import type { PlayerTable } from "../../shared/database-models/player.database-model";
import type { MatchTable, TurnTable } from "../../shared/database-models/match.database-model";
import type { CoinTransactionTable } from "../../shared/database-models/coins.database-model";
import type { GameState } from "../../shared/types";

type DB = PlayerTable & MatchTable & TurnTable & CoinTransactionTable;

export class DatabaseAsker {
  constructor(
    private readonly db: Kysely<DB>,
    private readonly redis: Redis,
  ) {}

  async insertPlayer(uuid: string, username = ""): Promise<{ id: number; uuid: string }> {
    const result = await this.db
      .insertInto("player")
      .values({ uuid, username, games_played: 0, won_games: 0, lost_games: 0, is_bot: 0 })
      .executeTakeFirstOrThrow();
    return { id: Number(result.insertId), uuid };
  }

  async insertMatch(
    player1Uuid: string,
    player2Uuid: string,
    mode = "pvp_private",
    opts: { gridSize?: number; bestOf?: number; coinsBet?: number } = {},
  ): Promise<number> {
    const { gridSize = 3, bestOf = 1, coinsBet = 0 } = opts;

    const [p1Row, p2Row] = await Promise.all([
      this.db.selectFrom("player").select("id").where("uuid", "=", player1Uuid).executeTakeFirstOrThrow(),
      this.db.selectFrom("player").select("id").where("uuid", "=", player2Uuid).executeTakeFirstOrThrow(),
    ]);

    const result = await this.db
      .insertInto("match")
      .values({
        player1_id: p1Row.id,
        player2_id: p2Row.id,
        grid_size: gridSize,
        best_of: bestOf,
        coins_bet: coinsBet,
        mode,
        status: "in_progress",
      })
      .executeTakeFirstOrThrow();
    const matchId = Number(result.insertId);

    const makeBoard = (): number[][] =>
      Array.from({ length: gridSize }, () => Array<number>(gridSize).fill(0));
    const gameState: GameState = {
      currentTurn: "p1",
      diceValue: Math.ceil(Math.random() * 6),
      turnExpiresAt: null,
      matchRoundNumber: 1,
      state: { p1: makeBoard(), p2: makeBoard() },
    };
    await this.redis.set(`game:${matchId}`, JSON.stringify(gameState), "EX", 3600);

    return matchId;
  }

  async getGameState(matchId: number): Promise<GameState | null> {
    const raw = await this.redis.get(`game:${matchId}`);
    return raw ? (JSON.parse(raw) as GameState) : null;
  }

  async getTurns(matchId: number): Promise<Array<{ player: string; matchRound: number }>> {
    const rows = await this.db
      .selectFrom("turn")
      .select(["player", "match_round"])
      .where("match_id", "=", matchId)
      .orderBy("id", "asc")
      .execute();
    return rows.map((row) => ({ player: row.player, matchRound: row.match_round }));
  }

  async getPlayerBalance(playerUuid: string): Promise<number | null> {
    const row = await this.db
      .selectFrom("player")
      .select("coins_balance")
      .where("uuid", "=", playerUuid)
      .executeTakeFirst();
    return row?.coins_balance ?? null;
  }

  async getMatch(
    matchId: number,
  ): Promise<{ status: string; winnerId: number | null } | null> {
    const row = await this.db
      .selectFrom("match")
      .select(["status", "winner_id"])
      .where("id", "=", matchId)
      .executeTakeFirst();
    if (!row) return null;
    return { status: row.status, winnerId: row.winner_id };
  }

  async getTransactions(
    matchId: number,
  ): Promise<Array<{ amount: number; type: string }>> {
    return this.db
      .selectFrom("transaction")
      .select(["amount", "type"])
      .where("match_id", "=", matchId)
      .execute();
  }
}
