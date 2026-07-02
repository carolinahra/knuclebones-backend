import type Redis from "ioredis";
import { InvalidMoveException, NotYourTurnException, NotBotModeException, SessionExpiredException, BotsCannotBetException, NotMatchParticipantException } from '../../shared/exceptions'
import type {
  GameState,
  Turn,
  MatchMode,
  Difficulty,
  BoardState,
} from "../../shared/types";
import { RulesEngine } from "./rules";
import type { MatchRepository } from "./match.repository";
import type { BotService } from "../bot/bot.service";
import type { CoinsService } from "../coins/coins.service";
import type { PlayerService } from "../player/player.service";
import type { TurnService } from "./turn.service";
import type {
  CreateMatchConfig,
  MatchWithPlayers,
  PlaceDieResult,
} from "./match.types";
import type { MatchTurn } from "./turn";

export class MatchService {
  private readonly rules: RulesEngine;

  constructor(
    private readonly matchRepository: MatchRepository,
    private readonly botService: BotService,
    private readonly coinsService: CoinsService,
    private readonly playerService: PlayerService,
    private readonly redis: Redis,
    private readonly turnService: TurnService,
    rulesEngine?: RulesEngine,
  ) {
    this.rules = rulesEngine ?? new RulesEngine();
  }

  async placeDie(
    matchId: number,
    playerUuid: string,
    columnIndex: number,
  ): Promise<PlaceDieResult> {
    const [gameState, match] = await Promise.all([
      this.readGameState(matchId),
      this.matchRepository.findById(matchId),
    ]);
    if (!match) throw new SessionExpiredException();
    if (playerUuid !== match.player1Uuid && playerUuid !== match.player2Uuid) {
      throw new NotMatchParticipantException();
    }

    if (gameState.turnExpiresAt && Date.now() > gameState.turnExpiresAt) {
      const playerTurn: Turn = match.player1Uuid === playerUuid ? "p1" : "p2";
      const validCols = gameState.state[playerTurn]
        .map((col, i) => ({ col, i }))
        .filter(({ col }) => this.rules.getFirstEmptySlot(col) !== -1)
        .map(({ i }) => i);
      columnIndex = validCols[Math.floor(Math.random() * validCols.length)];
    }

    const playerTurn: Turn = match.player1Uuid === playerUuid ? "p1" : "p2";
    if (gameState.currentTurn !== playerTurn) throw new NotYourTurnException();

    const column = gameState.state[playerTurn][columnIndex];
    if (!column || this.rules.getFirstEmptySlot(column) === -1)
      throw new InvalidMoveException();

    const diceValue = gameState.diceValue!;
    let newBoard = this.rules.placeOnBoard(
      gameState.state,
      playerTurn,
      columnIndex,
      diceValue,
    );
    newBoard = this.rules.cancelOpponentDice(
      newBoard,
      playerTurn,
      columnIndex,
      diceValue,
    );

    await this.turnService.saveTurn(
      matchId,
      gameState.matchRoundNumber,
      playerTurn,
      diceValue,
      columnIndex,
      newBoard,
    );

    if (this.rules.isBoardFull(newBoard[playerTurn])) {
      return this.handleRoundEnd(matchId, match, newBoard, gameState.matchRoundNumber);
    }

    const nextTurn: Turn = playerTurn === "p1" ? "p2" : "p1";
    const newState: GameState = {
      currentTurn: nextTurn,
      diceValue: this.rules.rollDice(),
      turnExpiresAt: null,
      matchRoundNumber: gameState.matchRoundNumber,
      state: newBoard,
    };
    await this.writeGameState(matchId, newState);
    return { gameState: newState, outcome: "turn_changed" };
  }

  async createMatch(
    config: CreateMatchConfig,
  ): Promise<{ matchId: number; gameState: GameState }> {
    if (config.coinsBet > 0 && config.mode !== 'pvp_private' && config.mode !== 'pvp_public') {
      throw new BotsCannotBetException();
    }
    const matchId = await this.matchRepository.create(config);
    const gameState: GameState = {
      currentTurn: "p1",
      diceValue: this.rules.rollDice(),
      turnExpiresAt: null,
      matchRoundNumber: 1,
      state: {
        p1: this.rules.makeEmptyBoard(config.gridSize),
        p2: this.rules.makeEmptyBoard(config.gridSize),
      },
    };
    await this.writeGameState(matchId, gameState);
    return { matchId, gameState };
  }

