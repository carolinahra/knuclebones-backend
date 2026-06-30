import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { MatchController } from './match.controller'
import { container } from '../../shared/container'
import { BotsCannotBetException, RoomNotFoundException, CannotJoinOwnRoomException } from '../../shared/exceptions'

const mockMatchService = { createMatch: vi.fn(), getById: vi.fn(), getHistoryByPlayerUuid: vi.fn() } as any
const mockRoomService = { create: vi.fn(), consume: vi.fn() } as any
const mockPlayerService = { getByUuid: vi.fn() } as any
const mockIo = { to: vi.fn().mockReturnValue({ emit: vi.fn() }) } as any

const mockAuth = {
  handle: vi.fn((_req: Request, _res: Response, next: NextFunction) => {
    _req.playerUuid = 'uuid-p1'
    next()
  }),
}

const controller = new MatchController(
  mockMatchService,
  mockRoomService,
  mockPlayerService,
  mockAuth as any,
  () => mockIo,
)

const app = express()
app.use(express.json())
app.use('/matches', controller.router)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const error = container.exceptionService.handle(err)
  res.status(error.statusCode).json({ code: error.code, message: error.message })
})

const mockMatch = {
  id: 1, gridSize: 3, bestOf: 1, coinsBet: 0, mode: 'pvp_private',
  status: 'in_progress', player1Id: 1, player1Uuid: 'uuid-p1',
  player2Id: 2, player2Uuid: 'uuid-p2',
}

describe('GET /matches/:id', () => {
  it('returns 200 with match data', async () => {
    mockMatchService.getById.mockResolvedValue(mockMatch)
    const res = await request(app).get('/matches/1').set('Authorization', 'uuid-p1')
    expect(res.status).toBe(200)
    expect(res.body.id).toBe(1)
  })

  it('returns 404 when match not found', async () => {
    mockMatchService.getById.mockResolvedValue(null)
    const res = await request(app).get('/matches/999').set('Authorization', 'uuid-p1')
    expect(res.status).toBe(404)
  })
})

describe('GET /matches/player/:uuid', () => {
  it('returns array of matches', async () => {
    mockMatchService.getHistoryByPlayerUuid.mockResolvedValue([mockMatch])
    const res = await request(app).get('/matches/player/uuid-p1').set('Authorization', 'uuid-p1')
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body)).toBe(true)
  })
})

describe('POST /matches', () => {
  it('returns 400 when opponentUuid or mode is missing', async () => {
    const res = await request(app).post('/matches').set('Authorization', 'uuid-p1').send({})
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('VALIDATION_ERROR')
  })

  it('returns 400 when mode is not a recognized value', async () => {
    const res = await request(app)
      .post('/matches')
      .set('Authorization', 'uuid-p1')
      .send({ opponentUuid: 'uuid-p2', mode: 'not_a_mode' })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('VALIDATION_ERROR')
  })

  it('returns 404 when a player is not found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(null)
    const res = await request(app)
      .post('/matches')
      .set('Authorization', 'uuid-p1')
      .send({ opponentUuid: 'uuid-p2', mode: 'pvp_private' })
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('PLAYER_NOT_FOUND')
  })

  it('returns 200 with myRole p1 on success', async () => {
    mockPlayerService.getByUuid.mockResolvedValue({ id: 1, uuid: 'uuid-p1', username: 'Alice' })
    mockMatchService.createMatch.mockResolvedValue({ matchId: 1, gameState: {} })
    const res = await request(app)
      .post('/matches')
      .set('Authorization', 'uuid-p1')
      .send({ opponentUuid: 'uuid-p2', mode: 'pvp_private' })
    expect(res.status).toBe(200)
    expect(res.body.myRole).toBe('p1')
  })

  it('returns 400 when bots are bet against', async () => {
    mockPlayerService.getByUuid.mockResolvedValue({ id: 1, uuid: 'uuid-p1', username: 'Alice' })
    mockMatchService.createMatch.mockRejectedValue(new BotsCannotBetException())
    const res = await request(app)
      .post('/matches')
      .set('Authorization', 'uuid-p1')
      .send({ opponentUuid: 'uuid-p2', mode: 'bot_easy', coinsBet: 50 })
    expect(res.status).toBe(400)
  })
})

describe('POST /matches/room', () => {
  it('returns 200 with the created room', async () => {
    mockRoomService.create.mockResolvedValue({ roomCode: 'abc', joinUrl: 'http://x/join/abc', qrCode: 'data:...' })
    const res = await request(app).post('/matches/room').set('Authorization', 'uuid-p1').send({})
    expect(res.status).toBe(200)
    expect(res.body.roomCode).toBe('abc')
  })
})

describe('POST /matches/room/:code/join', () => {
  it('returns 404 when room does not exist', async () => {
    mockRoomService.consume.mockRejectedValue(new RoomNotFoundException())
    const res = await request(app).post('/matches/room/missing/join').set('Authorization', 'uuid-p1')
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('ROOM_NOT_FOUND')
  })

  it('returns 400 when joining own room', async () => {
    mockRoomService.consume.mockRejectedValue(new CannotJoinOwnRoomException())
    const res = await request(app).post('/matches/room/own-room/join').set('Authorization', 'uuid-p1')
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CANNOT_JOIN_OWN_ROOM')
  })
})
