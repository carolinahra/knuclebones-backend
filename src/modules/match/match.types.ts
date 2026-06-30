import type { MatchMode, MatchStatus } from '../../shared/types'

export interface CreateMatchConfig {
  player1Id: number
  player2Id: number
  gridSize: number
  bestOf: number
  coinsBet: number
  mode: MatchMode
}

export interface MatchWithPlayers {
  id: number
  gridSize: number
  bestOf: number
  coinsBet: number
  mode: MatchMode
  status: MatchStatus
  player1Id: number
  player1Uuid: string
  player2Id: number
  player2Uuid: string
  winnerUuid: string | null
  endedAt: Date | null
}

export interface PlaceDieResult {
  gameState: import('../../shared/types').GameState
  outcome: 'turn_changed' | 'round_ended' | 'match_ended'
  roundWinner?: import('../../shared/types').Turn | 'draw'
  p1Score?: number
  p2Score?: number
  matchWinnerUuid?: string
}
