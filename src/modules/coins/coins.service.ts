import type { PlayerService } from '../player/player.service'

const DAILY_AMOUNT = 100

export class CoinsService {
  constructor(private readonly playerService: PlayerService) {}

  async getBalance(playerUuid: string): Promise<number> {
    const player = await this.playerService.getByUuid(playerUuid)
    return player?.coinsBalance ?? 0
  }

  async getDailyStatus(playerUuid: string): Promise<{ canClaimDaily: boolean; dailyAmount: number }> {
    const player = await this.playerService.getByUuid(playerUuid)
    return { canClaimDaily: this.canClaimToday(player?.lastDailyClaim ?? null), dailyAmount: DAILY_AMOUNT }
  }

  async claimDaily(playerUuid: string): Promise<{ claimed: boolean; amount: number }> {
    const player = await this.playerService.getByUuid(playerUuid)
    if (!player) return { claimed: false, amount: 0 }
    if (!this.canClaimToday(player.lastDailyClaim)) return { claimed: false, amount: 0 }
    await this.playerService.claimDailyReward(player.id, DAILY_AMOUNT)
    return { claimed: true, amount: DAILY_AMOUNT }
  }

  async transfer(loserUuid: string, winnerUuid: string, amount: number, matchId: number): Promise<void> {
    const [loser, winner] = await Promise.all([
      this.playerService.getByUuid(loserUuid),
      this.playerService.getByUuid(winnerUuid),
    ])
    if (!loser || !winner) return
    await this.playerService.transferCoins(loser.id, winner.id, amount, matchId)
  }

  private canClaimToday(lastClaim: Date | null): boolean {
    if (!lastClaim) return true
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    return lastClaim < startOfToday
  }
}
