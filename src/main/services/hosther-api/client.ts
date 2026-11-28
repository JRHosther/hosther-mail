import type { ErrorCode, Result } from '@shared/errors'

/** The Hosther backend. Plesk keys live only there, never in this app. */
export const HOSTHER_API_URL = 'https://api.hosther.pl'

/**
 * Build-time override for development (e.g. a local backend). Only https, or plain
 * http to this computer, is accepted.
 */
export function apiBaseUrl(override: string | undefined): string {
  const value = (override ?? '').trim().replace(/\/+$/, '')
  if (!value) return HOSTHER_API_URL
  try {
    const url = new URL(value)
    const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
    if (url.protocol === 'https:' || (url.protocol === 'http:' && local)) return url.origin
  } catch {
    // fall through
  }
  return HOSTHER_API_URL
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }
) => Promise<{ status: number; json(): Promise<unknown> }>

const TIMEOUT_MS = 30_000

/** Maps the backend's error names to the app's error codes. */
function mapApiError(error: unknown): ErrorCode {
  switch (error) {
    case 'AUTH_FAILED':
      return 'CURRENT_PASSWORD_WRONG'
    case 'WEAK_PASSWORD':
      return 'PASSWORD_TOO_WEAK'
    case 'SAME_PASSWORD':
      return 'PASSWORD_SAME'
    case 'RATE_LIMITED':
      return 'TOO_MANY_ATTEMPTS'
    case 'NOT_HOSTED':
      return 'DOMAIN_NOT_HOSTHER'
    default:
      return 'PANEL_UNAVAILABLE'
  }
}

export class HostherApiClient {
  constructor(
    private readonly base: string,
    private readonly fetchFn: FetchLike,
    private readonly isOnline: () => boolean,
    private readonly onProblem: (msg: string, data?: unknown) => void = () => undefined
  ) {}

  async changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<Result<{ settingsIntact: boolean }>> {
    try {
      const res = await this.fetchFn(`${this.base}/v1/mailbox/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, currentPassword, newPassword }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      const body = (await res.json().catch(() => ({}))) as {
        error?: unknown
        settingsIntact?: unknown
      }
      if (res.status === 200) {
        return { ok: true, data: { settingsIntact: body.settingsIntact !== false } }
      }
      this.onProblem('password change refused', { status: res.status, error: body.error })
      return { ok: false, code: mapApiError(body.error) }
    } catch (err) {
      this.onProblem('hosther api unreachable', err)
      return { ok: false, code: this.isOnline() ? 'PANEL_UNAVAILABLE' : 'OFFLINE' }
    }
  }
}
