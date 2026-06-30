import { describe, it, expect, vi } from 'vitest'
import { RoomService } from './room.service'

function makeMockRedis() {
  return { get: vi.fn(), set: vi.fn(), del: vi.fn() } as any
}

describe('RoomService.create', () => {
  it('stores the room in redis and returns roomCode, joinUrl and qrCode', async () => {
    const redis = makeMockRedis()
    redis.set.mockResolvedValue('OK')
    const service = new RoomService(redis)

    const result = await service.create({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 0 })

    expect(result.roomCode).toBeTruthy()
    expect(result.joinUrl).toContain(result.roomCode)
    expect(result.qrCode).toMatch(/^data:image/)
    expect(redis.set).toHaveBeenCalledWith(`room:${result.roomCode}`, expect.any(String), 'EX', 1800)
  })
})

describe('RoomService.consume', () => {
  it('throws RoomNotFoundException when room does not exist', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(null)
    const service = new RoomService(redis)

    await expect(service.consume('missing', 'uuid-2')).rejects.toMatchObject({ code: 'ROOM_NOT_FOUND' })
  })

  it('throws CannotJoinOwnRoomException when joiner is the creator', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(JSON.stringify({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 0 }))
    const service = new RoomService(redis)

    await expect(service.consume('abc', 'uuid-1')).rejects.toMatchObject({ code: 'CANNOT_JOIN_OWN_ROOM' })
  })

  it('deletes the room and returns it on successful consume', async () => {
    const redis = makeMockRedis()
    redis.get.mockResolvedValue(JSON.stringify({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 50 }))
    const service = new RoomService(redis)

    const room = await service.consume('abc', 'uuid-2')

    expect(room).toEqual({ creatorUuid: 'uuid-1', gridSize: 3, bestOf: 1, coinsBet: 50 })
    expect(redis.del).toHaveBeenCalledWith('room:abc')
  })
})
