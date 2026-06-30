import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import express, { Request, Response, NextFunction } from 'express'
import { PlayerController } from './player.controller'
import { container } from '../../shared/container'

const mockPlayerService = {
  getOrCreate: vi.fn(),
  getByUuid: vi.fn(),
  updateUsername: vi.fn(),
} as any

const mockCoinsService = {
  getDailyStatus: vi.fn(),
  getBalance: vi.fn(),
} as any

const controller = new PlayerController(mockPlayerService, mockCoinsService)

const app = express()
app.use(express.json())
app.use('/players', controller.router)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const error = container.exceptionService.handle(err)
  res.status(error.statusCode).json({ code: error.code, message: error.message })
})

const mockPlayer = {
  id: 1,
  uuid: 'uuid-abc',
  username: 'Alice',
  games_played: 0,
  won_games: 0,
  lost_games: 0,
  is_bot: 0,
}

describe('POST /players', () => {
  it('returns 200 with player on success', async () => {
    mockPlayerService.getOrCreate.mockResolvedValue(mockPlayer)
    const res = await request(app).post('/players').send({ uuid: 'uuid-abc', username: 'Alice' })
    expect(res.status).toBe(200)
    expect(res.body.uuid).toBe('uuid-abc')
  })

  it('returns 400 when uuid or username is missing', async () => {
    const res = await request(app).post('/players').send({ username: 'Alice' })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('VALIDATION_ERROR')
  })
})

describe('GET /players/:uuid', () => {
  it('returns 200 with player, daily status and balance when found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(mockPlayer)
    mockCoinsService.getDailyStatus.mockResolvedValue({ canClaimDaily: true, dailyAmount: 100 })
    mockCoinsService.getBalance.mockResolvedValue(200)
    const res = await request(app).get('/players/uuid-abc')
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('Alice')
    expect(res.body.canClaimDaily).toBe(true)
    expect(res.body.balance).toBe(200)
  })

  it('returns 404 when player not found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(null)
    mockCoinsService.getDailyStatus.mockResolvedValue({ canClaimDaily: true, dailyAmount: 100 })
    mockCoinsService.getBalance.mockResolvedValue(0)
    const res = await request(app).get('/players/unknown')
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('PLAYER_NOT_FOUND')
  })
})
