import type { ImapFlow } from 'imapflow'
import { net } from 'electron'
import type { Result } from '@shared/errors'
import type { MessageRef, ScheduledInfo } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { mapSmtpError } from '../../errors/map-smtp-error'
import { logger } from '../diagnostics/logger'
import { addFlags, appendMessage, fetchMessageSource, findSpecialFolder } from '../mail/imap-client'
import type { ActiveAccount, MailSession } from '../mail/mail-session'
import { moveMessages } from '../mail/organize'
import { envelopeRecipients } from './mime'
import { parseSendAt, rewriteHeaders, SEND_AT_HEADER } from './scheduled-mime'
import { sendRaw } from './smtp'
import { parseRemindDays, REMIND_HEADER } from './reminder-rules'
import type { SentInfo } from './reply-reminders'
import { FILE_LINKS_HEADER, parseFileLinksHeader } from './file-links-html'

export const SCHEDULED_FOLDER = 'Zaplanowane'
const TICK_MS = 30_000
/** Later than this after its time, a message is not sent without asking. */
export const MISSED_AFTER_MS = 10 * 60_000
const LOCK_TIMEOUT = 30_000

export interface ScheduledEvents {
  missed(list: ScheduledInfo[]): void
  sent(subject: string): void
  failed(subject: string): void
}

interface Waiting extends ScheduledInfo {
  due: Date
}

/** True for the program's "Zaplanowane" folder at the top level. */
export function isScheduledFolder(path: string, prefix = ''): boolean {
  const rel = prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path
  return rel.toLocaleLowerCase('pl') === SCHEDULED_FOLDER.toLocaleLowerCase('pl')
}

/** Which waiting messages go out now, and which are too late to send without asking. */
export function splitDue(
  list: Waiting[],
  now: Date,
  alreadyAsked: Set<number>
): { send: Waiting[]; ask: Waiting[] } {
  const send: Waiting[] = []
  const ask: Waiting[] = []
  for (const w of list) {
    const late = now.getTime() - w.due.getTime()
    if (late < 0 || alreadyAsked.has(w.uid)) continue
    if (late > MISSED_AFTER_MS) ask.push(w)
    else send.push(w)
  }
  return { send, ask }
}

/**
 * Sends messages from "Zaplanowane" when their time comes. Works only while the
 * program runs; a message whose time passed long ago (computer off) is not sent
 * without the user's answer.
 */
export class ScheduledSender {
  private timer: NodeJS.Timeout | null = null
  private ticking = false
  /** Late messages already asked about, per mailbox */
  private asked = new Map<string, Set<number>>()
  private waitingBy = new Map<string, number>()

  /** How many messages wait in all mailboxes (for the warning when closing the window) */
  get waiting(): number {
    let n = 0
    for (const v of this.waitingBy.values()) n += v
    return n
  }
  /** Called after a message went out (e.g. to set its reply reminder). */
  onDelivered: (account: string, sent: SentInfo) => Promise<void> = async () => undefined
  /** Called with the ids of large-file links in a message that went out (M19). */
  onLinksSent: (account: string, ids: string[]) => Promise<void> = async () => undefined

  constructor(
    private readonly mail: MailSession,
    private readonly events: ScheduledEvents,
    private readonly onSent: (account: string, recipients: string[]) => Promise<void> = async () =>
      undefined
  ) {
    // Runs while any mailbox is logged in; a switch only checks again at once.
    mail.onSessionStart(() => this.start())
    mail.onLogout(() => {
      if (!mail.hasAccounts) this.stop()
    })
  }

  start(): void {
    this.timer ??= setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.asked.clear()
    this.waitingBy.clear()
  }

  private askedFor(email: string): Set<number> {
    const key = email.toLowerCase()
    let set = this.asked.get(key)
    if (!set) this.asked.set(key, (set = new Set()))
    return set
  }

  tick(): void {
    if (this.ticking) return
    this.ticking = true
    void this.pass()
      .catch((err) => logger.warn('scheduled sending failed', err))
      .finally(() => {
        this.ticking = false
      })
  }

