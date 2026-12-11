import { createHash } from 'node:crypto'
import type { HostherNotice, NoticeKind } from '@shared/ipc'

/**
 * Messages from Hosther ("komunikaty"): a plain text file that the owner edits on
 * GitHub, written for a person, not a program. Forgiving on purpose: lines starting
 * with # are comments, keys may be written with or without Polish letters, unknown
 * keys are ignored, and a block without text is skipped. Blocks are separated by a
 * line of three or more dashes.
 *
 *   rodzaj: awaria
 *   treść: Poczta nie działa, naprawiamy. Szacujemy do 14:00.
 *   do: 14.12.2026 18:00
 *   link: https://hosther.pl/...
 */

export interface ParsedNotice {
  id: string
  kind: NoticeKind
  text: string
  /** Only https addresses on hosther.pl (and its subdomains) */
  link: string | null
  /** ISO 8601; the notice disappears after this moment */
  until: string | null
}

export const MAX_NOTICE_TEXT = 400
export const MAX_NOTICES = 3
export const MAX_FILE_CHARS = 20_000
/** At most one new offer per this many days */
export const OFFER_GAP_DAYS = 30
/** Dismissed notices are remembered this long */
export const DISMISS_KEEP_DAYS = 180

const DAY_MS = 24 * 60 * 60 * 1000

function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .trim()
}

const KEYS: Record<string, 'kind' | 'text' | 'link' | 'until'> = {
  rodzaj: 'kind',
  typ: 'kind',
  tresc: 'text',
  tekst: 'text',
  komunikat: 'text',
  link: 'link',
  adres: 'link',
  do: 'until',
  koniec: 'until'
}

const KINDS: Record<string, NoticeKind> = {
  awaria: 'outage',
  prace: 'maintenance',
  'prace planowane': 'maintenance',
  'planowane prace': 'maintenance',
  przerwa: 'maintenance',
  'przerwa techniczna': 'maintenance',
  nowosc: 'news',
  nowosci: 'news',
  informacja: 'news',
  info: 'news',
  oferta: 'offer',
  promocja: 'offer'
}

function kindOf(value: string): NoticeKind {
  return KINDS[plain(value)] ?? 'news'
}

/** https only, and only Hosther's own site: a notice must never send anyone elsewhere. */
export function safeLink(value: string): string | null {
  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase()
    if (url.protocol !== 'https:' || url.username || url.password) return null
    if (host !== 'hosther.pl' && !host.endsWith('.hosther.pl')) return null
    return url.href
  } catch {
    return null
  }
}

/**
 * "14.12.2026", "14.12.2026 18:00", "2026-12-14", "2026-12-14 18:00" in local time.
 * A date without a time lasts until the end of that day.
 */
export function parseUntil(value: string): string | null {
  const v = value.trim().replace(/,/g, ' ').replace(/\s+/g, ' ')
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?: (?:godz\.? ?)?(\d{1,2})[:.](\d{2}))?$/i.exec(v)
  let y: number, mo: number, d: number
  if (m) {
    d = Number(m[1])
    mo = Number(m[2])
    y = Number(m[3])
  } else {
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(v)
    if (!m) return null
    y = Number(m[1])
    mo = Number(m[2])
    d = Number(m[3])
  }
  const hasTime = m[4] !== undefined
  const h = hasTime ? Number(m[4]) : 23
  const min = hasTime ? Number(m[5]) : 59
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || min > 59) return null
  const date = new Date(y, mo - 1, d, h, min, hasTime ? 0 : 59)
  if (date.getDate() !== d || date.getMonth() !== mo - 1) return null
  return date.toISOString()
}

function noticeId(n: Omit<ParsedNotice, 'id'>): string {
  return createHash('sha256')
    .update(`${n.kind}\n${n.text}\n${n.link ?? ''}\n${n.until ?? ''}`)
    .digest('hex')
    .slice(0, 16)
}

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > MAX_NOTICE_TEXT
    ? `${clean.slice(0, MAX_NOTICE_TEXT - 1).trimEnd()}…`
    : clean
}

