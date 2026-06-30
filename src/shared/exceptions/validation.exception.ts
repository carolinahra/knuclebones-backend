import { AppException } from './app.exception'

export class ValidationException extends AppException {
  readonly code = 'VALIDATION_ERROR'
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
  }
}
