import { AppException } from './app.exception'

export class InvalidMoveException extends AppException {
  readonly code = 'INVALID_MOVE'
  readonly statusCode = 400

  constructor(message = 'Column is full or does not exist') {
    super(message)
  }
}
