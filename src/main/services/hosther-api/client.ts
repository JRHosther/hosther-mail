import type { ErrorCode, Result } from '@shared/errors'
import type { Autoreply, MailboxSettings } from '@shared/ipc'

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
    case 'INVALID_DATE':
      return 'DATE_IN_PAST'
    case 'FORWARD_TO_SELF':
      return 'FORWARD_TO_SELF'
    case 'WRONG_CODE':
      return 'RESET_CODE_WRONG'
    case 'RECOVERY_SELF':
      return 'RECOVERY_SAME_AS_MAILBOX'
    case 'RESET_OFF':
      return 'RESET_OFF'
    default:
      return 'PANEL_UNAVAILABLE'
  }
}

/** One day later, for YYYY-MM-DD dates. */
export function addDay(date: string, days = 1): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

interface ApiSettings {
  autoresponder?: { enabled?: unknown; text?: unknown; endDate?: unknown }
  forwarding?: { enabled?: unknown; addresses?: unknown }
  recovery?: unknown
  settingsIntact?: unknown
}

/**
 * Plesk stops auto-replies the evening before its end date, so the app shows
 * "the last day replies are sent" = Plesk's end date minus one day.
 */
function toSettings(body: ApiSettings): MailboxSettings {
  const a = body.autoresponder ?? {}
  const end = typeof a.endDate === 'string' ? a.endDate : null
  const f = body.forwarding ?? {}
  const addresses = Array.isArray(f.addresses)
    ? f.addresses.filter((x): x is string => typeof x === 'string')
    : []
  return {
    autoreply: {
      enabled: a.enabled === true,
      text: typeof a.text === 'string' ? a.text : '',
      lastDay: end ? addDay(end, -1) : null
    },
    forwarding: f.enabled === true ? addresses : [],
    recovery: typeof body.recovery === 'string' ? body.recovery : null
  }
}

export class HostherApiClient {
  constructor(
    private readonly base: string,
    private readonly fetchFn: FetchLike,
    private readonly isOnline: () => boolean,
    private readonly onProblem: (msg: string, data?: unknown) => void = () => undefined
  ) {}

  /** POSTs JSON to the backend; failures become app error codes, never raw errors. */
  private async post<T>(
    path: string,
    payload: object,
    ok: (body: Record<string, unknown>) => T
  ): Promise<Result<T>> {
    try {
      const res = await this.fetchFn(`${this.base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
      if (res.status === 200) {
        if (body.settingsIntact === false) {
          this.onProblem('server reports other mailbox settings changed', { path })
        }
        return { ok: true, data: ok(body) }
      }
      this.onProblem('hosther api refused', { path, status: res.status, error: body.error })
      return { ok: false, code: mapApiError(body.error) }
    } catch (err) {
      this.onProblem('hosther api unreachable', err)
      return { ok: false, code: this.isOnline() ? 'PANEL_UNAVAILABLE' : 'OFFLINE' }
    }
  }

  /**
   * Statistics and survey answers: no retries here and no user-facing errors.
   * 'rejected' = the backend refused the data for good (do not send it again).
   */
  async postData(path: string, payload: object): Promise<'ok' | 'rejected' | 'failed'> {
    try {
      const res = await this.fetchFn(`${this.base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (res.status === 200) return 'ok'
      return res.status === 400 || res.status === 413 ? 'rejected' : 'failed'
    } catch {
      return 'failed'
    }
  }

  changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<Result<{ settingsIntact: boolean }>> {
    return this.post('/v1/mailbox/password', { email, currentPassword, newPassword }, (body) => ({
      settingsIntact: body.settingsIntact !== false
    }))
  }

  getSettings(email: string, password: string): Promise<Result<MailboxSettings>> {
    return this.post('/v1/mailbox/settings', { email, password }, toSettings)
  }

  setAutoreply(email: string, password: string, a: Autoreply): Promise<Result<MailboxSettings>> {
    return this.post(
      '/v1/mailbox/autoresponder',
      {
        email,
        password,
        enabled: a.enabled,
        text: a.text,
        endDate: a.lastDay ? addDay(a.lastDay) : null
      },
      toSettings
    )
  }

  setForwarding(
    email: string,
    password: string,
    addresses: string[]
  ): Promise<Result<MailboxSettings>> {
    return this.post('/v1/mailbox/forwarding', { email, password, addresses }, toSettings)
  }

  // ---- password reset (M10) ----

  recoveryStart(email: string, password: string, address: string): Promise<Result<null>> {
    return this.post('/v1/recovery/start', { email, password, address }, () => null)
  }

  recoveryConfirm(email: string, password: string, code: string): Promise<Result<string>> {
    return this.post('/v1/recovery/confirm', { email, password, code }, (body) =>
      typeof body.recovery === 'string' ? body.recovery : ''
    )
  }

  recoveryRemove(email: string, password: string): Promise<Result<null>> {
    return this.post('/v1/recovery/remove', { email, password }, () => null)
  }

  /** Always the same answer for any address (the backend never tells which exist). */
  resetStart(email: string): Promise<Result<null>> {
    return this.post('/v1/reset/start', { email }, () => null)
  }

  resetFinish(email: string, code: string, newPassword: string): Promise<Result<null>> {
    return this.post('/v1/reset/finish', { email, code, newPassword }, () => null)
  }
}
