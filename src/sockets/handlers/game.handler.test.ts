import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { io as Client, Socket as ClientSocket } from 'socket.io-client'
import type { AddressInfo } from 'net'
import { GameHandler } from './game.handler'
import { MatchHandler } from './match.handler'
import { container } from '../../shared/container'
import { NotYourTurnException } from '../../shared/exceptions/not-your-turn.exception'
import { NotBotModeException } from '../../shared/exceptions/not-bot-mode.exception'

const mockMatchService = vi.hoisted(() => ({
  placeDie: vi.fn(),
  botPlay: vi.fn(),
  getGameState: vi.fn().mockResolvedValue({}),
  getById: vi.fn(),
  forfeitMatch: vi.fn(),
  setDisconnectDeadline: vi.fn().mockResolvedValue(undefined),
  clearDisconnectDeadline: vi.fn().mockResolvedValue(false),
  resolveExpiredForfeit: vi.fn().mockResolvedValue(null),
}))
const mockPlayerService = vi.hoisted(() => ({
  validateExists: vi.fn().mockResolvedValue(true),
}))

function createTestServer(): Promise<{ io: Server; port: number; close: () => Promise<void> }> {
  return new Promise(resolve => {
    const httpServer = createServer()
    const io = new Server(httpServer)

    io.use(async (socket, next) => {
      try {
        await mockPlayerService.validateExists(socket.handshake.auth?.uuid)
        next()
      } catch (e) {
        next(e as Error)
      }
    })

    io.on('connection', socket => {
      new GameHandler(io, socket, container.exceptionService, mockMatchService as any).register()
      new MatchHandler(io, socket, container.exceptionService, mockMatchService as any).register()
    })

    httpServer.listen(0, () => {
      const port = (httpServer.address() as AddressInfo).port
      resolve({
        io,
        port,
        close: () => new Promise(r => httpServer.close(() => r())),
      })
    })
  })
}

describe('GameHandler — place_die', () => {
  let port: number
  let close: () => Promise<void>
  let client: ClientSocket

  beforeAll(async () => {
    ;({ port, close } = await createTestServer())
  })

  afterAll(() => close())
  afterEach(() => { if (client?.connected) client.disconnect() })

  it('emits game_state to room after valid placement', () => {
    const fakeResult = {
      gameState: {
        currentTurn: 'p2' as const,
        diceValue: 3,
        turnExpiresAt: null,
        state: { p1: [[4,0,0],[0,0,0],[0,0,0]], p2: [[0,0,0],[0,0,0],[0,0,0]] },
      },
      outcome: 'turn_changed' as const,
    }
    mockMatchService.placeDie.mockResolvedValue(fakeResult)
    mockMatchService.botPlay.mockRejectedValue(new NotBotModeException())

    return new Promise<void>(resolve => {
      client = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-p1' } })

      client.once('game_state', () => {
        client.on('game_state', state => {
          expect(state.currentTurn).toBe('p2')
          resolve()
        })
        client.emit('place_die', { matchId: 1, column: 0 })
      })

      client.on('connect', () => {
        client.emit('join_game', { matchId: 1 })
      })
    })
  })

  it('emits error back to client on game error', () => {
    mockMatchService.placeDie.mockRejectedValue(new NotYourTurnException())

    return new Promise<void>(resolve => {
      client = Client(`http://localhost:${port}`, { auth: { uuid: 'uuid-p2' } })

      client.once('game_state', () => {
        client.on('error', err => {
          expect(err.code).toBe('NOT_YOUR_TURN')
          resolve()
        })
        client.emit('place_die', { matchId: 1, column: 0 })
      })

      client.on('connect', () => {
        client.emit('join_game', { matchId: 1 })
      })
    })
  })
})
