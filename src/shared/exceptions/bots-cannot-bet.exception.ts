import { AppException } from './app.exception'

export class BotsCannotBetException extends AppException {
  readonly code = 'BOTS_CANNOT_BET'
  readonly statusCode = 400

  constructor(message = 'Bots cannot bet coins') {
    super(message)
  }
}
