import type { Address, ComposeMode } from '@shared/ipc'
import { QUOTE_CLASS } from './outgoing-html'

/** What a reply or forward needs to know about the original message. */
export interface OriginalMessage {
  messageId?: string
  references: string[]
  subject: string
  from: Address[]
  replyTo: Address[]
  to: Address[]
  cc: Address[]
  date: Date | null
  /** Original body as HTML (mailparser's html or textAsHtml) */
  html: string
}

const norm = (a: string) => a.trim().toLowerCase()

/** Recipients for "Odpowiedz" / "Odpowiedz wszystkim", without the user's own address. */
export function replyRecipients(
  orig: OriginalMessage,
  self: string,
  all: boolean
): { to: string[]; cc: string[] } {
  const me = norm(self)
  const primary = (orig.replyTo.length > 0 ? orig.replyTo : orig.from).map((a) => a.address)
  const fromMe = primary.length > 0 && primary.every((a) => norm(a) === me)

  // Replying to a message the user sent: write to its recipients again.
  let to = fromMe ? orig.to.map((a) => a.address) : primary
  let cc = all
    ? [...(fromMe ? [] : orig.to.map((a) => a.address)), ...orig.cc.map((a) => a.address)]
    : []

  const seen = new Set<string>([me])
  const keep = (list: string[]) =>
    list.filter((a) => {
      const k = norm(a)
      if (!k || seen.has(k)) return false
      seen.add(k)
      return true
    })
  to = keep(to)
  cc = keep(cc)
  return { to, cc }
}

const REPLY_PREFIX = /^\s*(re|odp)\s*(\[\d+\])?\s*:/i
const FORWARD_PREFIX = /^\s*(fwd?|pd|przek)\s*(\[\d+\])?\s*:/i

export function replySubject(subject: string): string {
  const s = subject.trim()
  return REPLY_PREFIX.test(s) ? s : `Re: ${s}`
}

export function forwardSubject(subject: string): string {
  const s = subject.trim()
  return FORWARD_PREFIX.test(s) ? s : `Fwd: ${s}`
}

/** Threading headers for a reply: In-Reply-To and the extended References chain. */
export function threadHeaders(orig: OriginalMessage): { inReplyTo?: string; references: string[] } {
  if (!orig.messageId) return { references: orig.references }
  const refs = orig.references.filter((r) => r !== orig.messageId)
  // Keep the chain bounded, as other mail programs do: the root plus the latest ids.
  const bounded = refs.length > 20 ? [refs[0]!, ...refs.slice(-19)] : refs
  return { inReplyTo: orig.messageId, references: [...bounded, orig.messageId] }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const quoteDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'long', timeStyle: 'short' })

function formatAddresses(list: Address[]): string {
  return list.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(', ')
}

/**
 * The quoted original appended below the user's text. The original HTML must
 * already be sanitized; it is sanitized again together with the whole body at send time.
 */
export function buildQuote(mode: ComposeMode, orig: OriginalMessage, originalHtml: string): string {
  const date = orig.date ? quoteDate.format(orig.date) : ''
  if (mode === 'forward') {
    const rows = [
      '---------- Przekazana wiadomość ----------',
      `Od: ${formatAddresses(orig.from)}`,
      date && `Data: ${date}`,
      `Temat: ${orig.subject}`,
      orig.to.length > 0 && `Do: ${formatAddresses(orig.to)}`,
      orig.cc.length > 0 && `DW: ${formatAddresses(orig.cc)}`
    ].filter((r): r is string => Boolean(r))
    return (
      `<div class="${QUOTE_CLASS}"><p>${rows.map(escapeHtml).join('<br>')}</p>` +
      `${originalHtml}</div>`
    )
  }
  const who = formatAddresses(orig.from) || 'nadawca'
  const header = date ? `W dniu ${date} ${who} napisał(a):` : `${who} napisał(a):`
  return (
    `<div class="${QUOTE_CLASS}"><p>${escapeHtml(header)}</p>` +
    '<blockquote type="cite" style="margin:0 0 0 .8ex;border-left:2px solid #c8ccd4;padding-left:1ex">' +
    `${originalHtml}</blockquote></div>`
  )
}
