import { AppException } from './app.exception'

export class NotYourTurnException extends AppException {
  readonly code = 'NOT_YOUR_TURN'
  readonly statusCode = 400

  constructor(message = 'It is not your turn') {
    super(message)
  }
}
