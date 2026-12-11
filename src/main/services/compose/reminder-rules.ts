/**
 * "Przypomnij mi, jeśli nikt nie odpowie": pure rules, kept apart from IMAP so they
 * can be tested.
 */
import { REMIND_CHOICES } from '@shared/ipc'

/** Carries the choice in drafts and in messages waiting in "Zaplanowane". */
export const REMIND_HEADER = 'X-Hosther-Remind-Days'

const DAY_MS = 24 * 3600_000

export interface Reminder {
  /** Message-ID of the sent message, with angle brackets */
  messageId: string
  subject: string
  /** Everyone the message went to (To, Cc, Bcc), lower case */
  to: string[]
  /** ISO 8601 */
  sentAt: string
  /** ISO 8601: when to remind if nobody answered */
  dueAt: string
}

/** 1, 3 or 7; anything else means no reminder (0). */
export function parseRemindDays(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim())
  return (REMIND_CHOICES as readonly number[]).includes(n) ? n : 0
}

export function makeReminder(
  messageId: string,
  subject: string,
  to: string[],
  days: number,
  now: Date = new Date()
): Reminder {
  return {
    messageId: normalizeId(messageId),
    subject,
    to: [...new Set(to.map((a) => a.trim().toLowerCase()).filter(Boolean))],
    sentAt: now.toISOString(),
    dueAt: new Date(now.getTime() + days * DAY_MS).toISOString()
  }
}

/** "<ABC@x.pl>" and "abc@x.pl" are the same id. */
export function normalizeId(id: string): string {
  const bare = id.trim().replace(/^<|>$/g, '').trim().toLowerCase()
  return bare ? `<${bare}>` : ''
}

/** Every id found in an In-Reply-To or References header value. */
export function idsIn(value: string): string[] {
  return (value.match(/<[^<>\s]+>/g) ?? []).map(normalizeId)
}

const PREFIX = /^\s*(re|odp|aw|sv|fwd?|pd|przek|wg)\s*(\[\d+\])?\s*:\s*/i

/** "Re: Odp: Oferta  na styczeń" -> "oferta na styczeń" */
export function normalizeSubject(subject: string): string {
  let s = subject
  while (PREFIX.test(s)) s = s.replace(PREFIX, '')
  return s.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** What the program knows about a message in Inbox (from envelope and headers). */
export interface IncomingFacts {
  fromAddress: string
  subject: string
  /** Ids from In-Reply-To and References */
  threadIds: string[]
  /** Auto-Submitted header value ('' when missing) */
  autoSubmitted: string
}

/**
 * Is this message an answer to the reminder's message? A real person's reply, linked
 * by the thread headers, or (for programs that drop them) from one of the recipients
 * with the same subject. Out-of-office replies do not count: nobody has read it yet.
 */
export function answers(m: IncomingFacts, r: Reminder, self: string): boolean {
  const auto = m.autoSubmitted.trim().toLowerCase()
  if (auto && auto !== 'no') return false
  const from = m.fromAddress.trim().toLowerCase()
  if (!from || from === self.trim().toLowerCase()) return false
  if (m.threadIds.includes(r.messageId)) return true
  const subject = normalizeSubject(r.subject)
  return subject !== '' && r.to.includes(from) && normalizeSubject(m.subject) === subject
}

/** Reminders that are due now and not yet shown in this session. */
export function dueNow(list: Reminder[], now: Date, shown: Set<string>): Reminder[] {
  return list.filter((r) => new Date(r.dueAt).getTime() <= now.getTime() && !shown.has(r.messageId))
}
