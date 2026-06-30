import { AppException } from './app.exception'

export class PlayerNotFoundException extends AppException {
  readonly code = 'PLAYER_NOT_FOUND'
  readonly statusCode = 404

  constructor(message = 'Player not found') {
    super(message)
  }
}
