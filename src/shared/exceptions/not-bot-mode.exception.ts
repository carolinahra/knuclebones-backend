import { AppException } from './app.exception'

export class NotBotModeException extends AppException {
  readonly code = 'NOT_BOT_MODE'
  readonly statusCode = 400

  constructor(message = 'Match is not a bot mode') {
    super(message)
  }
}
