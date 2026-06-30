import { BotService } from "./bot.service";
import type { GameState, Difficulty } from "../../shared/types";

const THINK_DELAY_MS: Record<Difficulty, [min: number, max: number]> = {
  easy: [1200, 2000],
  medium: [700, 1200],
  hard: [400, 800],
};

export class LocalAIBotService extends BotService {
  async decide(gameState: GameState, difficulty: Difficulty): Promise<number> {
    const validColumns = this.getValidColumns(gameState);
    const dieValue = gameState.diceValue!;

    await this.waitThinkDelay(difficulty);

    switch (difficulty) {
      case "easy":
        return this.easyDecide(validColumns);
      case "medium":
        return this.mediumDecide(validColumns, gameState, dieValue);
      case "hard":
        return this.hardDecide(validColumns, gameState, dieValue);
    }
  }

  private evaluateColumn(
    gameState: GameState,
    dieValue: number,
    columnIndex: number,
  ): { myGain: number; theirLoss: number } {
    const botColumn = gameState.state.p2[columnIndex];
    const opponentColumn = gameState.state.p1[columnIndex];

    const botColumnAfter = [...botColumn];
    const emptySlotIndex = botColumnAfter.findIndex((slot) => slot === 0);
    botColumnAfter[emptySlotIndex] = dieValue;
    const myGain =
      this.columnScore(botColumnAfter) - this.columnScore(botColumn);

    const opponentColumnAfter = opponentColumn.map((slot) =>
      slot === dieValue ? 0 : slot,
    );
    const theirLoss =
      this.columnScore(opponentColumn) - this.columnScore(opponentColumnAfter);

    return { myGain, theirLoss };
  }

  private columnScore(column: number[]): number {
    const counts = new Map<number, number>();
    for (const die of column) {
      if (die !== 0) {
        counts.set(die, (counts.get(die) ?? 0) + 1);
      }
    }
    let score = 0;
    for (const [value, count] of counts) {
      score += count * count * value;
    }
    return score;
  }

  private getValidColumns(gameState: GameState): number[] {
    return gameState.state.p2
      .map((column, index) => ({ column, index }))
      .filter(({ column }) => column.some((slot) => slot === 0))
      .map(({ index }) => index);
  }

  private easyDecide(validColumns: number[]): number {
    const randomIndex = Math.floor(Math.random() * validColumns.length);
    return validColumns[randomIndex];
  }

  private mediumDecide(
    validColumns: number[],
    gameState: GameState,
    dieValue: number,
  ): number {
    let bestColumn = validColumns[0];
    let bestScore = 0;

    for (const column of validColumns) {
      const { myGain } = this.evaluateColumn(gameState, dieValue, column);
      if (myGain > bestScore) {
        bestScore = myGain;
        bestColumn = column;
      }
    }

    return bestColumn;
  }

  private hardDecide(
    validColumns: number[],
    gameState: GameState,
    dieValue: number,
  ): number {
    let bestColumn = validColumns[0];
    let bestScore = 0;

    for (const column of validColumns) {
      const { myGain, theirLoss } = this.evaluateColumn(
        gameState,
        dieValue,
        column,
      );
      const totalScore = myGain + theirLoss;

      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestColumn = column;
      }
    }

    return bestColumn;
  }

  private waitThinkDelay(difficulty: Difficulty): Promise<void> {
    const [min, max] = THINK_DELAY_MS[difficulty];
    const ms = Math.floor(Math.random() * (max - min) + min);
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
