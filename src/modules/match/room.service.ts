import { randomUUID } from 'crypto'
import QRCode from 'qrcode'
import type Redis from 'ioredis'
import { RoomNotFoundException, CannotJoinOwnRoomException } from '../../shared/exceptions'

export interface Room {
  creatorUuid: string
  gridSize: number
  bestOf: number
  coinsBet: number
}

export class RoomService {
  constructor(private readonly redis: Redis) {}

  async create(room: Room): Promise<{ roomCode: string; joinUrl: string; qrCode: string }> {
    const roomCode = randomUUID()
    await this.redis.set(`room:${roomCode}`, JSON.stringify(room), 'EX', 1800)
    const joinUrl = `${process.env.FRONTEND_URL ?? 'http://localhost:5173'}/join/${roomCode}`
    const qrCode = await QRCode.toDataURL(joinUrl)
    return { roomCode, joinUrl, qrCode }
  }

  async consume(roomCode: string, joinerUuid: string): Promise<Room> {
    const raw = await this.redis.get(`room:${roomCode}`)
    if (!raw) throw new RoomNotFoundException()
    const room = JSON.parse(raw) as Room
    if (room.creatorUuid === joinerUuid) throw new CannotJoinOwnRoomException()
    await this.redis.del(`room:${roomCode}`)
    return room
  }
}
