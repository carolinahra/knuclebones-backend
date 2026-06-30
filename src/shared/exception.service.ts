import { AppException } from './exceptions/app.exception'

export interface ErrorResponse {
  code: string
  message: string
  statusCode: number
}

export class ExceptionService {
  handle(err: unknown): ErrorResponse {
    if (err instanceof AppException) {
      return { code: err.code, message: err.message, statusCode: err.statusCode }
    }
    console.error(err)
    return { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', statusCode: 500 }
  }
}