  async botPlay(matchId: number): Promise<PlaceDieResult> {
    const [gameState, match] = await Promise.all([
      this.readGameState(matchId),
      this.matchRepository.findById(matchId),
    ]);
    if (!match) throw new SessionExpiredException();

    const difficulty = this.modeToDifficulty(match.mode);
    if (!difficulty) throw new NotBotModeException()

    const column = await this.botService.decide(gameState, difficulty);
    return this.placeDie(matchId, match.player2Uuid, column);
  }

  private modeToDifficulty(mode: MatchMode): Difficulty | null {
    if (mode === "bot_easy") return "easy";
    if (mode === "bot_medium") return "medium";
    if (mode === "bot_hard") return "hard";
    return null;
  }

  async getGameState(matchId: number): Promise<GameState> {
    return this.readGameState(matchId);
  }

  async getById(matchId: number): Promise<MatchWithPlayers | null> {
    return this.matchRepository.findById(matchId);
  }

  async getHistoryByPlayerUuid(playerUuid: string): Promise<MatchWithPlayers[]> {
    return this.matchRepository.getHistoryByPlayerUuid(playerUuid);
  }

  async forfeitMatch(
    matchId: number,
    disconnectedUuid: string,
  ): Promise<{ winnerUuid: string; loserUuid: string } | null> {
    const match = await this.matchRepository.findById(matchId);
    if (!match || match.status !== "in_progress") return null;

    const isP1 = match.player1Uuid === disconnectedUuid;
    const winnerUuid = isP1 ? match.player2Uuid : match.player1Uuid;
    const winnerId = isP1 ? match.player2Id : match.player1Id;
    const loserUuid = disconnectedUuid;

    await this.matchRepository.endMatch(matchId, winnerId, "abandoned");
    await Promise.all([
      this.playerService.updateStats(winnerUuid, "win"),
      this.playerService.updateStats(loserUuid, "loss"),
    ]);

    if (match.coinsBet > 0) {
      await this.coinsService.transfer(loserUuid, winnerUuid, match.coinsBet, matchId);
    }

    await Promise.all([
      this.redis.del(`game:${matchId}`),
      this.redis.del(`forfeit:${matchId}`),
      this.redis.del(`player_match:${disconnectedUuid}`),
    ]);
    return { winnerUuid, loserUuid };
  }

  async setDisconnectDeadline(
    matchId: number,
    uuid: string,
    graceMs: number,
  ): Promise<void> {
    const expiresAt = Date.now() + graceMs;
    const ttlMs = graceMs + 5_000;
    await Promise.all([
      this.redis.set(
        `forfeit:${matchId}`,
        JSON.stringify({ uuid, expiresAt }),
        "PX",
        ttlMs,
      ),
      this.redis.set(`player_match:${uuid}`, String(matchId), "PX", ttlMs),
    ]);
  }

  async clearDisconnectDeadline(matchId: number, uuid?: string): Promise<boolean> {
    const raw = await this.redis.get(`forfeit:${matchId}`);
    if (!raw) return false;

    const stored = JSON.parse(raw) as { uuid: string; expiresAt: number };
    if (uuid !== undefined && stored.uuid !== uuid) return false;

    await this.redis.del(`forfeit:${matchId}`);
    if (uuid) await this.redis.del(`player_match:${uuid}`);
    return true;
  }

  async getActiveMatchForPlayer(uuid: string): Promise<number | null> {
    const raw = await this.redis.get(`player_match:${uuid}`);
    if (!raw) return null;
    const matchId = Number(raw);
    const match = await this.matchRepository.findById(matchId);
    if (!match || match.status !== 'in_progress') {
      await this.redis.del(`player_match:${uuid}`);
      return null;
    }
    return matchId;
  }

  async expireMatch(matchId: number): Promise<void> {
    const match = await this.matchRepository.findById(matchId)
    if (!match || match.status !== 'in_progress') return
    await this.matchRepository.endMatch(matchId, null, 'abandoned')
    await Promise.all([
      this.redis.del(`game:${matchId}`),
      this.redis.del(`forfeit:${matchId}`),
    ])
  }

