import type { ImapFlow } from 'imapflow'
import type { CleanupInfo, LargeMessage, Quota } from '@shared/ipc'
import { isScheduledFolder } from '../compose/scheduled-sender'
import { listFolders } from './imap-client'

/**
 * Mailbox space: the largest messages (to clean up) and how much space to ask
 * Hosther for. Pure helpers first, IMAP last.
 */

const GB = 1024 ** 3
const DAY_MS = 24 * 60 * 60 * 1000

/** Messages smaller than this are not worth listing for cleanup. */
export const LARGE_MESSAGE_BYTES = 512 * 1024
export const MAX_LARGE_MESSAGES = 50
/** After buying, the mailbox should be at most this full. */
const TARGET_FILL = 0.7
/** Round extra space to sizes a person would ask for. */
const GB_STEPS = [1, 2, 3, 5, 10, 15, 20, 30, 50, 75, 100]

/** One reading of the mailbox size per day, to estimate how fast it grows. */
export interface QuotaSample {
  /** YYYY-MM-DD (local) */
  day: string
  used: number
}

/** Keeps one sample per day (the latest), at most HISTORY_DAYS days back. */
export const HISTORY_DAYS = 200

function dayOf(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function dayTime(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!).getTime()
}

export function addQuotaSample(list: QuotaSample[], used: number, now: Date): QuotaSample[] {
  const today = dayOf(now)
  const oldest = now.getTime() - HISTORY_DAYS * DAY_MS
  const kept = list.filter((s) => s.day !== today && dayTime(s.day) >= oldest)
  return [...kept, { day: today, used }].sort((a, b) => a.day.localeCompare(b.day))
}

/**
 * Bytes per day the mailbox grew over the last half year; null until there are
 * at least two weeks of readings. Never negative (cleaning up is not "growth").
 */
export function growthPerDay(list: QuotaSample[], now: Date): number | null {
  const from = now.getTime() - 180 * DAY_MS
  const recent = list.filter((s) => dayTime(s.day) >= from)
  if (recent.length < 2) return null
  const first = recent[0]!
  const last = recent[recent.length - 1]!
  const days = (dayTime(last.day) - dayTime(first.day)) / DAY_MS
  if (days < 14) return null
  return Math.max(0, (last.used - first.used) / days)
}

/**
 * Extra GB to ask for: enough that the mailbox is at most 70% full afterwards and,
 * when its growth is known, lasts a year at that pace. Rounded up to a plain size.
 */
export function suggestExtraGb(quota: Quota, growth: number | null): number | null {
  if (!quota.limit) return null
  const need = Math.max(quota.used / TARGET_FILL, quota.used + (growth ?? 0) * 365)
  const extra = (need - quota.limit) / GB
  const step = GB_STEPS.find((s) => s >= extra)
  return step ?? Math.ceil(extra / 50) * 50
}

/** "1 GB", "1,5 GB", "750 MB" — for the message text. */
export function formatBytes(bytes: number): string {
  if (bytes >= GB) {
    const v = Math.round((bytes / GB) * 10) / 10
    return `${String(v).replace('.', ',')} GB`
  }
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`
}

/** The ready-to-send request to Hosther; the customer reads, edits and sends it. */
export function storageRequestText(
  email: string,
  quota: Quota,
  extraGb: number,
  growth: number | null
): { subject: string; html: string } {
  const limit = quota.limit ?? 0
  const percent = limit ? Math.round((quota.used / limit) * 100) : 0
  const lines = [
    'Dzień dobry,',
    `proszę o zwiększenie miejsca w mojej skrzynce ${email}.`,
    `Teraz zajęte jest ${formatBytes(quota.used)} z ${formatBytes(limit)} (${percent}%).`
  ]
  if (growth !== null && growth > 0) {
    lines.push(`Skrzynka rośnie średnio o ok. ${formatBytes(growth * 30)} miesięcznie.`)
  }
  lines.push(
    `Proszę o dodanie ${extraGb} GB (razem ${formatBytes(limit + extraGb * GB)}).`,
    'Przed zmianą proszę o informację o koszcie.',
    'Pozdrawiam'
  )
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return {
    subject: `Więcej miejsca w skrzynce ${email}`,
    html: lines.map((l) => `<p>${esc(l)}</p>`).join('')
  }
}

/** The largest first, at most MAX_LARGE_MESSAGES. */
export function pickLargest(list: LargeMessage[]): LargeMessage[] {
  return [...list].sort((a, b) => b.size - a.size).slice(0, MAX_LARGE_MESSAGES)
}

const LOCK_TIMEOUT = 30_000

async function folderSize(client: ImapFlow, path: string): Promise<number> {
  const lock = await client.getMailboxLock(path, { readOnly: true, acquireTimeout: LOCK_TIMEOUT })
  try {
    if (!client.mailbox || client.mailbox.exists === 0) return 0
    let total = 0
    for await (const msg of client.fetch('1:*', { size: true })) total += msg.size ?? 0
    return total
  } finally {
    lock.release()
  }
}

/**
 * The largest messages in every folder except Trash, Spam (they are emptied as a
 * whole) and "Zaplanowane" (removing one would cancel sending). Folders are opened
 * read-only: looking changes nothing.
 */
export async function findLargest(client: ImapFlow): Promise<CleanupInfo> {
  const folders = await listFolders(client)
  const prefix = client.namespace?.prefix ?? ''
  const found: LargeMessage[] = []
  let trash: CleanupInfo['trash'] = null
  let junk: CleanupInfo['junk'] = null
  for (const f of folders) {
    if (f.special === 'trash') {
      trash = { path: f.path, size: await folderSize(client, f.path) }
      continue
    }
    if (f.special === 'junk') {
      junk = { path: f.path, size: await folderSize(client, f.path) }
      continue
    }
    if (isScheduledFolder(f.path, prefix)) continue
    const lock = await client.getMailboxLock(f.path, {
      readOnly: true,
      acquireTimeout: LOCK_TIMEOUT
    })
    try {
      if (!client.mailbox || client.mailbox.exists === 0) continue
      const uids = (await client.search({ larger: LARGE_MESSAGE_BYTES }, { uid: true })) || []
      if (uids.length === 0) continue
      for await (const msg of client.fetch(
        uids.join(','),
        { uid: true, envelope: true, size: true, internalDate: true },
        { uid: true }
      )) {
        const from = msg.envelope?.from?.[0]
        const date = msg.envelope?.date ?? msg.internalDate
        found.push({
          folder: f.path,
          folderName: f.name,
          uid: msg.uid,
          size: msg.size ?? 0,
          fromName: from?.name ?? '',
          fromAddress: from?.address ?? '',
          subject: msg.envelope?.subject ?? '',
          date: date ? new Date(date).toISOString() : ''
        })
      }
      // Keep memory small in huge mailboxes.
      found.splice(0, found.length, ...pickLargest(found))
    } finally {
      lock.release()
    }
  }
  return { messages: pickLargest(found), trash, junk }
}
