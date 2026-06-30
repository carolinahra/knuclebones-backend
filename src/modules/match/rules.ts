import type { BoardState, Turn } from "../../shared/types";

export class RulesEngine {
  makeEmptyBoard(gridSize: number): number[][] {
    return Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  }

  getFirstEmptySlot(column: number[]): number {
    return column.indexOf(0);
  }

  compactColumn(column: number[]): number[] {
    const filled = column.filter((v) => v !== 0);
    return [...filled, ...Array(column.length - filled.length).fill(0)];
  }

  placeOnBoard(
    board: BoardState,
    player: Turn,
    columnIndex: number,
    diceValue: number,
  ): BoardState {
    const newBoard: BoardState = {
      p1: board.p1.map((column) => [...column]),
      p2: board.p2.map((column) => [...column]),
    };
    const column = newBoard[player][columnIndex];
    const slotIndex = this.getFirstEmptySlot(column);
    column[slotIndex] = diceValue;
    return newBoard;
  }

  cancelOpponentDice(
    board: BoardState,
    attacker: Turn,
    columnIndex: number,
    diceValue: number,
  ): BoardState {
    const defender: Turn = attacker === "p1" ? "p2" : "p1";
    const newBoard: BoardState = {
      p1: board.p1.map((column) => [...column]),
      p2: board.p2.map((column) => [...column]),
    };
    newBoard[defender][columnIndex] = this.compactColumn(
      newBoard[defender][columnIndex].map((v) => (v === diceValue ? 0 : v)),
    );
    return newBoard;
  }

  scoreColumn(column: number[]): number {
    const counts = new Map<number, number>();
    for (const v of column) {
      if (v !== 0) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    let score = 0;
    for (const [value, count] of counts) {
      score += value * count * count;
    }
    return score;
  }

  scoreBoard(board: number[][]): number {
    return board.reduce((total, column) => total + this.scoreColumn(column), 0);
  }

  isBoardFull(board: number[][]): boolean {
    return board.every((column) => column.every((v) => v !== 0));
  }

  rollDice(): number {
    return Math.floor(Math.random() * 6) + 1;
  }
}
