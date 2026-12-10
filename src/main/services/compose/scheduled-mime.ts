// A scheduled message is stored in "Zaplanowane" as a complete message with its
// Bcc and bookkeeping headers (X-Hosther-*). At sending time those are removed
// and the Date is set to the real sending time. Pure functions.

export const SEND_AT_HEADER = 'X-Hosther-Send-At'

/** RFC 5322 date, e.g. "Thu, 10 Dec 2026 08:00:00 +0000". */
export function rfcDate(d: Date): string {
  return d.toUTCString().replace(/GMT$/, '+0000')
}

/**
 * Rewrites the top-level header block: drops X-Hosther-* (and Bcc unless kept),
 * and replaces Date. Folded header lines are handled as one header.
 */
export function rewriteHeaders(raw: Buffer, date: Date, keepBcc: boolean): Buffer {
  const text = raw.toString('latin1') // byte-preserving: the body is not touched
  const m = /\r?\n\r?\n/.exec(text)
  const headEnd = m ? m.index : text.length
  const eol = m && m[0].startsWith('\r') ? '\r\n' : '\n'
  const head = text.slice(0, headEnd)
  const rest = text.slice(headEnd)

  const groups: string[][] = []
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && groups.length > 0) groups[groups.length - 1]!.push(line)
    else groups.push([line])
  }
  const out: string[] = []
  let dated = false
  for (const g of groups) {
    const name = (g[0]!.split(':')[0] ?? '').trim().toLowerCase()
    if (name.startsWith('x-hosther-')) continue
    if (name === 'bcc' && !keepBcc) continue
    if (name === 'date') {
      if (!dated) out.push(`Date: ${rfcDate(date)}`)
      dated = true
      continue
    }
    out.push(...g)
  }
  if (!dated) out.unshift(`Date: ${rfcDate(date)}`)
  return Buffer.from(out.join(eol) + rest, 'latin1')
}

/** The planned time from the header value, or null when missing or malformed. */
export function parseSendAt(value: unknown): Date | null {
  if (typeof value !== 'string') return null
  const d = new Date(value.trim())
  return Number.isNaN(d.getTime()) ? null : d
}

/** Kept between a minute from now and a year ahead. */
export function validSendAt(d: Date, now: Date = new Date()): boolean {
  const t = d.getTime()
  return t >= now.getTime() + 60_000 && t <= now.getTime() + 366 * 24 * 3600_000
}

/** "Masz 1 zaplanowaną wiadomość", "2 zaplanowane wiadomości", "5 zaplanowanych wiadomości". */
export function waitingMessage(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
  const words =
    n === 1 ? 'zaplanowaną wiadomość' : few ? 'zaplanowane wiadomości' : 'zaplanowanych wiadomości'
  return `Masz ${n} ${words}, które jeszcze nie zostały wysłane.`
}
