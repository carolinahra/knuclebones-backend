import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { CoinsController } from './coins.controller'

const mockCoinsService = { claimDaily: vi.fn() } as any

const mockAuth = {
  handle: vi.fn((_req: Request, _res: Response, next: NextFunction) => {
    _req.playerUuid = 'uuid-1'
    next()
  }),
}

const controller = new CoinsController(mockCoinsService, mockAuth as any)

const app = express()
app.use(express.json())
app.use('/coins', controller.router)

describe('POST /coins/daily-claim', () => {
  it('returns 200 with claimed: true on first claim', async () => {
    mockCoinsService.claimDaily.mockResolvedValue({ claimed: true })
    const res = await request(app).post('/coins/daily-claim').set('Authorization', 'uuid-1')
    expect(res.status).toBe(200)
    expect(res.body.claimed).toBe(true)
  })

  it('returns 200 with claimed: false when already claimed', async () => {
    mockCoinsService.claimDaily.mockResolvedValue({ claimed: false })
    const res = await request(app).post('/coins/daily-claim').set('Authorization', 'uuid-1')
    expect(res.status).toBe(200)
    expect(res.body.claimed).toBe(false)
  })
})
