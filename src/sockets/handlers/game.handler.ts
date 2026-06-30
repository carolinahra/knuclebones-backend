import { Server, Socket } from 'socket.io'
import type { ExceptionService } from '../../shared/exception.service'
import type { MatchService } from '../../modules/match/match.service'

export class GameHandler {
  constructor(
    private readonly io: Server,
    private readonly socket: Socket,
    private readonly exceptionService: ExceptionService,
    private readonly matchService: MatchService,
  ) {}

  register(): void {
    this.socket.on('place_die', async ({ matchId, column }: { matchId: number; column: number }) => {
      if (!Number.isInteger(matchId) || matchId <= 0 || !Number.isInteger(column) || column < 0) {
        this.socket.emit('error', { code: 'INVALID_PLACE_DIE_PARAMS', message: 'Invalid place_die parameters' })
        return
      }

      const playerUuid = this.socket.handshake.auth.uuid as string

      try {
        const result = await this.matchService.placeDie(matchId, playerUuid, column)

        this.io.to(`match:${matchId}`).emit('game_state', result.gameState)

        if (result.outcome === 'round_ended') {
          this.io.to(`match:${matchId}`).emit('round_end', {
            winner: result.roundWinner,
            p1Score: result.p1Score,
            p2Score: result.p2Score,
          })
        }

        if (result.outcome === 'match_ended') {
          this.io.to(`match:${matchId}`).emit('match_end', {
            winner: result.matchWinnerUuid,
            coinsTransferred: true,
          })
          return
        }

        try {
          const botResult = await this.matchService.botPlay(matchId)
          this.io.to(`match:${matchId}`).emit('game_state', botResult.gameState)

          if (botResult.outcome === 'round_ended') {
            this.io.to(`match:${matchId}`).emit('round_end', {
              winner: botResult.roundWinner,
              p1Score: botResult.p1Score,
              p2Score: botResult.p2Score,
            })
          }

          if (botResult.outcome === 'match_ended') {
            this.io.to(`match:${matchId}`).emit('match_end', {
              winner: botResult.matchWinnerUuid,
              coinsTransferred: true,
            })
          }
        } catch (botErr) {
          const error = this.exceptionService.handle(botErr)
          if (error.statusCode < 500) return
          this.socket.emit('error', { code: error.code, message: error.message })
        }
      } catch (err) {
        const error = this.exceptionService.handle(err)
        this.socket.emit('error', { code: error.code, message: error.message })
      }
    })
  }
}
