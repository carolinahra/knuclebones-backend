import { describe, it, expect, vi } from 'vitest'
import { LobbyService } from './lobby.service'
import type Redis from 'ioredis'
import type { QueueEntry } from '../../shared/types'

function makeMockRedis() {
  return {
    incr: vi.fn(),
    decr: vi.fn(),
    get: vi.fn(),
    lpop: vi.fn(),
    lpush: vi.fn(),
    rpush: vi.fn(),
    hset: vi.fn(),
    hgetall: vi.fn(),
    expire: vi.fn(),
    del: vi.fn(),
    lrem: vi.fn(),
  } as unknown as Redis
}

const makeEntry = (overrides: Partial<QueueEntry> = {}): QueueEntry => ({
  uuid: 'uuid-A',
  socketId: 'socket-A',
  gridSize: 3,
  bestOf: 1,
  coinsBet: 50,
  ...overrides,
})

describe('LobbyService.join — no waiter', () => {
  it('enqueues player and returns queued status', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall).mockResolvedValue({})
    vi.mocked(redis.lpop).mockResolvedValue(null)
    vi.mocked(redis.incr).mockResolvedValue(1)
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    expect(result).toEqual({ status: 'queued', count: 1 })
    expect(redis.rpush).toHaveBeenCalledWith('queue:pvp:3:1', 'uuid-A')
    expect(redis.hset).toHaveBeenCalledWith(
      'queue:meta:uuid-A',
      'socketId', 'socket-A',
      'coinsBet', '50',
      'gridSize', '3',
      'bestOf', '1',
    )
    expect(redis.expire).toHaveBeenCalledWith('queue:meta:uuid-A', 3600)
    expect(redis.incr).toHaveBeenCalledWith('lobby:count')
  })
})

describe('LobbyService.join — waiter present', () => {
  it('pops opponent, deletes meta, returns matched status', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ socketId: 'socket-B', coinsBet: '20', gridSize: '3', bestOf: '1' })
    vi.mocked(redis.lpop).mockResolvedValue('uuid-B' as any)
    vi.mocked(redis.decr).mockResolvedValue(0)
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    expect(result).toEqual({
      status: 'matched',
      opponent: { uuid: 'uuid-B', socketId: 'socket-B', coinsBet: 20, gridSize: 3, bestOf: 1 },
    })
    expect(redis.del).toHaveBeenCalledWith('queue:meta:uuid-B')
    expect(redis.decr).toHaveBeenCalledWith('lobby:count')
    expect(redis.rpush).not.toHaveBeenCalled()
  })
})

describe('LobbyService.join — already queued', () => {
  it('returns already_queued without touching the list', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall).mockResolvedValue({
      socketId: 'socket-A', coinsBet: '50', gridSize: '3', bestOf: '1',
    })
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    expect(result).toEqual({ status: 'already_queued' })
    expect(redis.lpop).not.toHaveBeenCalled()
    expect(redis.rpush).not.toHaveBeenCalled()
  })
})

describe('LobbyService.join — stale self-entry in queue', () => {
  it('pushes own UUID back, refreshes meta, returns queued without self-matching', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall).mockResolvedValue({})
    vi.mocked(redis.lpop).mockResolvedValue('uuid-A' as any)
    vi.mocked(redis.get).mockResolvedValue('1')
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    expect(result).toEqual({ status: 'queued', count: 1 })
    expect(redis.lpush).toHaveBeenCalledWith('queue:pvp:3:1', 'uuid-A')
    expect(redis.hset).toHaveBeenCalled()
    expect(redis.rpush).not.toHaveBeenCalled()
    expect(redis.del).not.toHaveBeenCalled()
  })
})

describe('LobbyService.leave — player in queue', () => {
  it('removes from list, deletes meta, decrements count', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall).mockResolvedValue({
      socketId: 'socket-A', coinsBet: '50', gridSize: '3', bestOf: '1',
    })
    vi.mocked(redis.decr).mockResolvedValue(0)
    const service = new LobbyService(redis)

    const result = await service.leave('uuid-A')

    expect(redis.lrem).toHaveBeenCalledWith('queue:pvp:3:1', 1, 'uuid-A')
    expect(redis.del).toHaveBeenCalledWith('queue:meta:uuid-A')
    expect(result).toEqual({ count: 0 })
  })
})

describe('LobbyService.leave — player not in queue', () => {
  it('is a no-op and returns count 0', async () => {
    const redis = makeMockRedis()
    vi.mocked(redis.hgetall).mockResolvedValue({})
    const service = new LobbyService(redis)

    const result = await service.leave('uuid-A')

    expect(redis.lrem).not.toHaveBeenCalled()
    expect(redis.del).not.toHaveBeenCalled()
    expect(result).toEqual({ count: 0 })
  })
})
