import express, { Request, Response, NextFunction } from 'express'
import type { Container } from './shared/container'

export function createApp(c: Container): express.Express {
  const app = express()
  app.use(express.json())

  app.use('/players', c.playerController.router)
  app.use('/matches', c.matchController.router)
  app.use('/coins', c.coinsController.router)

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const error = c.exceptionService.handle(err)
    res.status(error.statusCode).json({ code: error.code, message: error.message })
  })

  return app
}
