import { SessionExpiredException } from '../../shared/exceptions'
import type { PlayerRepository } from './player.repository'
import type { Player } from './player'

export class PlayerService {
  constructor(private readonly playerRepository: PlayerRepository) {}

  async getOrCreate(uuid: string, username: string): Promise<Player> {
    const existing = await this.playerRepository.findByUuid(uuid)
    if (existing) return existing
    return this.playerRepository.create(uuid, username)
  }

  async getByUuid(uuid: string): Promise<Player | null> {
    return this.playerRepository.findByUuid(uuid)
  }

  async updateUsername(uuid: string, username: string): Promise<Player | null> {
    return this.playerRepository.updateUsername(uuid, username)
  }

  async validateExists(uuid: string): Promise<true> {
    const player = await this.playerRepository.findByUuid(uuid)
    if (!player) throw new SessionExpiredException()
    return true
  }

  async updateStats(uuid: string, result: 'win' | 'loss'): Promise<void> {
    return this.playerRepository.updateStats(uuid, result)
  }

  async claimDailyReward(playerId: number, amount: number): Promise<void> {
    return this.playerRepository.claimDailyReward(playerId, amount)
  }

  async transferCoins(fromPlayerId: number, toPlayerId: number, amount: number, matchId: number): Promise<void> {
    return this.playerRepository.transferCoins(fromPlayerId, toPlayerId, amount, matchId)
  }
}
