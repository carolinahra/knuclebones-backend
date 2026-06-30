import { AppException } from './app.exception'

export class NotMatchParticipantException extends AppException {
  readonly code = 'NOT_MATCH_PARTICIPANT'
  readonly statusCode = 403

  constructor(message = 'You are not a participant of this match') {
    super(message)
  }
}
