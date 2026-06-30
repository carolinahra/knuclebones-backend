import express, { Request, Response, NextFunction } from 'express'
import { container } from './shared/container'

const playerController = container.playerController
const matchController = container.matchController
const coinsController = container.coinsController
const exceptionService = container.exceptionService

const app = express()
app.use(express.json())

app.use('/players', playerController.router)
app.use('/matches', matchController.router)
app.use('/coins', coinsController.router)

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const error = exceptionService.handle(err)
  res.status(error.statusCode).json({ code: error.code, message: error.message })
})

export default app
