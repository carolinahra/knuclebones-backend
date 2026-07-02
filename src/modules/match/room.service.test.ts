import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fn, assertCalledWith } from '../../test-utils/mock'
import { RoomService } from './room.service'

function makeMockRedis() {
  return { get: fn(), set: fn(), del: fn() } as any
}

describe('RoomService.create', () => {
  it('stores the room in redis and returns roomCode, joinUrl and qrCode', async () => {
    const redis = makeMockRedis()
    redis.set.mockResolvedValue('OK')
    const service = new RoomService(redis)

    const result = await service.create({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 0 })

    assert.ok(result.roomCode)
    assert.ok(result.joinUrl.includes(result.roomCode))
    assert.match(result.qrCode, /^data:image/)
    const call = redis.set.mock.calls[0]
    assert.strictEqual(call.arguments[0], `room:${result.roomCode}`)
    assert.ok(typeof call.arguments[1] === 'string')
    assert.strictEqual(call.arguments[2], 'EX')
    assert.strictEqual(call.arguments[3], 1800)
  })
})

describe('RoomService.consume', () => {
  it('throws RoomNotFoundException when room does not exist', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(null)
    const service = new RoomService(redis)

    await assert.rejects(service.consume('missing', 'uuid-2'), (e: any) => {
      assert.strictEqual(e.code, 'ROOM_NOT_FOUND')
      return true
    })
  })

  it('throws CannotJoinOwnRoomException when joiner is the creator', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(JSON.stringify({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 0 }))
    const service = new RoomService(redis)

    await assert.rejects(service.consume('abc', 'uuid-1'), (e: any) => {
      assert.strictEqual(e.code, 'CANNOT_JOIN_OWN_ROOM')
      return true
    })
  })

  it('deletes the room and returns it on successful consume', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(JSON.stringify({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 50 }))
    const service = new RoomService(redis)

    const room = await service.consume('abc', 'uuid-2')

    assert.deepStrictEqual(room, { creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 50 })
    assertCalledWith(redis.del, 'room:abc')
  })
})
