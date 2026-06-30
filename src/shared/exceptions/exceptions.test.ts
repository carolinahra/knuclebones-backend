import { describe, it, expect } from 'vitest'
import { NotYourTurnException } from './not-your-turn.exception'
import { InvalidMoveException } from './invalid-move.exception'
import { SessionExpiredException } from './session-expired.exception'
import { PlayerNotFoundException } from './player-not-found.exception'
import { MatchNotFoundException } from './match-not-found.exception'

describe('exceptions', () => {
  it('NotYourTurnException has correct code, statusCode and default message', () => {
    const ex = new NotYourTurnException()
    expect(ex.code).toBe('NOT_YOUR_TURN')
    expect(ex.statusCode).toBe(400)
    expect(ex.message).toBe('It is not your turn')
    expect(ex instanceof Error).toBe(true)
  })

  it('NotYourTurnException accepts custom message', () => {
    const ex = new NotYourTurnException('custom msg')
    expect(ex.message).toBe('custom msg')
  })

  it('InvalidMoveException has correct code', () => {
    const ex = new InvalidMoveException()
    expect(ex.code).toBe('INVALID_MOVE')
    expect(ex.statusCode).toBe(400)
  })

  it('SessionExpiredException has correct code', () => {
    const ex = new SessionExpiredException()
    expect(ex.code).toBe('SESSION_EXPIRED')
  })

  it('PlayerNotFoundException has statusCode 404', () => {
    const ex = new PlayerNotFoundException()
    expect(ex.code).toBe('PLAYER_NOT_FOUND')
    expect(ex.statusCode).toBe(404)
  })

  it('MatchNotFoundException has statusCode 404', () => {
    const ex = new MatchNotFoundException()
    expect(ex.code).toBe('MATCH_NOT_FOUND')
    expect(ex.statusCode).toBe(404)
  })
})
