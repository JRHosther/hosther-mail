import { app } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImapFlow } from 'imapflow'
import type { Result } from '@shared/errors'
import type { DueReminder, FollowUp } from '@shared/ipc'
import { logger } from '../diagnostics/logger'
import { findSpecialFolder } from '../mail/imap-client'
import type { MailSession } from '../mail/mail-session'
import {
  answers,
  dueNow,
  idsIn,
  makeReminder,
  normalizeId,
  parseRemindDays,
  type Reminder
} from './reminder-rules'

const CHECK_EVERY_MS = 15 * 60_000
const LOCK_TIMEOUT = 30_000
/** Inbox messages looked at per check, newest first */
const SCAN_LIMIT = 3000
/** A reminder nobody acts on is dropped after this long (the message is old news) */
const FORGET_AFTER_MS = 30 * 24 * 3600_000

type StateFile = Record<string, Reminder[]>

function statePath(): string {
  return join(app.getPath('userData'), 'reminders.json')
}

/** What was sent, as far as the reminder needs to know. */
export interface SentInfo {
  messageId: string
  subject: string
  recipients: string[]
  remindDays: number
}

/**
 * "Przypomnij mi, jeśli nikt nie odpowie". Watches Inbox for a reply to chosen sent
 * messages while the program runs; when none came in time, asks the user once per run.
 */
export class ReplyReminders {
  private state: StateFile = {}
  private loaded: Promise<void> | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private running = false
  private again = false
  /** Already asked about in this run of the program */
  private shown = new Set<string>()

  constructor(
    private readonly mail: MailSession,
    private readonly events: { due(list: DueReminder[]): void }
  ) {
    mail.onSessionStart(() => this.start())
    mail.onLogout(() => this.stop())
  }

  private start(): void {
    this.stop()
    this.timer = setInterval(() => this.run(), CHECK_EVERY_MS)
    this.run()
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.shown.clear()
  }

  private load(): Promise<void> {
    this.loaded ??= readFile(statePath(), 'utf8')
      .then((text) => {
        const data = JSON.parse(text) as unknown
        if (data && typeof data === 'object') this.state = data as StateFile
      })
      .catch(() => undefined)
    return this.loaded
  }

  private async save(): Promise<void> {
    await writeFile(statePath(), JSON.stringify(this.state), 'utf8').catch((err) =>
      logger.warn('saving reminders failed', err)
    )
  }

  private listFor(account: string): Reminder[] {
    return (this.state[account.toLowerCase()] ??= [])
  }

  /** Called after a message went out. Never throws. */
  async add(account: string, sent: SentInfo): Promise<void> {
    const days = parseRemindDays(sent.remindDays)
    if (!days || !normalizeId(sent.messageId)) return
    await this.load()
    const r = makeReminder(sent.messageId, sent.subject, sent.recipients, days)
    const list = this.listFor(account)
    this.state[account.toLowerCase()] = [...list.filter((x) => x.messageId !== r.messageId), r]
    await this.save()
    logger.info('reply reminder set', { days })
  }

  /** When the program will remind about this sent message, or null. */
  async dueFor(
    account: string,
    messageId: string | undefined
  ): Promise<{ messageId: string; dueAt: string } | null> {
    if (!messageId) return null
    await this.load()
    const id = normalizeId(messageId)
    const r = this.listFor(account).find((x) => x.messageId === id)
    return r ? { messageId: r.messageId, dueAt: r.dueAt } : null
  }

  /** Checks now (after login, on new mail and every 15 minutes). Never throws. */
  run(): void {
    if (this.running) {
      this.again = true
      return
    }
    this.running = true
    void this.pass()
      .catch((err) => logger.warn('reply reminder check failed', err))
      .finally(() => {
        this.running = false
        if (this.again) {
          this.again = false
          this.run()
        }
      })
  }

