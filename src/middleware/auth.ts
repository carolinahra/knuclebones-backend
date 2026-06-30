import { Request, Response, NextFunction } from 'express'
import type { PlayerService } from '../modules/player/player.service'

declare global {
  namespace Express {
    interface Request {
      playerUuid?: string
    }
  }
}

export class AuthMiddleware {
  constructor(private readonly playerService: PlayerService) {}

  async handle(req: Request, res: Response, next: NextFunction): Promise<void> {
    const uuid = req.headers.authorization
    if (!uuid) {
      res.status(401).json({ code: 'MISSING_UUID' })
      return
    }
    try {
      await this.playerService.validateExists(uuid)
      req.playerUuid = uuid
      next()
    } catch {
      res.status(401).json({ code: 'UNKNOWN_PLAYER' })
    }
  }
}
