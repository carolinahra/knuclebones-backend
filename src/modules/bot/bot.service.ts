import type { GameState, Difficulty } from "../../shared/types";

export abstract class BotService {
  abstract decide(
    gameState: GameState,
    difficulty: Difficulty,
  ): Promise<number>;
}
