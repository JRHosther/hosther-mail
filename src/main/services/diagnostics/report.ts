// Builds the support diagnostics report. Pure functions only (no Electron), so
// the privacy rules (no passwords, other people's addresses masked) are unit tested.

export interface CheckResult {
  /** e.g. "Odbiór poczty (IMAP)" */
  name: string
  ok: boolean
  /** Error code or a short note, e.g. "AUTH_FAILED" */
  detail: string
  ms: number
}

export interface ReportInput {
  generatedAt: Date
  app: { version: string; electron: string; os: string; arch: string; locale: string }
  online: boolean
  /** Logged-in account, or null */
  account: { email: string; imapHost: string; smtpHost: string } | null
  /** Address typed on the login screen when not logged in */
  typedEmail: string | null
  /** Lookup result for the typed address's domain (null: nothing typed) */
  typedDomain: 'hosted' | 'notHosted' | 'unavailable' | null
  /** Every mailbox in the program (M16), the shown one marked; unread is null when unknown */
  mailboxes: { email: string; unread: number | null; active: boolean }[]
  checks: CheckResult[]
  capabilities: string[] | null
  quota: { used: number; limit: number | null } | null
  settings: string[] | null
  recentErrors: { at: Date; op: string; code: string }[]
  logTail: string
  /** The user's home folder, replaced by "~" (it contains the Windows user name) */
  homeDir: string
  /** Values that must never appear in the report (the password) */
  secrets: string[]
}

export const REPORT_FILENAME = 'diagnostyka-hosther-mail.txt'
export const LOG_TAIL_LINES = 300

const DOMAIN_STATUS = {
  hosted: 'tak',
  notHosted: 'NIE (usługa Hosther nie zna tej domeny)',
  unavailable: 'nie wiadomo (usługa rozpoznawania api.hosther.pl nie odpowiada)'
} as const

const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu

/** jan.kowalski@firma.com.pl -> j***@f***.c***.pl */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@')
  const local = address.slice(0, at)
  const labels = address.slice(at + 1).split('.')
  const tld = labels.pop() ?? ''
  const masked = labels.map((l) => `${[...l][0] ?? ''}***`)
  return `${[...local][0] ?? ''}***@${[...masked, tld].join('.')}`
}

/** Masks every e-mail address except the ones in keep (compared case-insensitively). */
export function maskAddresses(text: string, keep: string[]): string {
  const kept = new Set(keep.map((k) => k.toLowerCase()))
  return text.replace(EMAIL_RE, (m) => (kept.has(m.toLowerCase()) ? m : maskAddress(m)))
}

/** Last n lines of a log text. */
export function tailLines(text: string, n: number): string {
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  return lines.slice(-n).join('\n')
}

function redact(text: string, input: ReportInput, keep: string[]): string {
  let out = text
  for (const s of input.secrets) if (s.length > 0) out = out.split(s).join('***')
  if (input.homeDir.length > 2) {
    // As written, with forward slashes, and JSON-escaped (log lines hold JSON).
    const home = input.homeDir
    const variants = [home.replace(/\\/g, '\\\\'), home, home.replace(/\\/g, '/')]
    for (const variant of variants) out = out.split(variant).join('~')
  }
  return maskAddresses(out, keep)
}

