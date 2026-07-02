import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { CoinsController } from './coins.controller'
import { fn } from '../../test-utils/mock'

const mockCoinsService = { claimDaily: fn() } as any

const mockAuth = {
  handle: fn((_req: Request, _res: Response, next: NextFunction) => {
    _req.playerUuid = 'uuid-1'
    next()
  }),
}

const controller = new CoinsController(mockCoinsService, mockAuth as any)

const app = express()
app.use(express.json())
app.use('/coins', controller.router)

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

describe('POST /coins/daily-claim', () => {
  it('returns 200 with claimed: true on first claim', async () => {
    mockCoinsService.claimDaily.mockResolvedValue({ claimed: true })
    const res = await fetch(`${serverUrl}/coins/daily-claim`, {
      method: 'POST',
      headers: { Authorization: 'uuid-1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.claimed, true)
  })

  it('returns 200 with claimed: false when already claimed', async () => {
    mockCoinsService.claimDaily.mockResolvedValue({ claimed: false })
    const res = await fetch(`${serverUrl}/coins/daily-claim`, {
      method: 'POST',
      headers: { Authorization: 'uuid-1' },
    })
    const body = await res.json()
    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.claimed, false)
  })
})
