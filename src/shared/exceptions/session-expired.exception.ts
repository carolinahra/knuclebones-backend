import { AppException } from './app.exception'

export class SessionExpiredException extends AppException {
  readonly code = 'SESSION_EXPIRED'
  readonly statusCode = 400

  constructor(message = 'Match no longer active') {
    super(message)
  }
}