  /** Every mailbox of the program: messages go out also from the ones not shown. */
  private async pass(): Promise<void> {
    const emails = this.mail.accountEmails
    const shown = this.mail.currentAccount?.email
    for (const email of emails) await this.passFor(email, email === shown)
    const kept = new Set(emails.map((e) => e.toLowerCase()))
    for (const key of this.waitingBy.keys()) if (!kept.has(key)) this.waitingBy.delete(key)
  }

  private async passFor(email: string, shown: boolean): Promise<void> {
    const key = email.toLowerCase()
    const res = await this.mail.withAccount(email, 'scheduled.check', async (client) => {
      const path = await this.folderPath(client)
      if (!path) return { path: null, list: [] as Waiting[] }
      return { path, list: await this.listWaiting(client, path) }
    })
    if (!res.ok) return
    const { path, list } = res.data
    this.waitingBy.set(key, list.length)
    if (!path) return
    const asked = this.askedFor(email)
    const { send, ask } = splitDue(list, new Date(), asked)
    // A late message is asked about only on screen: other mailboxes wait until shown.
    if (shown && ask.length > 0) {
      for (const w of ask) asked.add(w.uid)
      this.events.missed(ask.map(({ due: _due, ...info }) => info))
    }
    for (const w of send) {
      await this.sendFrom(email, { folder: path, uid: w.uid }).catch(() => undefined)
    }
  }

  private async folderPath(client: ImapFlow): Promise<string | null> {
    const prefix = client.namespace?.prefix ?? ''
    const list = await client.list()
    return list.find((f) => isScheduledFolder(f.path, prefix))?.path ?? null
  }

  private async listWaiting(client: ImapFlow, path: string): Promise<Waiting[]> {
    const lock = await client.getMailboxLock(path, { readOnly: true, acquireTimeout: LOCK_TIMEOUT })
    try {
      if (!client.mailbox || client.mailbox.exists === 0) return []
      const out: Waiting[] = []
      for await (const msg of client.fetch(
        '1:*',
        { uid: true, envelope: true, headers: [SEND_AT_HEADER.toLowerCase()] },
        {}
      )) {
        const header = msg.headers ? msg.headers.toString('utf8') : ''
        const due = parseSendAt(header.replace(/^[^:]*:/, '').trim())
        if (!due) continue
        out.push({
          folder: path,
          uid: msg.uid,
          subject: msg.envelope?.subject ?? '',
          to: (msg.envelope?.to ?? []).map((a) => a.address ?? '').filter(Boolean),
          sendAt: due.toISOString(),
          due
        })
      }
      return out
    } finally {
      lock.release()
    }
  }

  /** Sends one waiting message now ("Wyślij teraz", or its time came). */
  send(ref: MessageRef): Promise<Result<null>> {
    const shown = this.mail.currentAccount
    if (!shown) return Promise.resolve({ ok: false, code: 'NOT_LOGGED_IN' })
    return this.sendFrom(shown.email, ref)
  }

  private sendFrom(email: string, ref: MessageRef): Promise<Result<null>> {
    return this.mail.withAccount(email, 'scheduled.send', async (client, account) => {
      const prefix = client.namespace?.prefix ?? ''
      if (!isScheduledFolder(ref.folder, prefix)) throw new AppError('MESSAGE_NOT_FOUND')
      await this.sendOne(client, account, ref)
      this.askedFor(account.email).delete(ref.uid)
      return null
    })
  }