  async resolveExpiredForfeit(
    matchId: number,
  ): Promise<{ winnerUuid: string; loserUuid: string } | null> {
    const raw = await this.redis.get(`forfeit:${matchId}`);
    if (!raw) return null;

    const { uuid, expiresAt } = JSON.parse(raw) as {
      uuid: string;
      expiresAt: number;
    };
    if (Date.now() < expiresAt) return null;

    return this.forfeitMatch(matchId, uuid);
  }

  private async readGameState(matchId: number): Promise<GameState> {
    const raw = await this.redis.get(`game:${matchId}`);
    if (!raw) throw new SessionExpiredException();
    return JSON.parse(raw) as GameState;
  }

  private async writeGameState(
    matchId: number,
    state: GameState,
  ): Promise<void> {
    await this.redis.set(`game:${matchId}`, JSON.stringify(state), "EX", 3600);
  }

  private determineMatchWinner(
    turns: MatchTurn[],
    bestOf: number,
  ): Turn | null {
    // turns are ordered by id ASC — last entry per matchRound = final board for that round
    const lastByRound = new Map<number, MatchTurn>();
    for (const turn of turns) {
      lastByRound.set(turn.matchRound, turn);
    }
    const wins = { p1: 0, p2: 0 };
    for (const [, lastTurn] of lastByRound) {
      const p1 = this.rules.scoreBoard(lastTurn.boardState.p1);
      const p2 = this.rules.scoreBoard(lastTurn.boardState.p2);
      if (p1 > p2) wins.p1++;
      else if (p2 > p1) wins.p2++;
    }
    const needed = Math.ceil(bestOf / 2);
    if (wins.p1 >= needed) return "p1";
    if (wins.p2 >= needed) return "p2";
    return null;
  }

  private async handleRoundEnd(
    matchId: number,
    match: MatchWithPlayers,
    boardState: BoardState,
    currentMatchRound: number,
  ): Promise<PlaceDieResult> {
    const allTurns = await this.turnService.getByMatchId(matchId);
    const winner = this.determineMatchWinner(allTurns, match.bestOf);
    const p1Score = this.rules.scoreBoard(boardState.p1);
    const p2Score = this.rules.scoreBoard(boardState.p2);

    if (winner) {
      const winnerUuid =
        winner === "p1" ? match.player1Uuid : match.player2Uuid;
      const loserUuid =
        winner === "p1" ? match.player2Uuid : match.player1Uuid;
      const winnerId = winner === "p1" ? match.player1Id : match.player2Id;
      await this.matchRepository.endMatch(matchId, winnerId);

      await Promise.all([
        this.playerService.updateStats(winnerUuid, "win"),
        this.playerService.updateStats(loserUuid, "loss"),
      ]);

      if (match.coinsBet > 0) {
        await this.coinsService.transfer(
          loserUuid,
          winnerUuid,
          match.coinsBet,
          matchId,
        );
      }

      await this.redis.del(`game:${matchId}`);
      const emptyState: GameState = {
        currentTurn: winner,
        diceValue: null,
        turnExpiresAt: null,
        matchRoundNumber: currentMatchRound,
        state: boardState,
      };
      return {
        gameState: emptyState,
        outcome: "match_ended",
        matchWinnerUuid: winnerUuid,
        p1Score,
        p2Score,
      };
    }

    const newState: GameState = {
      currentTurn: "p1",
      diceValue: this.rules.rollDice(),
      turnExpiresAt: null,
      matchRoundNumber: currentMatchRound + 1,
      state: {
        p1: this.rules.makeEmptyBoard(match.gridSize),
        p2: this.rules.makeEmptyBoard(match.gridSize),
      },
    };
    await this.writeGameState(matchId, newState);
    const roundWinner: Turn | 'draw' = p1Score > p2Score ? "p1" : p2Score > p1Score ? "p2" : "draw";
    return {
      gameState: newState,
      outcome: "round_ended",
      roundWinner,
      p1Score,
      p2Score,
    };
  }
}
