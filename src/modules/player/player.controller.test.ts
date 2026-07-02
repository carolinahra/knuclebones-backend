import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express, { Request, Response, NextFunction } from 'express'
import { PlayerController } from './player.controller'
import { container } from '../../shared/container'
import { fn } from '../../test-utils/mock'

const mockPlayerService = {
  getOrCreate: fn(),
  getByUuid: fn(),
  updateUsername: fn(),
} as any

const mockCoinsService = {
  getDailyStatus: fn(),
  getBalance: fn(),
} as any

const controller = new PlayerController(mockPlayerService, mockCoinsService)

const app = express()
app.use(express.json())
app.use('/players', controller.router)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const error = container.exceptionService.handle(err)
  res.status(error.statusCode).json({ code: error.code, message: error.message })
})

let serverUrl: string
let server: http.Server

before(async () => {
  await new Promise<void>(resolve => {
    server = http.createServer(app)
    server.listen(0, resolve)
  })
  serverUrl = `http://localhost:${(server.address() as AddressInfo).port}`
})

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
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
    const res = await fetch(`${serverUrl}/players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: 'uuid-abc', username: 'Alice' }),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.uuid, 'uuid-abc')
  })

  it('returns 400 when uuid or username is missing', async () => {
    const res = await fetch(`${serverUrl}/players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice' }),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 400)
    assert.strictEqual(body.code, 'VALIDATION_ERROR')
  })
})

describe('GET /players/:uuid', () => {
  it('returns 200 with player, daily status and balance when found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(mockPlayer)
    mockCoinsService.getDailyStatus.mockResolvedValue({ canClaimDaily: true, dailyAmount: 100 })
    mockCoinsService.getBalance.mockResolvedValue(200)
    const res = await fetch(`${serverUrl}/players/uuid-abc`)
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.username, 'Alice')
    assert.strictEqual(body.canClaimDaily, true)
    assert.strictEqual(body.balance, 200)
  })

  it('returns 404 when player not found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(null)
    mockCoinsService.getDailyStatus.mockResolvedValue({ canClaimDaily: true, dailyAmount: 100 })
    mockCoinsService.getBalance.mockResolvedValue(0)
    const res = await fetch(`${serverUrl}/players/unknown`)
    const body = await res.json()
    assert.strictEqual(res.status, 404)
    assert.strictEqual(body.code, 'PLAYER_NOT_FOUND')
  })
})
