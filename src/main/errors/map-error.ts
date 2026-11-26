import type { ErrorCode } from '@shared/errors'
import { AppError } from './app-error'

const NETWORK_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'NoConnection',
  'EConnectionClosed',
  'ClosedAfterConnectTLS',
  'ClosedAfterConnectText'
])

const TIMEOUT_CODES = new Set([
  'CONNECT_TIMEOUT',
  'GREETING_TIMEOUT',
  'UPGRADE_TIMEOUT',
  'ETIMEOUT',
  'ETIMEDOUT',
  'LockTimeout'
])

const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'ERR_SSL_WRONG_VERSION_NUMBER'
])

interface ErrorLike {
  code?: unknown
  authenticationFailed?: unknown
  tlsFailed?: unknown
  serverResponseCode?: unknown
  mailboxMissing?: unknown
  appCode?: unknown
}

/**
 * Maps a raw IMAP / socket / TLS error to an app error code.
 * `online` should come from Electron's net.isOnline() so DNS failures while
 * offline are reported as "no internet" rather than "server unreachable".
 */
export function mapImapError(err: unknown, online: boolean): ErrorCode {
  const e = (err && typeof err === 'object' ? err : {}) as ErrorLike
  const code = typeof e.code === 'string' ? e.code : ''

  if (err instanceof AppError) return err.appCode
  if (e.mailboxMissing === true) return 'FOLDER_NOT_FOUND'
  if (e.authenticationFailed === true || e.serverResponseCode === 'AUTHENTICATIONFAILED') {
    return 'AUTH_FAILED'
  }
  if (code === 'ETHROTTLE') return 'TOO_MANY_ATTEMPTS'
  if (e.tlsFailed === true || TLS_CODES.has(code)) return 'TLS_ERROR'
  if (!online) return 'OFFLINE'
  if (TIMEOUT_CODES.has(code)) return 'TIMEOUT'
  if (NETWORK_CODES.has(code)) return 'SERVER_UNREACHABLE'
  return 'UNKNOWN'
}