/** Reads the notice file. Never throws: a broken file shows nothing rather than garbage. */
export function parseNoticeFile(raw: string): ParsedNotice[] {
  const text = raw.slice(0, MAX_FILE_CHARS).replace(/^﻿/, '')
  const out: ParsedNotice[] = []
  for (const block of text.split(/^\s*-{3,}\s*$/m)) {
    const fields: { kind?: string; text: string[]; link?: string; until?: string } = { text: [] }
    let inText = false
    for (const line of block.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed.startsWith('#')) continue
      if (!trimmed) {
        if (inText) fields.text.push('')
        continue
      }
      const key = /^([^:]{1,20}):(.*)$/.exec(trimmed)
      const field = key ? KEYS[plain(key[1]!)] : undefined
      if (key && field) {
        const value = key[2]!.trim()
        inText = field === 'text'
        if (field === 'text') fields.text.push(value)
        else fields[field] = value
      } else if (inText) {
        fields.text.push(trimmed)
      }
    }
    const body = shorten(fields.text.join(' '))
    if (!body) continue
    const notice = {
      kind: kindOf(fields.kind ?? ''),
      text: body,
      link: fields.link ? safeLink(fields.link) : null,
      until: fields.until ? parseUntil(fields.until) : null
    }
    out.push({ id: noticeId(notice), ...notice })
  }
  return out
}

/** What the app remembers between runs (per computer, not per account). */
export interface NoticeState {
  /** id → when it was closed (ISO) */
  dismissed: Record<string, string>
  /** The offer shown last, and when it first appeared */
  offer: { id: string; shownAt: string } | null
}

export const EMPTY_NOTICE_STATE: NoticeState = { dismissed: {}, offer: null }

const ORDER: NoticeKind[] = ['outage', 'maintenance', 'news', 'offer']

/**
 * The notices to show now. Logged out (login screen) only outages are shown. Offers
 * are rare: a new one appears only OFFER_GAP_DAYS after the previous one first did.
 * Returns the state to save when an offer appears for the first time.
 */
export function visibleNotices(
  all: ParsedNotice[],
  state: NoticeState,
  now: Date,
  loggedIn: boolean
): { notices: HostherNotice[]; state: NoticeState } {
  const live = all.filter(
    (n) => !(n.id in state.dismissed) && (!n.until || new Date(n.until) > now)
  )
  let next = state
  const shown: ParsedNotice[] = []
  for (const kind of ORDER) {
    if (!loggedIn && kind !== 'outage') continue
    for (const n of live.filter((x) => x.kind === kind)) {
      if (kind === 'offer') {
        if (shown.some((x) => x.kind === 'offer')) continue
        const prev = next.offer
        const allowed =
          !prev ||
          prev.id === n.id ||
          now.getTime() - new Date(prev.shownAt).getTime() >= OFFER_GAP_DAYS * DAY_MS
        if (!allowed) continue
        if (prev?.id !== n.id) next = { ...next, offer: { id: n.id, shownAt: now.toISOString() } }
      }
      shown.push(n)
    }
  }
  return {
    notices: shown.slice(0, MAX_NOTICES).map(({ id, kind, text, link, until }) => ({
      id,
      kind,
      text,
      hasLink: link !== null,
      until
    })),
    state: next
  }
}

/** Remembers a closed notice; forgets very old ones. */
export function dismissNotice(state: NoticeState, id: string, now: Date): NoticeState {
  const dismissed: Record<string, string> = {}
  for (const [key, at] of Object.entries(state.dismissed)) {
    if (now.getTime() - new Date(at).getTime() < DISMISS_KEEP_DAYS * DAY_MS) dismissed[key] = at
  }
  dismissed[id] = now.toISOString()
  return { ...state, dismissed }
}

/** Accepts only a well-formed saved state; anything else starts fresh. */
export function readNoticeState(raw: unknown): NoticeState {
  if (!raw || typeof raw !== 'object') return EMPTY_NOTICE_STATE
  const r = raw as { dismissed?: unknown; offer?: unknown }
  const dismissed: Record<string, string> = {}
  if (r.dismissed && typeof r.dismissed === 'object') {
    for (const [k, v] of Object.entries(r.dismissed as Record<string, unknown>)) {
      if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) dismissed[k] = v
    }
  }
  const o = r.offer as { id?: unknown; shownAt?: unknown } | null | undefined
  const offer =
    o &&
    typeof o.id === 'string' &&
    typeof o.shownAt === 'string' &&
    !Number.isNaN(Date.parse(o.shownAt))
      ? { id: o.id, shownAt: o.shownAt }
      : null
  return { dismissed, offer }
}
