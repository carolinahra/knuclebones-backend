import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Container } from './container'

describe('Container redis', () => {
  it('does not crash the process when the redis client emits an error', () => {
    const container = new Container({
      database: { host: 'localhost', port: 3306, user: 'root', password: '', database: 'test' },
      redisUrl: 'redis://127.0.0.1:1',
    })

    const redis = container.redis

    assert.doesNotThrow(() => redis.emit('error', new Error('connection refused')))
    redis.disconnect()
  })
})