function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`
  return `${Math.round(n / 1024 ** 2)} MB`
}

function check(c: CheckResult): string {
  return `- ${c.name}: ${c.ok ? 'działa' : 'NIE DZIAŁA'} (${c.detail}, ${c.ms} ms)`
}

/** The full report attached to a support message (plain text, Polish labels). */
export function buildReport(input: ReportInput, supportEmail: string): string {
  const own = input.account?.email ?? input.typedEmail
  // The user's own mailboxes are not "other people": kept unmasked.
  const keep = [supportEmail, ...(own ? [own] : []), ...input.mailboxes.map((m) => m.email)]
  const lines: string[] = [
    'Hosther Mail — diagnostyka dla supportu',
    'Raport nie zawiera haseł ani treści wiadomości. Adresy innych osób są zamaskowane.',
    '',
    `Wygenerowano: ${input.generatedAt.toISOString()}`,
    `Program: Hosther Mail ${input.app.version} (Electron ${input.app.electron})`,
    `System: ${input.app.os} (${input.app.arch}), język ${input.app.locale}`,
    `Internet: ${input.online ? 'jest' : 'BRAK'}`,
    ''
  ]

  if (input.account) {
    lines.push(
      `Konto: ${input.account.email}`,
      `Serwer: ${input.account.imapHost} (poczta przychodząca 993, wychodząca ${input.account.smtpHost} 465)`
    )
  } else {
    lines.push('Konto: niezalogowany')
    if (input.typedEmail) {
      lines.push(`Wpisany adres: ${input.typedEmail}`)
      lines.push(
        `Domena obsługiwana przez Hosther: ${DOMAIN_STATUS[input.typedDomain ?? 'unavailable']}`
      )
    }
  }

  if (input.mailboxes.length > 1) {
    lines.push(`Skrzynki w programie (${input.mailboxes.length}):`)
    for (const m of input.mailboxes) {
      const notes = [
        ...(m.active ? ['pokazana, raport dotyczy tej skrzynki'] : []),
        ...(m.unread !== null ? [`nieprzeczytane: ${m.unread}`] : [])
      ]
      lines.push(`- ${m.email}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`)
    }
  }

  lines.push('', 'Sprawdzenie połączenia:')
  if (input.checks.length === 0) lines.push('- nie wykonano (brak adresu do sprawdzenia)')
  for (const c of input.checks) lines.push(check(c))

  if (input.capabilities) {
    const wanted = ['IDLE', 'MOVE', 'UIDPLUS', 'QUOTA', 'SPECIAL-USE']
    const has = new Set(input.capabilities.map((c) => c.toUpperCase()))
    lines.push(
      `Funkcje serwera: ${wanted.map((w) => `${w} ${has.has(w) ? 'tak' : 'nie'}`).join(', ')}`
    )
  }
  if (input.quota) {
    const { used, limit } = input.quota
    lines.push(
      `Zapełnienie skrzynki: ${formatBytes(used)}${limit ? ` z ${formatBytes(limit)} (${Math.round((used / limit) * 100)}%)` : ''}`
    )
  }

  if (input.settings) lines.push('', 'Ustawienia:', ...input.settings.map((s) => `- ${s}`))

  lines.push('', 'Ostatnie błędy:')
  if (input.recentErrors.length === 0) lines.push('- brak')
  for (const e of input.recentErrors) lines.push(`- ${e.at.toISOString()} ${e.op}: ${e.code}`)

  lines.push(
    '',
    `Dziennik programu (ostatnie ${LOG_TAIL_LINES} linii):`,
    input.logTail || '(pusty)'
  )
  return redact(lines.join('\n'), input, keep) + '\n'
}

/** A few lines for a mailto: body, where no file can be attached. */
export function buildSummary(input: ReportInput, supportEmail: string): string {
  const own = input.account?.email ?? input.typedEmail
  const keep = [supportEmail, ...(own ? [own] : [])]
  const lastError = input.recentErrors.at(-1)
  const failed = input.checks.filter((c) => !c.ok)
  const lines = [
    'Opisz, co się dzieje:',
    '',
    '',
    '— Informacje dla supportu Hosther —',
    `Program: Hosther Mail ${input.app.version}, ${input.app.os}`,
    `Konto: ${own ?? 'nie podano'}`,
    `Internet: ${input.online ? 'jest' : 'brak'}`,
    `Połączenie: ${input.checks.length === 0 ? 'nie sprawdzono' : failed.length === 0 ? 'działa' : failed.map((c) => `${c.name} ${c.detail}`).join('; ')}`,
    `Ostatni błąd: ${lastError ? `${lastError.op} ${lastError.code}` : 'brak'}`
  ]
  return redact(lines.join('\n'), input, keep)
}
