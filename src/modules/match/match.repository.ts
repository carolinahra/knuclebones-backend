import { Kysely } from "kysely";
import { Repository } from "../../shared/repository";
import type {
  MatchTable,
  RoundTable,
} from "../../shared/database-models/match.database-model";
import type { PlayerTable } from "../../shared/database-models/player.database-model";
import type { BoardState, MatchStatus } from "../../shared/types";
import type { CreateMatchConfig, MatchWithPlayers } from "./match.types";
import { Round } from "./round";

type MatchDb = MatchTable & RoundTable & PlayerTable;

export abstract class MatchRepository extends Repository {
  abstract create(config: CreateMatchConfig): Promise<number>;
  abstract findById(matchId: number): Promise<MatchWithPlayers | null>;
  abstract insertRound(
    matchId: number,
    roundNumber: number,
    state: BoardState,
  ): Promise<void>;
  abstract getRounds(matchId: number): Promise<Round[]>;
  abstract endMatch(
    matchId: number,
    winnerId: number | null,
    status?: MatchStatus,
  ): Promise<void>;
  abstract getHistoryByPlayerUuid(
    playerUuid: string,
  ): Promise<MatchWithPlayers[]>;
}

export class KyselyMatchRepository extends MatchRepository {
  constructor(private readonly db: Kysely<MatchDb>) {
    super();
  }

  async create(config: CreateMatchConfig): Promise<number> {
    const result = await this.db
      .insertInto("match")
      .values({
        player1_id: config.player1Id,
        player2_id: config.player2Id,
        grid_size: config.gridSize,
        best_of: config.bestOf,
        coins_bet: config.coinsBet,
        mode: config.mode,
        status: "in_progress",
      })
      .executeTakeFirstOrThrow();
    return Number(result.insertId);
  }

  async findById(matchId: number): Promise<MatchWithPlayers | null> {
    const row = await this.db
      .selectFrom("match as m")
      .innerJoin("player as p1", "p1.id", "m.player1_id")
      .innerJoin("player as p2", "p2.id", "m.player2_id")
      .leftJoin("player as pw", "pw.id", "m.winner_id")
      .select([
        "m.id",
        "m.grid_size as gridSize",
        "m.best_of as bestOf",
        "m.coins_bet as coinsBet",
        "m.mode",
        "m.status",
        "m.player1_id as player1Id",
        "p1.uuid as player1Uuid",
        "m.player2_id as player2Id",
        "p2.uuid as player2Uuid",
        "pw.uuid as winnerUuid",
        "m.ended_at as endedAt",
      ])
      .where("m.id", "=", matchId)
      .executeTakeFirst();
    return (row as MatchWithPlayers) ?? null;
  }

  async insertRound(
    matchId: number,
    roundNumber: number,
    state: BoardState,
  ): Promise<void> {
    await this.db
      .insertInto("round")
      .values({
        match_id: matchId,
        round_number: roundNumber,
        state: JSON.stringify(state),
      })
      .execute();
  }

  async getRounds(matchId: number): Promise<Round[]> {
    const rows = await this.db
      .selectFrom("round")
      .selectAll()
      .where("match_id", "=", matchId)
      .orderBy("round_number", "asc")
      .execute();
    return rows.map(Round.fromTuple);
  }

  async endMatch(
    matchId: number,
    winnerId: number | null,
    status: MatchStatus = "completed",
  ): Promise<void> {
    await this.db
      .updateTable("match")
      .set({ winner_id: winnerId, status, ended_at: new Date() })
      .where("id", "=", matchId)
      .execute();
  }

  async getHistoryByPlayerUuid(
    playerUuid: string,
  ): Promise<MatchWithPlayers[]> {
    return this.db
      .selectFrom("match as m")
      .innerJoin("player as p1", "p1.id", "m.player1_id")
      .innerJoin("player as p2", "p2.id", "m.player2_id")
      .leftJoin("player as pw", "pw.id", "m.winner_id")
      .select([
        "m.id",
        "m.grid_size as gridSize",
        "m.best_of as bestOf",
        "m.coins_bet as coinsBet",
        "m.mode",
        "m.status",
        "m.player1_id as player1Id",
        "p1.uuid as player1Uuid",
        "m.player2_id as player2Id",
        "p2.uuid as player2Uuid",
        "pw.uuid as winnerUuid",
        "m.ended_at as endedAt",
      ])
      .where((eb) =>
        eb.or([eb("p1.uuid", "=", playerUuid), eb("p2.uuid", "=", playerUuid)]),
      )
      .where("m.status", "=", "completed")
      .orderBy("m.created_at", "desc")
      .execute() as Promise<MatchWithPlayers[]>;
  }
}
