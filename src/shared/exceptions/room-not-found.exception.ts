import { AppException } from './app.exception'

export class RoomNotFoundException extends AppException {
  readonly code = 'ROOM_NOT_FOUND'
  readonly statusCode = 404

  constructor(message = 'Room not found') {
    super(message)
  }
}
