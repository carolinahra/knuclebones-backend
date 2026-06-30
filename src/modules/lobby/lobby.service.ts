import type Redis from 'ioredis'
import type { QueueEntry } from '../../shared/types'

export interface LobbyStatus {
  count: number
}

export type JoinResult =
  | { status: 'queued'; count: number }
  | { status: 'matched'; opponent: QueueEntry }
  | { status: 'already_queued' }

export class LobbyService {
  constructor(private readonly redis: Redis) {}

  async join(entry: QueueEntry): Promise<JoinResult> {
    const metaKey = `queue:meta:${entry.uuid}`
    const queueKey = `queue:pvp:${entry.gridSize}:${entry.bestOf}`

    const existing = await this.redis.hgetall(metaKey)
    if (Object.keys(existing).length > 0) {
      return { status: 'already_queued' }
    }

    const opponentUuid = await this.redis.lpop(queueKey)

    if (opponentUuid && opponentUuid !== entry.uuid) {
      const meta = await this.redis.hgetall(`queue:meta:${opponentUuid}`)
      await this.redis.del(`queue:meta:${opponentUuid}`)
      await this.redis.decr('lobby:count')
      return {
        status: 'matched',
        opponent: {
          uuid: opponentUuid,
          socketId: meta['socketId'],
          gridSize: Number(meta['gridSize']),
          bestOf: Number(meta['bestOf']),
          coinsBet: Number(meta['coinsBet']),
        },
      }
    }

    if (opponentUuid === entry.uuid) {
      // Stale queue entry (meta expired but list persisted) — push back and refresh meta
      await this.redis.lpush(queueKey, opponentUuid)
      await this.redis.hset(
        metaKey,
        'socketId', entry.socketId,
        'coinsBet', String(entry.coinsBet),
        'gridSize', String(entry.gridSize),
        'bestOf', String(entry.bestOf),
      )
      await this.redis.expire(metaKey, 3600)
      const raw = await this.redis.get('lobby:count')
      return { status: 'queued', count: Math.max(1, raw ? parseInt(raw, 10) : 1) }
    }

    await this.redis.hset(
      metaKey,
      'socketId', entry.socketId,
      'coinsBet', String(entry.coinsBet),
      'gridSize', String(entry.gridSize),
      'bestOf', String(entry.bestOf),
    )
    await this.redis.expire(metaKey, 3600)
    await this.redis.rpush(queueKey, entry.uuid)
    const count = await this.redis.incr('lobby:count')
    return { status: 'queued', count }
  }

  async leave(uuid: string): Promise<LobbyStatus> {
    const metaKey = `queue:meta:${uuid}`
    const meta = await this.redis.hgetall(metaKey)

    if (Object.keys(meta).length === 0) {
      return { count: 0 }
    }

    const queueKey = `queue:pvp:${meta['gridSize']}:${meta['bestOf']}`
    await this.redis.lrem(queueKey, 1, uuid)
    await this.redis.del(metaKey)
    const raw = await this.redis.decr('lobby:count')
    return { count: Math.max(0, raw) }
  }

  async getCount(): Promise<LobbyStatus> {
    const raw = await this.redis.get('lobby:count')
    return { count: raw ? parseInt(raw, 10) : 0 }
  }
}
