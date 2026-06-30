import { Router, Request, Response, NextFunction } from 'express'
import type { Server } from 'socket.io'
import type { MatchService } from './match.service'
import type { RoomService } from './room.service'
import type { PlayerService } from '../player/player.service'
import type { AuthMiddleware } from '../../middleware/auth'
import type { MatchMode } from '../../shared/types'
import { MatchNotFoundException, PlayerNotFoundException } from '../../shared/exceptions'
import { assertString, assertEnum, optionalInt } from '../../shared/validation'

const MATCH_MODES: readonly MatchMode[] = ['pvp_private', 'pvp_public', 'bot_easy', 'bot_medium', 'bot_hard']

export class MatchController {
  readonly router: Router

  constructor(
    private readonly matchService: MatchService,
    private readonly roomService: RoomService,
    private readonly playerService: PlayerService,
    private readonly auth: AuthMiddleware,
    private readonly getIo: () => Server,
  ) {
    this.router = Router()
    const a = this.auth.handle.bind(this.auth)
    this.router.get('/player/:uuid', a, this.getHistory.bind(this))
    this.router.get('/:id', a, this.getById.bind(this))
    this.router.post('/room', a, this.createRoom.bind(this))
    this.router.post('/room/:code/join', a, this.joinRoom.bind(this))
    this.router.post('/', a, this.createMatch.bind(this))
  }

  private async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const history = await this.matchService.getHistoryByPlayerUuid(req.params['uuid'] as string)
      res.json(history)
    } catch (err) {
      next(err)
    }
  }

  private async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const match = await this.matchService.getById(Number(req.params['id']))
      if (!match) throw new MatchNotFoundException()
      res.json(match)
    } catch (err) {
      next(err)
    }
  }

  private async createMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const opponentUuid = assertString(req.body.opponentUuid, 'opponentUuid')
      const mode = assertEnum(req.body.mode, 'mode', MATCH_MODES)
      const gridSize = optionalInt(req.body.gridSize, 'gridSize', 3, { min: 3, max: 9 })
      const bestOf = optionalInt(req.body.bestOf, 'bestOf', 1, { min: 1 })
      const coinsBet = optionalInt(req.body.coinsBet, 'coinsBet', 0, { min: 0 })

      const [player1, player2] = await Promise.all([
        this.playerService.getByUuid(req.playerUuid!),
        this.playerService.getByUuid(opponentUuid),
      ])
      if (!player1 || !player2) throw new PlayerNotFoundException()
      const result = await this.matchService.createMatch({
        player1Id: player1.id,
        player2Id: player2.id,
        gridSize,
        bestOf,
        coinsBet,
        mode,
      })
      this.getIo().to(`user:${opponentUuid}`).emit('match_found', {
        matchId: result.matchId,
        myRole: 'p2',
        opponentUuid: req.playerUuid,
        opponentUsername: player1.username,
        coinsBet,
      })
      res.json({ ...result, myRole: 'p1' })
    } catch (err) {
      next(err)
    }
  }

  private async createRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const gridSize = optionalInt(req.body.gridSize, 'gridSize', 3, { min: 3, max: 9 })
      const bestOf = optionalInt(req.body.bestOf, 'bestOf', 1, { min: 1 })
      const coinsBet = optionalInt(req.body.coinsBet, 'coinsBet', 0, { min: 0 })
      const room = await this.roomService.create({ creatorUuid: req.playerUuid!, gridSize, bestOf, coinsBet })
      res.json(room)
    } catch (err) {
      next(err)
    }
  }

  private async joinRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    const joinerUuid = req.playerUuid!
    try {
      const room = await this.roomService.consume(req.params['code'] as string, joinerUuid)
      const [creator, joiner] = await Promise.all([
        this.playerService.getByUuid(room.creatorUuid),
        this.playerService.getByUuid(joinerUuid),
      ])
      if (!creator || !joiner) throw new PlayerNotFoundException()
      const result = await this.matchService.createMatch({
        player1Id: creator.id,
        player2Id: joiner.id,
        gridSize: room.gridSize,
        bestOf: room.bestOf,
        coinsBet: room.coinsBet,
        mode: 'pvp_private',
      })
      this.getIo().to(`user:${room.creatorUuid}`).emit('match_found', {
        matchId: result.matchId,
        myRole: 'p1',
        opponentUuid: joinerUuid,
        opponentUsername: joiner.username,
        coinsBet: room.coinsBet,
      })
      res.json({
        matchId: result.matchId,
        myRole: 'p2',
        opponentUuid: room.creatorUuid,
        opponentUsername: creator.username,
        coinsBet: room.coinsBet,
      })
    } catch (err) {
      next(err)
    }
  }
}
