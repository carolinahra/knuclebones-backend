export type Turn = 'p1' | 'p2'
export type MatchMode = 'pvp_private' | 'pvp_public' | 'bot_easy' | 'bot_medium' | 'bot_hard'
export type MatchStatus = 'in_progress' | 'completed' | 'abandoned'
export type Difficulty = 'easy' | 'medium' | 'hard'

// Board[columnIndex][rowIndex] — 0 means empty slot
export type Board = number[][]

export interface BoardState {
  p1: Board
  p2: Board
}

export interface GameState {
  currentTurn: Turn
  diceValue: number | null
  turnExpiresAt: number | null
  matchRoundNumber: number
  state: BoardState
}

export interface QueueEntry {
  uuid: string
  socketId: string
  gridSize: number
  bestOf: number
  coinsBet: number
}
