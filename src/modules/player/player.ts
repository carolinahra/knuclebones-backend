import type { PlayerTuple } from '../../shared/database-models/player.database-model'

export interface PlayerProps {
  id: number
  uuid: string
  username: string
  gamesPlayed: number
  wonGames: number
  lostGames: number
  isBot: boolean
  coinsBalance: number
  lastDailyClaim: Date | null
}

export class Player {
  readonly id: number
  readonly uuid: string
  readonly username: string
  readonly gamesPlayed: number
  readonly wonGames: number
  readonly lostGames: number
  readonly isBot: boolean
  readonly coinsBalance: number
  readonly lastDailyClaim: Date | null

  constructor(props: PlayerProps) {
    this.id = props.id
    this.uuid = props.uuid
    this.username = props.username
    this.gamesPlayed = props.gamesPlayed
    this.wonGames = props.wonGames
    this.lostGames = props.lostGames
    this.isBot = props.isBot
    this.coinsBalance = props.coinsBalance
    this.lastDailyClaim = props.lastDailyClaim
  }

  static fromTuple(row: PlayerTuple): Player {
    return new Player({
      id: row.id,
      uuid: row.uuid,
      username: row.username,
      gamesPlayed: row.games_played,
      wonGames: row.won_games,
      lostGames: row.lost_games,
      isBot: row.is_bot === 1,
      coinsBalance: row.coins_balance,
      lastDailyClaim: row.last_daily_claim,
    })
  }
}