  private async sendOne(client: ImapFlow, account: ActiveAccount, ref: MessageRef): Promise<void> {
    const { source } = await fetchMessageSource(client, ref.folder, ref.uid)
    const { simpleParser } = await import('mailparser')
    const mail = await simpleParser(source)
    const list = (v: typeof mail.to) =>
      (Array.isArray(v) ? v : v ? [v] : []).flatMap((o) => o.value.map((a) => a.address ?? ''))
    const recipients = envelopeRecipients({
      to: list(mail.to),
      cc: list(mail.cc),
      bcc: list(mail.bcc)
    })
    const subject = mail.subject ?? ''
    if (recipients.length === 0) throw new AppError('NO_RECIPIENTS')
    const header = (name: string) => {
      const v = mail.headers.get(name)
      return typeof v === 'string' ? v.trim() : ''
    }

    // Taken out of the folder first: two computers never send the same message twice.
    if (!client.capabilities.has('UIDPLUS')) throw new AppError('MOVE_NOT_SUPPORTED')
    const lock = await client.getMailboxLock(ref.folder, { acquireTimeout: LOCK_TIMEOUT })
    try {
      await client.messageDelete(String(ref.uid), { uid: true })
    } finally {
      lock.release()
    }
    this.mail.notifyChangedFor(account.email, ref.folder)

    const now = new Date()
    try {
      await sendRaw(
        account.server,
        { user: account.email, pass: account.password },
        { from: account.email, to: recipients },
        rewriteHeaders(source, now, false)
      )
    } catch (err) {
      // Put it back so nothing is lost; the user decides what next.
      await appendMessage(client, ref.folder, source, ['\\Seen']).catch((e) =>
        logger.error('scheduled message could not be put back', e)
      )
      this.mail.notifyChangedFor(account.email, ref.folder)
      const code = mapSmtpError(err, net.isOnline())
      logger.warn('scheduled send failed', { code }, err)
      this.events.failed(subject)
      throw new AppError(code)
    }
    logger.info('scheduled message sent', { recipients: recipients.length })
    this.events.sent(subject)

    // Out. The rest is best effort.
    await this.onSent(account.email, recipients).catch(() => undefined)
    await this.onDelivered(account.email, {
      messageId: mail.messageId ?? '',
      subject,
      recipients,
      remindDays: parseRemindDays(header(REMIND_HEADER.toLowerCase()))
    }).catch(() => undefined)
    const linkIds = parseFileLinksHeader(header(FILE_LINKS_HEADER.toLowerCase()))
    if (linkIds.length) await this.onLinksSent(account.email, linkIds).catch(() => undefined)
    const sent = await findSpecialFolder(client, 'sent').catch(() => null)
    if (sent) {
      await appendMessage(client, sent, rewriteHeaders(source, now, true), ['\\Seen'])
        .then(() => this.mail.notifyChangedFor(account.email, sent))
        .catch((err) => logger.warn('saving sent copy failed', err))
    }
    const replyFolder = header('x-hosther-reply-folder')
    const replyUid = Number(header('x-hosther-reply-uid'))
    if (replyFolder && Number.isInteger(replyUid) && replyUid > 0) {
      const flag = header('x-hosther-mode') === 'forward' ? '$Forwarded' : '\\Answered'
      await addFlags(client, decodeURIComponent(replyFolder), replyUid, [flag]).catch(
        () => undefined
      )
    }
  }

  /** "Anuluj wysyłkę": the message goes to Drafts, where it can be edited and sent. */
  cancel(ref: MessageRef): Promise<Result<null>> {
    return this.mail.withClient('scheduled.cancel', async (client, account) => {
      const prefix = client.namespace?.prefix ?? ''
      if (!isScheduledFolder(ref.folder, prefix)) throw new AppError('MESSAGE_NOT_FOUND')
      const drafts = await findSpecialFolder(client, 'drafts')
      if (!drafts) throw new AppError('FOLDER_NOT_FOUND')
      await moveMessages(client, ref.folder, [ref.uid], drafts)
      this.askedFor(account.email).delete(ref.uid)
      this.mail.notifyChangedFor(account.email, ref.folder)
      this.mail.notifyChangedFor(account.email, drafts)
      const key = account.email.toLowerCase()
      this.waitingBy.set(key, Math.max(0, (this.waitingBy.get(key) ?? 1) - 1))
      return null
    })
  }
}
