import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NotYourTurnException } from './not-your-turn.exception'
import { InvalidMoveException } from './invalid-move.exception'
import { SessionExpiredException } from './session-expired.exception'
import { PlayerNotFoundException } from './player-not-found.exception'
import { MatchNotFoundException } from './match-not-found.exception'

describe('exceptions', () => {
  it('NotYourTurnException has correct code, statusCode and default message', () => {
    const ex = new NotYourTurnException()
    assert.strictEqual(ex.code, 'NOT_YOUR_TURN')
    assert.strictEqual(ex.statusCode, 400)
    assert.strictEqual(ex.message, 'It is not your turn')
    assert.ok(ex instanceof Error)
  })

  it('NotYourTurnException accepts custom message', () => {
    const ex = new NotYourTurnException('custom msg')
    assert.strictEqual(ex.message, 'custom msg')
  })

  it('InvalidMoveException has correct code', () => {
    const ex = new InvalidMoveException()
    assert.strictEqual(ex.code, 'INVALID_MOVE')
    assert.strictEqual(ex.statusCode, 400)
  })

  it('SessionExpiredException has correct code', () => {
    const ex = new SessionExpiredException()
    assert.strictEqual(ex.code, 'SESSION_EXPIRED')
  })

  it('PlayerNotFoundException has statusCode 404', () => {
    const ex = new PlayerNotFoundException()
    assert.strictEqual(ex.code, 'PLAYER_NOT_FOUND')
    assert.strictEqual(ex.statusCode, 404)
  })

  it('MatchNotFoundException has statusCode 404', () => {
    const ex = new MatchNotFoundException()
    assert.strictEqual(ex.code, 'MATCH_NOT_FOUND')
    assert.strictEqual(ex.statusCode, 404)
  })
})
