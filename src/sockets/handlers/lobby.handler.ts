import { Server, Socket } from 'socket.io'
import type { QueueEntry } from '../../shared/types'
import type { LobbyService } from '../../modules/lobby/lobby.service'
import type { PlayerService } from '../../modules/player/player.service'
import type { MatchService } from '../../modules/match/match.service'
import type { ExceptionService } from '../../shared/exception.service'

const VALID_GRID_SIZES = [3, 4, 5]
const VALID_BEST_OF = [1, 3, 5]

export class LobbyHandler {
  constructor(
    private readonly io: Server,
    private readonly socket: Socket,
    private readonly lobbyService: LobbyService,
    private readonly playerService: PlayerService,
    private readonly matchService: MatchService,
    private readonly exceptionService: ExceptionService,
  ) {}

  register(): void {
    this.socket.on('join_queue', async (payload: { gridSize: number; bestOf: number; coinsBet: number }) => {
      const uuid = this.socket.handshake.auth.uuid as string

      if (
        !VALID_GRID_SIZES.includes(payload?.gridSize) ||
        !VALID_BEST_OF.includes(payload?.bestOf) ||
        (payload?.coinsBet ?? -1) < 0
      ) {
        this.socket.emit('error', { code: 'INVALID_QUEUE_PARAMS', message: 'Invalid queue parameters' })
        return
      }

      const entry: QueueEntry = {
        uuid,
        socketId: this.socket.id,
        gridSize: payload.gridSize,
        bestOf: payload.bestOf,
        coinsBet: payload.coinsBet,
      }

      try {
        const result = await this.lobbyService.join(entry)

        if (result.status === 'already_queued') {
          this.socket.emit('error', { code: 'ALREADY_IN_QUEUE', message: 'Already in queue' })
          return
        }

        if (result.status === 'queued') {
          this.io.emit('lobby_count', { count: result.count })
          return
        }

        const [player1, player2] = await Promise.all([
          this.playerService.getByUuid(uuid),
          this.playerService.getByUuid(result.opponent.uuid),
        ])

        if (!player1 || !player2) return

        const { matchId } = await this.matchService.createMatch({
          player1Id: player1.id,
          player2Id: player2.id,
          gridSize: entry.gridSize,
          bestOf: entry.bestOf,
          coinsBet: entry.coinsBet,
          mode: 'pvp_public',
        })

        this.io.to(this.socket.id).emit('match_found', {
          matchId,
          myRole: 'p1',
          opponentUuid: result.opponent.uuid,
          opponentUsername: player2.username,
          coinsBet: entry.coinsBet,
        })
        this.io.to(result.opponent.socketId).emit('match_found', {
          matchId,
          myRole: 'p2',
          opponentUuid: uuid,
          opponentUsername: player1.username,
          coinsBet: entry.coinsBet,
        })
      } catch (err) {
        const error = this.exceptionService.handle(err)
        this.socket.emit('error', { code: error.code, message: error.message })
      }
    })

    this.socket.on('leave_queue', async () => {
      const uuid = this.socket.handshake.auth.uuid as string
      try {
        const status = await this.lobbyService.leave(uuid)
        this.io.emit('lobby_count', status)
      } catch (err) {
        const error = this.exceptionService.handle(err)
        this.socket.emit('error', { code: error.code, message: error.message })
      }
    })

    this.socket.on('disconnect', async () => {
      const uuid = this.socket.handshake.auth.uuid as string
      try {
        await this.lobbyService.leave(uuid)
      } catch (err) {
        this.exceptionService.handle(err)
      }
    })
  }
}
