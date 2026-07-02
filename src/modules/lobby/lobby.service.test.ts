import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fn, mocked, assertCalledWith, assertNotCalled } from '../../test-utils/mock'
import { LobbyService } from './lobby.service'
import type Redis from 'ioredis'
import type { QueueEntry } from '../../shared/types'

function makeMockRedis() {
  return {
    incr: fn(),
    decr: fn(),
    get: fn(),
    lpop: fn(),
    lpush: fn(),
    rpush: fn(),
    hset: fn(),
    hgetall: fn(),
    expire: fn(),
    del: fn(),
    lrem: fn(),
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
    mocked(redis.hgetall).mockResolvedValue({})
    mocked(redis.lpop).mockResolvedValue(null as any)
    mocked(redis.incr).mockResolvedValue(1 as any)
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    assert.deepStrictEqual(result, { status: 'queued', count: 1 })
    assertCalledWith(mocked(redis.rpush), 'queue:pvp:3:1', 'uuid-A')
    assertCalledWith(mocked(redis.hset),
      'queue:meta:uuid-A',
      'socketId', 'socket-A',
      'coinsBet', '50',
      'gridSize', '3',
      'bestOf', '1',
    )
    assertCalledWith(mocked(redis.expire), 'queue:meta:uuid-A', 3600)
    assertCalledWith(mocked(redis.incr), 'lobby:count')
  })
})

describe('LobbyService.join — waiter present', () => {
  it('pops opponent, deletes meta, returns matched status', async () => {
    const redis = makeMockRedis()
    mocked(redis.hgetall)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ socketId: 'socket-B', coinsBet: '20', gridSize: '3', bestOf: '1' })
    mocked(redis.lpop).mockResolvedValue('uuid-B' as any)
    mocked(redis.decr).mockResolvedValue(0 as any)
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    assert.deepStrictEqual(result, {
      status: 'matched',
      opponent: { uuid: 'uuid-B', socketId: 'socket-B', coinsBet: 20, gridSize: 3, bestOf: 1 },
    })
    assertCalledWith(mocked(redis.del), 'queue:meta:uuid-B')
    assertCalledWith(mocked(redis.decr), 'lobby:count')
    assertNotCalled(mocked(redis.rpush))
  })
})

describe('LobbyService.join — already queued', () => {
  it('returns already_queued without touching the list', async () => {
    const redis = makeMockRedis()
    mocked(redis.hgetall).mockResolvedValue({
      socketId: 'socket-A', coinsBet: '50', gridSize: '3', bestOf: '1',
    })
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    assert.deepStrictEqual(result, { status: 'already_queued' })
    assertNotCalled(mocked(redis.lpop))
    assertNotCalled(mocked(redis.rpush))
  })
})

describe('LobbyService.join — stale self-entry in queue', () => {
  it('pushes own UUID back, refreshes meta, returns queued without self-matching', async () => {
    const redis = makeMockRedis()
    mocked(redis.hgetall).mockResolvedValue({})
    mocked(redis.lpop).mockResolvedValue('uuid-A' as any)
    mocked(redis.get).mockResolvedValue('1' as any)
    const service = new LobbyService(redis)

    const result = await service.join(makeEntry())

    assert.deepStrictEqual(result, { status: 'queued', count: 1 })
    assertCalledWith(mocked(redis.lpush), 'queue:pvp:3:1', 'uuid-A')
    assert.ok(mocked(redis.hset).mock.callCount() > 0)
    assertNotCalled(mocked(redis.rpush))
    assertNotCalled(mocked(redis.del))
  })
})

describe('LobbyService.leave — player in queue', () => {
  it('removes from list, deletes meta, decrements count', async () => {
    const redis = makeMockRedis()
    mocked(redis.hgetall).mockResolvedValue({
      socketId: 'socket-A', coinsBet: '50', gridSize: '3', bestOf: '1',
    })
    mocked(redis.decr).mockResolvedValue(0 as any)
    const service = new LobbyService(redis)

    const result = await service.leave('uuid-A')

    assertCalledWith(mocked(redis.lrem), 'queue:pvp:3:1', 1, 'uuid-A')
    assertCalledWith(mocked(redis.del), 'queue:meta:uuid-A')
    assert.deepStrictEqual(result, { count: 0 })
  })
})

describe('LobbyService.leave — player not in queue', () => {
  it('is a no-op and returns count 0', async () => {
    const redis = makeMockRedis()
    mocked(redis.hgetall).mockResolvedValue({})
    const service = new LobbyService(redis)

    const result = await service.leave('uuid-A')

    assertNotCalled(mocked(redis.lrem))
    assertNotCalled(mocked(redis.del))
    assert.deepStrictEqual(result, { count: 0 })
  })
})
