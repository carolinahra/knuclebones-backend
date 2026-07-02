import { Server, Socket } from 'socket.io'
import type { ExceptionService } from '../../shared/exception.service'
import type { MatchService } from '../../modules/match/match.service'

/**
 * Tracks, per matchId, which sockets are currently joined for each player and
 * any pending forfeit timer. Module-level singleton in production (one process
 * = one set of live matches); tests construct their own instance to avoid
 * cross-test bleed.
 */
export class ForfeitTracker {
  private readonly pendingTimers = new Map<number, { timer: NodeJS.Timeout; uuid: string }>()
  private readonly allTimers = new Set<NodeJS.Timeout>()
  private readonly activeSockets = new Map<string, Set<string>>()
  private cancelled = false

  registerSocket(matchId: number, uuid: string, socketId: string): void {
    const key = `${matchId}:${uuid}`
    if (!this.activeSockets.has(key)) this.activeSockets.set(key, new Set())
    this.activeSockets.get(key)!.add(socketId)
  }

  /** Returns true if this was the last active socket for that uuid in that match. */
  unregisterSocket(matchId: number, uuid: string, socketId: string): boolean {
    const key = `${matchId}:${uuid}`
    const sockets = this.activeSockets.get(key)
    sockets?.delete(socketId)
    if (sockets && sockets.size > 0) return false
    this.activeSockets.delete(key)
    return true
  }

  schedule(matchId: number, uuid: string, onExpire: () => void, graceMs: number): void {
    if (this.cancelled) return
    const timer = setTimeout(onExpire, graceMs)
    this.pendingTimers.set(matchId, { timer, uuid })
    this.allTimers.add(timer)
  }

  /** Cancels a pending timer for that uuid. Returns whether one was cancelled. */
  cancel(matchId: number, uuid: string): boolean {
    const pending = this.pendingTimers.get(matchId)
    if (!pending || pending.uuid !== uuid) return false
    clearTimeout(pending.timer)
    this.allTimers.delete(pending.timer)
    this.pendingTimers.delete(matchId)
    return true
  }

  clear(matchId: number): void {
    const pending = this.pendingTimers.get(matchId)
    if (pending) this.allTimers.delete(pending.timer)
    this.pendingTimers.delete(matchId)
  }

  /** Cancels every timer ever scheduled and prevents new ones. Used on graceful shutdown / test teardown. */
  cancelAll(): void {
    this.cancelled = true
    for (const timer of this.allTimers) clearTimeout(timer)
    this.allTimers.clear()
    this.pendingTimers.clear()
  }
}

const defaultForfeitTracker = new ForfeitTracker()

export class MatchHandler {
  private currentMatchId: number | null = null

  constructor(
    private readonly io: Server,
    private readonly socket: Socket,
    private readonly exceptionService: ExceptionService,
    private readonly matchService: MatchService,
    private readonly graceMs: number = 60_000,
    private readonly tracker: ForfeitTracker = defaultForfeitTracker,
  ) {}

  register(): void {
    this.socket.on('join_game', async ({ matchId }: { matchId: number }) => {
      if (!Number.isInteger(matchId) || matchId <= 0) {
        this.socket.emit('error', { code: 'INVALID_JOIN_GAME_PARAMS', message: 'Invalid join_game parameters' })
        return
      }

      this.currentMatchId = matchId
      this.socket.join(`match:${matchId}`)

      const uuid = this.socket.handshake.auth.uuid as string
      this.tracker.registerSocket(matchId, uuid, this.socket.id)

      const reconnectedInMemory = this.tracker.cancel(matchId, uuid)
      const hadPersistedDeadline = await this.matchService.clearDisconnectDeadline(matchId, uuid)

      const resolved = await this.matchService.resolveExpiredForfeit(matchId)
      if (resolved) {
        this.io.to(`match:${matchId}`).emit('match_forfeited', resolved)
        return
      }

      // Disconnect may have fired while we were awaiting the Redis calls above,
      // scheduling a timer we didn't see at the initial cancel. Check one more time.
      const reconnectedConcurrently = !reconnectedInMemory && !hadPersistedDeadline
        ? this.tracker.cancel(matchId, uuid)
        : false

      if (reconnectedInMemory || hadPersistedDeadline || reconnectedConcurrently) {
        this.socket.broadcast.to(`match:${matchId}`).emit('opponent_reconnected')
      }

      try {
        const gameState = await this.matchService.getGameState(matchId)
        this.socket.emit('game_state', gameState)
      } catch (err) {
        const error = this.exceptionService.handle(err)
        if (error.code === 'SESSION_EXPIRED') {
          const match = await this.matchService.getById(matchId)
          if (match && match.status !== 'in_progress') {
            this.socket.emit('match_already_ended', { status: match.status, winnerUuid: match.winnerUuid })
            return
          }
          if (match && match.status === 'in_progress') {
            await this.matchService.expireMatch(matchId)
            this.io.to(`match:${matchId}`).emit('match_already_ended', { status: 'abandoned', winnerUuid: null })
            return
          }
        }
        this.socket.emit('error', { code: error.code, message: error.message })
      }
    })

    this.socket.on('leave_game', async ({ matchId }: { matchId: number }) => {
      if (!Number.isInteger(matchId) || matchId <= 0) {
        this.socket.emit('error', { code: 'INVALID_LEAVE_GAME_PARAMS', message: 'Invalid leave_game parameters' })
        return
      }

      this.currentMatchId = null
      this.socket.leave(`match:${matchId}`)

      const uuid = this.socket.handshake.auth.uuid as string
      this.tracker.unregisterSocket(matchId, uuid, this.socket.id)
      this.tracker.cancel(matchId, uuid)
      await this.matchService.clearDisconnectDeadline(matchId, uuid)

      const result = await this.matchService.forfeitMatch(matchId, uuid)
      if (result) {
        this.io.to(`match:${matchId}`).emit('match_forfeited', result)
      }
    })

    this.socket.on('disconnect', () => {
      const matchId = this.currentMatchId
      if (matchId === null) return

      const uuid = this.socket.handshake.auth.uuid as string
      const isLastSocketForPlayer = this.tracker.unregisterSocket(matchId, uuid, this.socket.id)
      if (!isLastSocketForPlayer) return

      this.io.to(`match:${matchId}`).emit('opponent_disconnected', { gracePeriodMs: this.graceMs })
      void this.matchService.setDisconnectDeadline(matchId, uuid, this.graceMs)

      this.tracker.schedule(matchId, uuid, () => {
        void (async () => {
          this.tracker.clear(matchId)
          const result = await this.matchService.forfeitMatch(matchId, uuid)
          if (result) {
            this.io.to(`match:${matchId}`).emit('match_forfeited', result)
          }
        })()
      }, this.graceMs)
    })
  }
}
