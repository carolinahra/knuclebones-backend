import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { MatchController } from './match.controller'
import { container } from '../../shared/container'
import { BotsCannotBetException, RoomNotFoundException, CannotJoinOwnRoomException } from '../../shared/exceptions'
import { fn } from '../../test-utils/mock'

const mockMatchService = { createMatch: fn(), getById: fn(), getHistoryByPlayerUuid: fn() } as any
const mockRoomService = { create: fn(), consume: fn() } as any
const mockPlayerService = { getByUuid: fn() } as any
const mockIo = { to: fn().mockReturnValue({ emit: fn() }) } as any

const mockAuth = {
  handle: fn((_req: Request, _res: Response, next: NextFunction) => {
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

const mockMatch = {
  id: 1, gridSize: 3, bestOf: 1, coinsBet: 0, mode: 'pvp_private',
  status: 'in_progress', player1Id: 1, player1Uuid: 'uuid-p1',
  player2Id: 2, player2Uuid: 'uuid-p2',
}

describe('GET /matches/:id', () => {
  it('returns 200 with match data', async () => {
    mockMatchService.getById.mockResolvedValue(mockMatch)
    const res = await fetch(`${serverUrl}/matches/1`, {
      headers: { Authorization: 'uuid-p1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.id, 1)
  })

  it('returns 404 when match not found', async () => {
    mockMatchService.getById.mockResolvedValue(null)
    const res = await fetch(`${serverUrl}/matches/999`, {
      headers: { Authorization: 'uuid-p1' },
    })
    assert.strictEqual(res.status, 404)
  })
})

describe('GET /matches/player/:uuid', () => {
  it('returns array of matches', async () => {
    mockMatchService.getHistoryByPlayerUuid.mockResolvedValue([mockMatch])
    const res = await fetch(`${serverUrl}/matches/player/uuid-p1`, {
      headers: { Authorization: 'uuid-p1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.ok(Array.isArray(body))
  })
})

describe('POST /matches', () => {
  it('returns 400 when opponentUuid or mode is missing', async () => {
    const res = await fetch(`${serverUrl}/matches`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 400)
    assert.strictEqual(body.code, 'VALIDATION_ERROR')
  })

  it('returns 400 when mode is not a recognized value', async () => {
    const res = await fetch(`${serverUrl}/matches`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ opponentUuid: 'uuid-p2', mode: 'not_a_mode' }),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 400)
    assert.strictEqual(body.code, 'VALIDATION_ERROR')
  })

  it('returns 404 when a player is not found', async () => {
    mockPlayerService.getByUuid.mockResolvedValue(null)
    const res = await fetch(`${serverUrl}/matches`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ opponentUuid: 'uuid-p2', mode: 'pvp_private' }),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 404)
    assert.strictEqual(body.code, 'PLAYER_NOT_FOUND')
  })

  it('returns 200 with myRole p1 on success', async () => {
    mockPlayerService.getByUuid.mockResolvedValue({ id: 1, uuid: 'uuid-p1', username: 'Alice' })
    mockMatchService.createMatch.mockResolvedValue({ matchId: 1, gameState: {} })
    const res = await fetch(`${serverUrl}/matches`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ opponentUuid: 'uuid-p2', mode: 'pvp_private' }),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.myRole, 'p1')
  })

  it('returns 400 when bots are bet against', async () => {
    mockPlayerService.getByUuid.mockResolvedValue({ id: 1, uuid: 'uuid-p1', username: 'Alice' })
    mockMatchService.createMatch.mockRejectedValue(new BotsCannotBetException())
    const res = await fetch(`${serverUrl}/matches`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ opponentUuid: 'uuid-p2', mode: 'bot_easy', coinsBet: 50 }),
    })
    assert.strictEqual(res.status, 400)
  })
})

describe('POST /matches/room', () => {
  it('returns 200 with the created room', async () => {
    mockRoomService.create.mockResolvedValue({ roomCode: 'abc', joinUrl: 'http://x/join/abc', qrCode: 'data:...' })
    const res = await fetch(`${serverUrl}/matches/room`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.roomCode, 'abc')
  })
})

describe('POST /matches/room/:code/join', () => {
  it('returns 404 when room does not exist', async () => {
    mockRoomService.consume.mockRejectedValue(new RoomNotFoundException())
    const res = await fetch(`${serverUrl}/matches/room/missing/join`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 404)
    assert.strictEqual(body.code, 'ROOM_NOT_FOUND')
  })

  it('returns 400 when joining own room', async () => {
    mockRoomService.consume.mockRejectedValue(new CannotJoinOwnRoomException())
    const res = await fetch(`${serverUrl}/matches/room/own-room/join`, {
      method: 'POST',
      headers: { Authorization: 'uuid-p1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 400)
    assert.strictEqual(body.code, 'CANNOT_JOIN_OWN_ROOM')
  })
})
