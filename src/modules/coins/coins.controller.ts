import { Router, Request, Response, NextFunction } from 'express'
import type { CoinsService } from './coins.service'
import type { AuthMiddleware } from '../../middleware/auth'

export class CoinsController {
  readonly router: Router

  constructor(
    private readonly coinsService: CoinsService,
    private readonly auth: AuthMiddleware,
  ) {
    this.router = Router()
    this.router.post('/daily-claim', this.auth.handle.bind(this.auth), this.claimDaily.bind(this))
  }

  private async claimDaily(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.coinsService.claimDaily(req.playerUuid!)
      res.json(result)
    } catch (err) {
      next(err)
    }
  }
}
