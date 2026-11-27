import type { ErrorCode } from '@shared/errors'
import { AppError } from './app-error'
import { mapImapError } from './map-error'

interface SmtpErrorLike {
  code?: unknown
  responseCode?: unknown
  command?: unknown
  response?: unknown
  cause?: unknown
}

/** Maps a nodemailer / SMTP error to an app error code. */
export function mapSmtpError(err: unknown, online: boolean): ErrorCode {
  if (err instanceof AppError) return err.appCode
  const e = (err && typeof err === 'object' ? err : {}) as SmtpErrorLike
  const code = typeof e.code === 'string' ? e.code : ''
  const status = typeof e.responseCode === 'number' ? e.responseCode : 0
  const command = typeof e.command === 'string' ? e.command.toUpperCase() : ''
  const response = typeof e.response === 'string' ? e.response : ''

  if (code === 'EAUTH' || status === 535) return 'SMTP_AUTH_FAILED'
  if (status === 552 || /size|too (large|big)/i.test(response)) return 'SEND_TOO_LARGE'
  if (status >= 400 && status < 500) return 'SEND_TEMPORARY'
  if (code === 'EENVELOPE' || command.startsWith('RCPT')) {
    if (status >= 500 || code === 'EENVELOPE') return 'RECIPIENT_REJECTED'
  }
  if (status >= 500) return 'UNKNOWN'

  // Connection-level problems look the same as for IMAP (network, TLS, timeouts).
  const cause = e.cause && typeof e.cause === 'object' ? e.cause : undefined
  const mapped = mapImapError(cause ?? err, online)
  if (mapped !== 'UNKNOWN') return mapped
  if (/certificate|self[- ]signed|altname/i.test(String((err as Error)?.message ?? ''))) {
    return 'TLS_ERROR'
  }
  if (code === 'ETIMEDOUT') return online ? 'TIMEOUT' : 'OFFLINE'
  if (code === 'ECONNECTION' || code === 'ESOCKET' || code === 'EDNS') {
    return online ? 'SERVER_UNREACHABLE' : 'OFFLINE'
  }
  return 'UNKNOWN'
}
