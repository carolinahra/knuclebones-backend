import { AppException } from './app.exception'

export class MatchNotFoundException extends AppException {
  readonly code = 'MATCH_NOT_FOUND'
  readonly statusCode = 404

  constructor(message = 'Match not found') {
    super(message)
  }
}