  private async pass(): Promise<void> {
    await this.load()
    const account = this.mail.currentAccount
    if (!account || this.listFor(account.email).length === 0) return
    const res = await this.mail.withClient('reminders.check', async (client, acc) => {
      const now = new Date()
      const list = this.listFor(acc.email).filter(
        (r) => now.getTime() - new Date(r.dueAt).getTime() < FORGET_AFTER_MS
      )
      const answered = await this.answeredIds(client, acc.email, list)
      const left = list.filter((r) => !answered.has(r.messageId))
      if (left.length !== this.listFor(acc.email).length) {
        this.state[acc.email.toLowerCase()] = left
        await this.save()
        if (answered.size > 0)
          logger.info('reply arrived; reminder dropped', { count: answered.size })
      }
      return dueNow(left, now, this.shown)
    })
    if (!res.ok || res.data.length === 0) return
    for (const r of res.data) this.shown.add(r.messageId)
    this.events.due(
      res.data.map((r) => ({
        messageId: r.messageId,
        subject: r.subject,
        to: r.to,
        sentAt: r.sentAt
      }))
    )
  }

  /** Ids of watched messages that got a reply in Inbox. */
  private async answeredIds(
    client: ImapFlow,
    self: string,
    list: Reminder[]
  ): Promise<Set<string>> {
    const found = new Set<string>()
    if (list.length === 0) return found
    const oldest = new Date(Math.min(...list.map((r) => new Date(r.sentAt).getTime())))
    // SINCE has day precision in the server's time zone: start a day earlier.
    const since = new Date(oldest.getTime() - 24 * 3600_000)
    const lock = await client.getMailboxLock('INBOX', {
      readOnly: true,
      acquireTimeout: LOCK_TIMEOUT
    })
    try {
      if (!client.mailbox || client.mailbox.exists === 0) return found
      const uids = ((await client.search({ since }, { uid: true })) || [])
        .sort((a, b) => a - b)
        .slice(-SCAN_LIMIT)
      if (uids.length === 0) return found
      for await (const msg of client.fetch(
        uids.join(','),
        { uid: true, envelope: true, headers: ['references', 'auto-submitted'] },
        { uid: true }
      )) {
        const headers = parseHeaders(msg.headers?.toString('latin1') ?? '')
        const facts = {
          fromAddress: msg.envelope?.from?.[0]?.address ?? '',
          subject: msg.envelope?.subject ?? '',
          threadIds: [...idsIn(msg.envelope?.inReplyTo ?? ''), ...idsIn(headers.references ?? '')],
          autoSubmitted: headers['auto-submitted'] ?? ''
        }
        for (const r of list)
          if (!found.has(r.messageId) && answers(facts, r, self)) found.add(r.messageId)
        if (found.size === list.length) break
      }
      return found
    } finally {
      lock.release()
    }
  }

  /** "Napisz ponownie": stop watching and find the sent copy to reply to. */
  followUp(messageId: string): Promise<Result<FollowUp>> {
    return this.mail.withClient('reminders.followUp', async (client, account) => {
      await this.load()
      const id = normalizeId(messageId)
      const r = this.listFor(account.email).find((x) => x.messageId === id)
      await this.forget(account.email, id)
      const to = r?.to ?? []
      const sent = await findSpecialFolder(client, 'sent').catch(() => null)
      if (!sent || !id) return { ref: null, to }
      const lock = await client.getMailboxLock(sent, {
        readOnly: true,
        acquireTimeout: LOCK_TIMEOUT
      })
      try {
        const uids = (await client.search({ header: { 'message-id': id } }, { uid: true })) || []
        const uid = uids.length > 0 ? Math.max(...uids) : 0
        return { ref: uid ? { folder: sent, uid } : null, to }
      } finally {
        lock.release()
      }
    })
  }

  /** "Nie przypominaj". */
  async dismiss(messageId: string): Promise<Result<null>> {
    const account = this.mail.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    await this.load()
    await this.forget(account.email, normalizeId(messageId))
    return { ok: true, data: null }
  }

  private async forget(account: string, id: string): Promise<void> {
    const list = this.listFor(account)
    const left = list.filter((r) => r.messageId !== id)
    if (left.length === list.length) return
    this.state[account.toLowerCase()] = left
    await this.save()
  }
}

/** Raw header block -> lower-case name: unfolded value (first occurrence). */
export function parseHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const name = line.slice(0, i).trim().toLowerCase()
    out[name] ??= line.slice(i + 1).trim()
  }
  return out
}
