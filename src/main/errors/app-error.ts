import type { ErrorCode } from '@shared/errors'

/** An error that already carries the app error code to show the user. */
export class AppError extends Error {
  constructor(
    readonly appCode: ErrorCode,
    message: string = appCode
  ) {
    super(message)
    this.name = 'AppError'
  }
}
