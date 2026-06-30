import { AppException } from './app.exception'

export class CannotJoinOwnRoomException extends AppException {
  readonly code = 'CANNOT_JOIN_OWN_ROOM'
  readonly statusCode = 400

  constructor(message = 'Cannot join your own room') {
    super(message)
  }
}
