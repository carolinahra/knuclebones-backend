import { Router, Request, Response, NextFunction } from 'express'
import { randomUUID } from 'crypto'
import type { PlayerService } from './player.service'
import type { CoinsService } from '../coins/coins.service'
import { PlayerNotFoundException } from '../../shared/exceptions'
import { assertString } from '../../shared/validation'

export class PlayerController {
  readonly router: Router

  constructor(
    private readonly playerService: PlayerService,
    private readonly coinsService: CoinsService,
  ) {
    this.router = Router()
    this.router.post('/guest', this.createGuest.bind(this))
    this.router.post('/', this.create.bind(this))
    this.router.get('/:uuid', this.getByUuid.bind(this))
    this.router.patch('/:uuid', this.updateUsername.bind(this))
  }

  private async createGuest(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uuid = randomUUID()
      const player = await this.playerService.getOrCreate(uuid, '')
      res.json(player)
    } catch (err) {
      next(err)
    }
  }

  private async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uuid = assertString(req.body.uuid, 'uuid')
      const username = assertString(req.body.username, 'username')
      const player = await this.playerService.getOrCreate(uuid, username)
      res.json(player)
    } catch (err) {
      next(err)
    }
  }

  private async getByUuid(req: Request<{ uuid: string }>, res: Response, next: NextFunction): Promise<void> {
    try {
      const [player, dailyStatus, balance] = await Promise.all([
        this.playerService.getByUuid(req.params['uuid']!),
        this.coinsService.getDailyStatus(req.params['uuid']!),
        this.coinsService.getBalance(req.params['uuid']!),
      ])
      if (!player) throw new PlayerNotFoundException()
      res.json({ ...player, ...dailyStatus, balance })
    } catch (err) {
      next(err)
    }
  }

  private async updateUsername(req: Request<{ uuid: string }>, res: Response, next: NextFunction): Promise<void> {
    try {
      const username = assertString(req.body.username, 'username')
      const player = await this.playerService.updateUsername(req.params['uuid']!, username)
      if (!player) throw new PlayerNotFoundException()
      res.json(player)
    } catch (err) {
      next(err)
    }
  }
}
