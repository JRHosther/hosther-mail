import { dialog, net, type BrowserWindow } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { ImapFlow } from 'imapflow'
import type { AddressObject, ParsedMail } from 'mailparser'
import type { Result } from '@shared/errors'
import {
  LINK_DAYS,
  MAX_LINK_FILE_BYTES,
  MAX_SEND_BYTES,
  MESSAGE_SCHEME,
  type LinkState,
  SUPPORT_EMAIL,
  type Address,
  type ComposeAttachment,
  type ComposeFields,
  type ComposeInit,
  type ComposeMode,
  type ComposeStartRequest,
  type DraftSaveResult,
  type MessageRef,
  type RecoveredDraft,
  type SendResult
} from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { mapSmtpError } from '../../errors/map-smtp-error'
import { logger } from '../diagnostics/logger'
import { safeFilename } from '../mail/filename'
import {
  addFlags,
  appendMessage,
  deleteDraftVersion,
  fetchMessageSource,
  findSpecialFolder
} from '../mail/imap-client'
import type { MessageCache } from '../mail/message-cache'
import type { ActiveAccount, MailSession } from '../mail/mail-session'
import { fontStack, type FontChoice } from '@shared/fonts'
import { getSettings } from '../settings'
import { getQuota } from '../mail/organize'
import { quotaGrowth } from '../mail/quota-history'
import { storageRequestText, suggestExtraGb } from '../mail/storage'
import { migrationRequestText } from '../mail/migration'
import * as backup from './draft-backup'
import { buildMime, envelopeRecipients, newMessageId, type OutgoingMessage } from './mime'
import {
  FONT_CLASS,
  htmlToText,
  sanitizeOutgoingHtml,
  SIGNATURE_CLASS,
  splitQuote
} from './outgoing-html'
import {
  buildQuote,
  forwardSubject,
  replyRecipients,
  replySubject,
  threadHeaders,
  type OriginalMessage
} from './reply'
import { sendRaw } from './smtp'
import { ensureFolder } from '../mail/organize'
import { SEND_AT_HEADER, validSendAt } from './scheduled-mime'
import { SCHEDULED_FOLDER } from './scheduled-sender'
import { parseRemindDays, REMIND_HEADER } from './reminder-rules'
import type { SentInfo } from './reply-reminders'
import { noteError } from '../diagnostics/recent-errors'
import { countFeature } from '../stats/usage'
import type { HostherApiClient } from '../hosther-api/client'
import { uploadLinkFile, type SentLinks, type UploadedLink } from './file-links'
import { FILE_LINKS_HEADER, fileLinksBlock, parseFileLinksHeader } from './file-links-html'

const SERVER_SYNC_INTERVAL_MS = 30_000
/** base64 grows attachments by about a third; keep room for headers and body. */
const ENCODING_OVERHEAD = 1.37
const BODY_RESERVE = 512 * 1024

interface StoredAttachment {
  id: number
  filename: string
  contentType?: string
  content: Buffer
}

/** A file too large to attach, going as a link (M19). */
interface LinkFile {
  id: number
  filename: string
  size: number
  /** Where to read it from (the user's file or a template's kept copy) */
  path: string | null
  state: LinkState
  remote: UploadedLink | null
  abort: AbortController | null
  /** Settles when the upload ends (any way) */
  done: Promise<void> | null
}

/** A message with links can wait at most this long (files left unsent go after 7 days). */
const MAX_LINK_SCHEDULE_MS = 6 * 24 * 60 * 60_000

/** At most this many links in one message (they also travel in one header). */
const MAX_LINKS = 15

interface ServerDraft {
  folder: string
  uid: number
  uidValidity: string | null
  /** The draft the user opened from the Drafts folder (may lack our header). */
  openedByUser: boolean
}

interface ComposeSession {
  id: string
  account: string
  mode: ComposeMode
  draftId: string
  original: { folder: string; uid: number; messageId?: string; references: string[] } | null
  quoteHtml: string | null
  quoteUrl: string | null
  signatureHtml: string | null
  signatureUrl: string | null
  attachments: Map<number, StoredAttachment>
  links: Map<number, LinkFile>
  nextAttachmentId: number
  fields: ComposeFields
  serverDraft: ServerDraft | null
  lastSyncedHash: string | null
  lastSyncAt: number
  syncTimer: NodeJS.Timeout | null
  /** Serializes operations on one session (save, send, discard). */
  queue: Promise<unknown>
  closed: boolean
}

const EMPTY_FIELDS: ComposeFields = {
  to: [],
  cc: [],
  bcc: [],
  subject: '',
  html: '<p></p>',
  includeSignature: true,
  remindDays: 0
}

export const SUPPORT_SUBJECT = 'Pomoc: Hosther Mail'

/** Everything about writing and sending messages. Main process only. */
export class ComposeService {
  private sessions = new Map<string, ComposeSession>()

  constructor(
    private readonly mail: MailSession,
    private readonly cache: MessageCache,
    /** Called after a successful send, e.g. to collect recipient addresses. */
    private readonly onSent: (account: string, recipients: string[]) => Promise<void> = async () =>
      undefined
  ) {
    mail.onLogout(() => this.reset())
  }

  /** Called after a message went out (e.g. to set its reply reminder). */
  onDelivered: (account: string, sent: SentInfo) => Promise<void> = async () => undefined

  /** Large files as links (M19); null: too large files are refused as before. */
  files: { api: HostherApiClient; sent: SentLinks } | null = null
  /** Upload progress and results, pushed to the window. */
  onAttachmentsChanged: (composeId: string, list: ComposeAttachment[]) => void = () => undefined

  // ---- starting --------------------------------------------------------------

  start(req: ComposeStartRequest): Promise<Result<ComposeInit>> {
    return this.mail.withClient('compose.start', async (client, account) => {
      const settings = await getSettings(account.email)
      const session = this.newSession(account, req.mode)
      // The signature is shown below the editor and appended at send time.
      session.signatureHtml = settings.signatureHtml || null

      if (req.mode === 'new') {
        session.fields = { ...EMPTY_FIELDS, to: req.to ?? [] }
        return this.toInit(session)
      }

      const mail = await this.mail.getOrFetch(client, req.ref)
      const orig = toOriginal(mail)
      const quoteSource = await sanitizeOutgoingHtml(orig.html, domainOf(account.email), {
        images: 'keep'
      })
      session.quoteHtml = buildQuote(req.mode, orig, quoteSource.html)
      session.original = {
        folder: req.ref.folder,
        uid: req.ref.uid,
        messageId: orig.messageId,
        references: orig.references
      }

      if (req.mode === 'forward') {
        session.fields = {
          ...EMPTY_FIELDS,
          subject: forwardSubject(orig.subject)
        }
        for (const a of mail.attachments) {
          if (a.related) continue
          this.addBuffer(session, safeFilename(a.filename), a.contentType, a.content)
        }
      } else {
        const { to, cc } = replyRecipients(orig, account.email, req.mode === 'replyAll')
        session.fields = {
          ...EMPTY_FIELDS,
          to,
          cc,
          subject: replySubject(orig.subject)
        }
      }
      return this.toInit(session)
    })
  }

  /**
   * A new message to Hosther support with the diagnostics report attached. Needs no
   * server round trip, so it opens even when the IMAP connection is shaky.
   */
  async startSupport(report: { filename: string; text: string }): Promise<Result<ComposeInit>> {
    const account = this.mail.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const settings = await getSettings(account.email)
    const session = this.newSession(account, 'new')
    session.signatureHtml = settings.signatureHtml || null
    session.fields = { ...EMPTY_FIELDS, to: [SUPPORT_EMAIL], subject: SUPPORT_SUBJECT }
    this.addBuffer(session, report.filename, 'text/plain; charset=utf-8', Buffer.from(report.text))
    return { ok: true, data: await this.toInit(session) }
  }

  /**
   * "Dokup miejsce": a ready request to Hosther for more mailbox space, with the
   * suggested size worked out from the current usage and how fast it grows. Only
   * opened in the composer — the customer reads it and decides whether to send.
   */
  async startStorageRequest(): Promise<Result<ComposeInit>> {
    const res = await this.mail.withClient('compose.storageRequest', (c) => getQuota(c))
    if (!res.ok) return res
    const account = this.mail.currentAccount
    const quota = res.data
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const growth = await quotaGrowth(account.email)
    const extra = quota ? suggestExtraGb(quota, growth) : null
    if (!quota || extra === null) return { ok: false, code: 'QUOTA_UNKNOWN' }
    const text = storageRequestText(account.email, quota, extra, growth)
    const settings = await getSettings(account.email)
    const session = this.newSession(account, 'new')
    session.signatureHtml = settings.signatureHtml || null
    session.fields = {
      ...EMPTY_FIELDS,
      to: [SUPPORT_EMAIL],
      subject: text.subject,
      html: text.html
    }
    logger.info('storage request prepared', { extraGb: extra, growthKnown: growth !== null })
    return { ok: true, data: await this.toInit(session) }
  }

  /**
   * "Przenieś pocztę z innej skrzynki" (M17): a ready request to Hosther with fields to fill
   * in. Needs no server round trip. Only opened in the composer — the customer decides.
   */
  async startMigrationRequest(): Promise<Result<ComposeInit>> {
    const account = this.mail.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const text = migrationRequestText(account.email)
    const settings = await getSettings(account.email)
    const session = this.newSession(account, 'new')
    session.signatureHtml = settings.signatureHtml || null
    session.fields = {
      ...EMPTY_FIELDS,
      to: [SUPPORT_EMAIL],
      subject: text.subject,
      html: text.html
    }
    logger.info('migration request prepared')
    return { ok: true, data: await this.toInit(session) }
  }

  /**
   * "Od:": the new message goes out from another mailbox of the program — sent with
   * its login, saved in its Sent and Drafts, with its signature. Not for replies.
   */
  setFrom(composeId: string, email: string): Promise<Result<ComposeInit>> {
    const s = this.sessions.get(composeId)
    if (!s || s.closed) return Promise.resolve({ ok: false, code: 'COMPOSE_EXPIRED' })
    const target = this.mail.accountEmails.find((e) => e.toLowerCase() === email.toLowerCase())
    if (!target || s.original) return Promise.resolve({ ok: false, code: 'UNKNOWN' })
    const run = s.queue.then(async (): Promise<Result<ComposeInit>> => {
      if (s.closed) return { ok: false, code: 'COMPOSE_EXPIRED' }
      if (target !== s.account) {
        const before = s.account
        const draft = s.serverDraft
        s.account = target
        s.serverDraft = null
        s.lastSyncedHash = null
        s.signatureHtml = (await getSettings(target)).signatureHtml || null
        s.signatureUrl = null
        // The copy saved in the other mailbox's Drafts goes; the next save lands in this one.
        if (draft) {
          const res = await this.mail.withAccount(before, 'compose.setFrom', (c) =>
            deleteDraftVersion(c, draft, s.draftId, draft.openedByUser)
          )
          if (res.ok) this.mail.notifyChangedFor(before, draft.folder)
        }
        await this.writeBackup(s)
        logger.info('sender changed')
      }
      return { ok: true, data: await this.toInit(s) }
    })
    s.queue = run.catch(() => undefined)
    return run
  }

  /** Opens a message from the Drafts folder for editing. */
  openDraft(ref: MessageRef): Promise<Result<ComposeInit>> {
    return this.mail.withClient('compose.openDraft', async (client, account) => {
      // Always fresh from the server: the draft may have been edited elsewhere.
      const { source, uidValidity } = await fetchMessageSource(client, ref.folder, ref.uid)
      const { simpleParser } = await import('mailparser')
      const mail = await simpleParser(source)

      const header = (name: string) => {
        const v = mail.headers.get(name)
        return typeof v === 'string' ? v.trim() : ''
      }
      const modeHeader = header('x-hosther-mode')
      const mode: ComposeMode = ['reply', 'replyAll', 'forward'].includes(modeHeader)
        ? (modeHeader as ComposeMode)
        : 'new'
      const session = this.newSession(account, mode)
      const ourId = header('x-hosther-draft-id')
      if (/^[a-f0-9-]{36}$/.test(ourId)) session.draftId = ourId

      const replyFolder = header('x-hosther-reply-folder')
      const replyUid = Number(header('x-hosther-reply-uid'))
      if (replyFolder && Number.isInteger(replyUid) && replyUid > 0) {
        session.original = {
          folder: decodeURIComponent(replyFolder),
          uid: replyUid,
          messageId: mail.inReplyTo,
          references: toList(mail.references).filter((r) => r !== mail.inReplyTo)
        }
      }

      const { body, quote, signature } = await splitQuote(mail.html || mail.textAsHtml || '')
      session.quoteHtml = quote
      // Keep the draft's own signature; if it was removed, offer the current one (unticked).
      session.signatureHtml =
        signature ?? ((await getSettings(account.email)).signatureHtml || null)
      session.fields = {
        to: addressList(mail.to),
        cc: addressList(mail.cc),
        bcc: addressList(mail.bcc),
        subject: mail.subject ?? '',
        html: body || '<p></p>',
        includeSignature: signature !== null,
        remindDays: parseRemindDays(header(REMIND_HEADER.toLowerCase()))
      }
      for (const a of mail.attachments) {
        if (a.related) continue
        this.addBuffer(session, safeFilename(a.filename), a.contentType, a.content)
      }
      await this.restoreLinks(
        session,
        parseFileLinksHeader(header(FILE_LINKS_HEADER.toLowerCase()))
      )
      session.serverDraft = { folder: ref.folder, uid: ref.uid, uidValidity, openedByUser: true }
      session.lastSyncedHash = hashOf(session)
      session.lastSyncAt = Date.now()
      return this.toInit(session)
    })
  }

  /** Links of a reopened draft, as the server still has them. */
  private async restoreLinks(s: ComposeSession, ids: string[]): Promise<void> {
    const who = this.mail.credentialsFor(s.account)
    if (!ids.length || !who || !this.files) return
    const res = await this.files.api.filesList(who.email, who.password)
    if (!res.ok) {
      logger.warn('draft links not restored', { code: res.code })
      return
    }
    for (const id of ids.slice(0, MAX_LINKS)) {
      const f = res.data.find((x) => x.id === id)
      if (!f) continue
      const localId = s.nextAttachmentId++
      s.links.set(localId, {
        id: localId,
        filename: f.filename,
        size: f.size,
        path: null,
        state: { status: 'ready', progress: 1 },
        remote: { id: f.id, url: `${this.files.api.fileLinkPrefix}${f.id}` },
        abort: null,
        done: null
      })
    }
  }

  // ---- attachments -----------------------------------------------------------

  async addFiles(
    composeId: string,
    win: BrowserWindow | null
  ): Promise<Result<ComposeAttachment[]>> {
    const options: Electron.OpenDialogOptions = {
      title: 'Dołącz pliki',
      properties: ['openFile', 'multiSelections']
    }
    const choice = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (choice.canceled) {
      const s = this.sessions.get(composeId)
      return s ? { ok: true, data: listAttachments(s) } : { ok: false, code: 'COMPOSE_EXPIRED' }
    }
    return this.addPaths(composeId, choice.filePaths)
  }

  addPaths(composeId: string, paths: string[]): Promise<Result<ComposeAttachment[]>> {
    return this.withSession(composeId, 'compose.addPaths', async (s) => {
      for (const path of paths) {
        let size: number
        try {
          const info = await stat(path)
          if (!info.isFile()) throw new AppError('ATTACHMENT_READ_FAILED')
          size = info.size
        } catch (err) {
          if (err instanceof AppError) throw err
          throw new AppError('ATTACHMENT_READ_FAILED')
        }
        if (estimatedSize(s) + size * ENCODING_OVERHEAD > MAX_SEND_BYTES) {
          if (!this.files) throw new AppError('ATTACHMENT_TOO_LARGE')
          if (size > MAX_LINK_FILE_BYTES) throw new AppError('LINK_FILE_TOO_LARGE')
          if (s.links.size >= MAX_LINKS) throw new AppError('ATTACHMENT_TOO_LARGE')
          const id = s.nextAttachmentId++
          s.links.set(id, {
            id,
            filename: safeFilename(basename(path)),
            size,
            path,
            state: { status: 'ask', progress: 0 },
            remote: null,
            abort: null,
            done: null
          })
          continue
        }
        let content: Buffer
        try {
          content = await readFile(path)
        } catch {
          throw new AppError('ATTACHMENT_READ_FAILED')
        }
        const att = this.addBuffer(s, safeFilename(basename(path)), undefined, content)
        await backup
          .writeAttachment(s.id, att.id, content)
          .catch((err) => logger.warn('attachment backup failed', err))
      }
      await this.writeBackup(s)
      return listAttachments(s)
    })
  }

  /** "Wyślij jako link" (or "Spróbuj ponownie"): uploads the file in the background. */
  confirmLink(composeId: string, id: number): Promise<Result<ComposeAttachment[]>> {
    const s = this.sessions.get(composeId)
    if (!s || s.closed) return Promise.resolve({ ok: false, code: 'COMPOSE_EXPIRED' })
    const link = s.links.get(id)
    if (link && (link.state.status === 'ask' || link.state.status === 'failed')) {
      this.startUpload(s, link)
    }
    return Promise.resolve({ ok: true, data: listAttachments(s) })
  }

  private startUpload(s: ComposeSession, link: LinkFile): void {
    const files = this.files
    const who = this.mail.credentialsFor(s.account)
    if (!files || !who || !link.path) {
      link.state = { status: 'failed', progress: 0, code: 'LINK_UPLOAD_FAILED' }
      return
    }
    const abort = new AbortController()
    link.abort = abort
    link.state = { status: 'uploading', progress: 0 }
    let lastPush = 0
    const push = (force = false) => {
      const t = Date.now()
      if (!force && t - lastPush < 300) return
      lastPush = t
      if (!s.closed) this.onAttachmentsChanged(s.id, listAttachments(s))
    }
    const path = link.path
    link.done = uploadLinkFile(
      files.api,
      who,
      { path, filename: link.filename, size: link.size },
      (received) => {
        link.state = { status: 'uploading', progress: link.size ? received / link.size : 1 }
        push()
      },
      abort.signal
    ).then((res) => {
      link.abort = null
      if (res.ok) {
        link.remote = res.data
        link.state = { status: 'ready', progress: 1 }
      } else if (res.code !== 'CANCELLED') {
        link.state = { status: 'failed', progress: 0, code: res.code }
        noteError('fileLink', res.code)
      }
      push(true)
      if (!s.closed) this.scheduleSync(s)
    })
  }

  /** Stops an upload and removes the file from the server (best effort). */
  private dropLink(s: ComposeSession, link: LinkFile): void {
    s.links.delete(link.id)
    link.abort?.abort()
    const remote = link.remote
    const who = this.mail.credentialsFor(s.account)
    if (remote && who && this.files) {
      void this.files.api.fileRemove(who.email, who.password, remote.id).catch(() => undefined)
    }
  }

  /** Waits for uploads in progress; the error of the first link that did not make it. */
  private async linksReady(s: ComposeSession): Promise<Result<null>> {
    await Promise.all([...s.links.values()].map((l) => l.done ?? Promise.resolve()))
    for (const l of s.links.values()) {
      if (l.state.status !== 'ready' || !l.remote) {
        return { ok: false, code: l.state.code ?? 'LINK_UPLOAD_FAILED' }
      }
    }
    return { ok: true, data: null }
  }

  removeAttachment(composeId: string, id: number): Promise<Result<ComposeAttachment[]>> {
    const open = this.sessions.get(composeId)
    const link = open?.links.get(id)
    if (open && link) {
      this.dropLink(open, link)
      this.scheduleSync(open)
      return Promise.resolve({ ok: true, data: listAttachments(open) })
    }
    return this.withSession(composeId, 'compose.removeAttachment', async (s) => {
      s.attachments.delete(id)
      await backup.removeAttachment(s.id, id)
      await this.writeBackup(s)
      return listAttachments(s)
    })
  }

  // ---- drafts ------------------------------------------------------------------

  saveDraft(
    composeId: string,
    fields: ComposeFields,
    force: boolean
  ): Promise<Result<DraftSaveResult>> {
    return this.withSession(composeId, 'compose.saveDraft', async (s) => {
      s.fields = fields
      await this.writeBackup(s)
      const due = Date.now() - s.lastSyncAt >= SERVER_SYNC_INTERVAL_MS
      let onServer = s.lastSyncedHash === hashOf(s)
      if (!onServer && (force || due)) {
        onServer = await this.syncToServer(s)
      } else if (!onServer) {
        this.scheduleSync(s)
      }
      return { savedAt: new Date().toISOString(), onServer }
    })
  }

  async discard(composeId: string): Promise<Result<null>> {
    const s = this.sessions.get(composeId)
    if (!s) return { ok: true, data: null }
    // Wait for a save in progress, then close locally first: discarding must work offline too.
    await s.queue
    this.close(s)
    for (const link of s.links.values()) this.dropLink(s, link) // deleting the current entry is safe
    await backup.removeBackup(s.id).catch((err) => logger.warn('removing backup failed', err))
    const draft = s.serverDraft
    if (draft) {
      const res = await this.mail.withAccount(s.account, 'compose.discard', (c) =>
        deleteDraftVersion(c, draft, s.draftId, draft.openedByUser)
      )
      if (res.ok) this.mail.notifyChangedFor(s.account, draft.folder)
      else logger.warn('server draft not removed on discard', { code: res.code })
    }
    logger.info('draft discarded')
    return { ok: true, data: null }
  }

  // ---- sending -----------------------------------------------------------------

  async send(composeId: string, fields: ComposeFields): Promise<Result<SendResult>> {
    const open = this.sessions.get(composeId)
    if (open && open.links.size > 0) {
      const ready = await this.linksReady(open)
      if (!ready.ok) return ready
    }
    return this.withSession(composeId, 'compose.send', async (s, client, account) => {
      s.fields = fields
      if (fields.to.length + fields.cc.length + fields.bcc.length === 0) {
        throw new AppError('NO_RECIPIENTS')
      }
      const msg = await this.buildOutgoing(s, account, false, new Date())
      const raw = await buildMime(msg, false)
      if (raw.length > MAX_SEND_BYTES) throw new AppError('SEND_TOO_LARGE')

      try {
        await sendRaw(
          account.server,
          { user: account.email, pass: account.password },
          { from: account.email, to: envelopeRecipients(msg) },
          raw
        )
      } catch (err) {
        const code = mapSmtpError(err, net.isOnline())
        logger.warn('smtp send failed', { code }, err)
        noteError('send', code)
        throw new AppError(code)
      }
      logger.info('message sent', { recipients: envelopeRecipients(msg).length, size: raw.length })
      countFeature('send')
      if (s.mode === 'reply' || s.mode === 'replyAll') countFeature('reply')
      if (s.mode === 'forward') countFeature('forward')
      if (s.attachments.size > 0) countFeature('attachment')
      const linkIds = readyLinkIds(s)
      if (linkIds.length > 0) countFeature('fileLink')
      this.close(s)
      if (linkIds.length > 0 && this.files) {
        await this.files.sent.markSent(account.email, linkIds).catch(() => undefined)
      }

      // The message is out. Everything below is best effort and must not report failure.
      await this.onSent(account.email, envelopeRecipients(msg)).catch((err) =>
        logger.warn('collecting recipients failed', err)
      )
      await this.onDelivered(account.email, {
        messageId: msg.messageId,
        subject: msg.subject,
        recipients: envelopeRecipients(msg),
        remindDays: fields.remindDays
      }).catch((err) => logger.warn('reply reminder not set', err))
      const savedToSent = await this.saveSentCopy(client, s, msg)
      await this.flagOriginal(client, s)
      if (s.serverDraft) {
        const draft = s.serverDraft
        await deleteDraftVersion(client, draft, s.draftId, draft.openedByUser)
          .then(() => this.mail.notifyChangedFor(s.account, draft.folder))
          .catch((err) => logger.warn('deleting sent draft failed', err))
      }
      await backup.removeBackup(s.id).catch(() => undefined)
      return { savedToSent }
    })
  }

  /**
   * "Wyślij później": the finished message (with Bcc and draft bookkeeping, so that
   * cancelling turns it back into an editable draft) waits in "Zaplanowane".
   */
  async schedule(
    composeId: string,
    fields: ComposeFields,
    sendAt: Date
  ): Promise<Result<{ sendAt: string }>> {
    const open = this.sessions.get(composeId)
    if (open && open.links.size > 0) {
      const ready = await this.linksReady(open)
      if (!ready.ok) return ready
    }
    return this.withSession(composeId, 'compose.schedule', async (s, client, account) => {
      s.fields = fields
      if (fields.to.length + fields.cc.length + fields.bcc.length === 0) {
        throw new AppError('NO_RECIPIENTS')
      }
      if (!validSendAt(sendAt)) throw new AppError('SCHEDULE_INVALID')
      // An unsent file waits on the server only 7 days from its upload.
      if (s.links.size > 0 && sendAt.getTime() > Date.now() + MAX_LINK_SCHEDULE_MS) {
        throw new AppError('LINK_SCHEDULE_TOO_LATE')
      }
      const msg = await this.buildOutgoing(s, account, true, sendAt)
      if (readyLinkIds(s).length > 0) countFeature('fileLink')
      msg.date = sendAt
      msg.headers = { ...msg.headers, [SEND_AT_HEADER]: sendAt.toISOString() }
      const raw = await buildMime(msg, true)
      if (raw.length > MAX_SEND_BYTES) throw new AppError('SEND_TOO_LARGE')

      const folder = await ensureFolder(client, SCHEDULED_FOLDER)
      await appendMessage(client, folder, raw, ['\\Seen'])
      logger.info('message scheduled', { size: raw.length })
      this.close(s)
      this.mail.notifyChangedFor(s.account, folder)
      this.onScheduled()
      if (s.serverDraft) {
        const draft = s.serverDraft
        await deleteDraftVersion(client, draft, s.draftId, draft.openedByUser)
          .then(() => this.mail.notifyChangedFor(s.account, draft.folder))
          .catch((err) => logger.warn('deleting scheduled draft failed', err))
      }
      await backup.removeBackup(s.id).catch(() => undefined)
      return { sendAt: sendAt.toISOString() }
    })
  }

  /** Told after a message was scheduled (the sender refreshes its count). */
  onScheduled: () => void = () => undefined

  // ---- recovery ------------------------------------------------------------------

  async listRecovered(): Promise<Result<RecoveredDraft[]>> {
    const account = this.mail.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const list = await backup.listBackups(account.email)
    return {
      ok: true,
      data: list
        .filter((m) => !this.sessions.has(m.composeId))
        .map((m) => ({ backupId: m.composeId, subject: m.fields.subject, savedAt: m.savedAt }))
    }
  }

  async restore(backupId: string): Promise<Result<ComposeInit>> {
    const account = this.mail.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const data = await backup.readBackup(backupId).catch(() => null)
    if (!data || data.meta.account.toLowerCase() !== account.email.toLowerCase()) {
      return { ok: false, code: 'COMPOSE_EXPIRED' }
    }
    const { meta } = data
    const session = this.newSession(account, meta.mode, meta.composeId)
    session.draftId = meta.draftId
    session.original = meta.original
    session.quoteHtml = meta.quoteHtml
    session.signatureHtml = meta.signatureHtml ?? null
    // Older backups had the signature inside the text and no includeSignature flag.
    session.fields = {
      ...meta.fields,
      includeSignature: meta.fields.includeSignature ?? false,
      remindDays: parseRemindDays(meta.fields.remindDays)
    }
    session.serverDraft = meta.serverDraft
    for (const a of meta.attachments) {
      const content = data.attachments.get(a.id)
      if (!content) continue
      session.attachments.set(a.id, {
        id: a.id,
        filename: a.filename,
        contentType: a.contentType,
        content
      })
      session.nextAttachmentId = Math.max(session.nextAttachmentId, a.id + 1)
    }
    return { ok: true, data: await this.toInit(session) }
  }

  async dropRecovered(backupId: string): Promise<Result<null>> {
    if (this.sessions.has(backupId)) return { ok: false, code: 'UNKNOWN' }
    await backup.removeBackup(backupId)
    return { ok: true, data: null }
  }

  // ---- internals -----------------------------------------------------------------

  private newSession(
    account: ActiveAccount,
    mode: ComposeMode,
    id: string = randomUUID()
  ): ComposeSession {
    const s: ComposeSession = {
      id,
      account: account.email,
      mode,
      draftId: randomUUID(),
      original: null,
      quoteHtml: null,
      quoteUrl: null,
      signatureHtml: null,
      signatureUrl: null,
      attachments: new Map(),
      links: new Map(),
      nextAttachmentId: 0,
      fields: { ...EMPTY_FIELDS },
      serverDraft: null,
      lastSyncedHash: null,
      lastSyncAt: 0,
      syncTimer: null,
      queue: Promise.resolve(),
      closed: false
    }
    this.sessions.set(id, s)
    return s
  }

  private addBuffer(
    s: ComposeSession,
    filename: string,
    contentType: string | undefined,
    content: Buffer
  ): StoredAttachment {
    const att = { id: s.nextAttachmentId++, filename, contentType, content }
    s.attachments.set(att.id, att)
    return att
  }

  private async toInit(s: ComposeSession): Promise<ComposeInit> {
    if (s.quoteHtml && !s.quoteUrl) {
      const render = await this.cache.renderHtml(s.quoteHtml, false)
      s.quoteUrl = `${MESSAGE_SCHEME}://message/${render.token}`
    }
    const settings = await getSettings(s.account)
    if (s.signatureHtml && !s.signatureUrl) {
      // Shown with the writing font, as the recipient will see it. Embedded images only.
      const preview = `<div style="${fontStyle(settings.fontFamily, settings.fontSize)}">${s.signatureHtml}</div>`
      const render = await this.cache.renderHtml(preview, false)
      s.signatureUrl = `${MESSAGE_SCHEME}://message/${render.token}`
    }
    return {
      composeId: s.id,
      mode: s.mode,
      fields: s.fields,
      quoteUrl: s.quoteUrl,
      signatureUrl: s.signatureUrl,
      attachments: listAttachments(s),
      from: s.account,
      // Replies and forwards go out from the mailbox the message came to (owner's decision, M16).
      fromChoices: s.original || this.mail.accountEmails.length < 2 ? [] : this.mail.accountEmails,
      fontFamily: fontStack(settings.fontFamily),
      fontSize: settings.fontSize
    }
  }

  /** Runs fn on an open session, one operation at a time, with the IMAP connection. */
  private withSession<T>(
    composeId: string,
    op: string,
    fn: (s: ComposeSession, client: ImapFlow, account: ActiveAccount) => Promise<T>
  ): Promise<Result<T>> {
    const s = this.sessions.get(composeId)
    if (!s || s.closed) return Promise.resolve({ ok: false, code: 'COMPOSE_EXPIRED' })
    const run = s.queue.then(() =>
      s.closed
        ? ({ ok: false, code: 'COMPOSE_EXPIRED' } as Result<T>)
        : this.mail.withAccount(s.account, op, (client, account) => fn(s, client, account))
    )
    s.queue = run.catch(() => undefined)
    return run
  }

  private close(s: ComposeSession): void {
    s.closed = true
    if (s.syncTimer) clearTimeout(s.syncTimer)
    s.syncTimer = null
    this.sessions.delete(s.id)
  }

  private reset(): void {
    for (const s of this.sessions.values()) {
      for (const l of s.links.values()) l.abort?.abort()
      if (s.syncTimer) clearTimeout(s.syncTimer)
      s.closed = true
    }
    this.sessions.clear()
  }

  private scheduleSync(s: ComposeSession): void {
    if (s.syncTimer) return
    const wait = Math.max(1000, SERVER_SYNC_INTERVAL_MS - (Date.now() - s.lastSyncAt))
    s.syncTimer = setTimeout(() => {
      s.syncTimer = null
      if (s.closed) return
      void this.withSession(s.id, 'compose.syncTimer', (session) => this.syncToServer(session))
    }, wait)
  }

  private async writeBackup(s: ComposeSession): Promise<void> {
    await backup
      .writeMeta({
        composeId: s.id,
        account: s.account,
        mode: s.mode,
        draftId: s.draftId,
        original: s.original,
        quoteHtml: s.quoteHtml,
        signatureHtml: s.signatureHtml,
        fields: s.fields,
        serverDraft: s.serverDraft,
        attachments: [...s.attachments.values()].map((a) => ({
          id: a.id,
          filename: a.filename,
          contentType: a.contentType,
          size: a.content.length
        })),
        savedAt: new Date().toISOString()
      })
      .catch((err) => logger.warn('draft backup failed', err))
  }

  /** Uploads the current version to Drafts and removes the previous one. */
  private async syncToServer(s: ComposeSession): Promise<boolean> {
    const hash = hashOf(s)
    if (hash === s.lastSyncedHash) return true
    const result = await this.mail.withAccount(
      s.account,
      'compose.syncDraft',
      async (client, account) => {
        const folder = await findSpecialFolder(client, 'drafts')
        if (!folder) {
          logger.warn('no Drafts folder on server; draft kept locally only')
          return false
        }
        const msg = await this.buildOutgoing(s, account, true)
        const raw = await buildMime(msg, true)
        const appended = await appendMessage(client, folder, raw, ['\\Draft', '\\Seen'])
        const previous = s.serverDraft
        s.serverDraft = appended.uid
          ? { folder, uid: appended.uid, uidValidity: appended.uidValidity, openedByUser: false }
          : null
        if (previous) {
          await deleteDraftVersion(client, previous, s.draftId, previous.openedByUser).catch(
            (err) => logger.warn('deleting previous draft version failed', err)
          )
        }
        s.lastSyncedHash = hash
        s.lastSyncAt = Date.now()
        this.mail.notifyChangedFor(s.account, folder)
        return true
      }
    )
    if (!result.ok) {
      logger.info('draft kept locally (server sync failed)', { code: result.code })
      s.lastSyncAt = Date.now()
      this.scheduleSync(s)
      return false
    }
    if (result.data) await backup.removeBackup(s.id).catch(() => undefined)
    return result.data
  }

  /**
   * linksSentAt: when the message goes out (the links' 7 days count from then); null for a
   * draft, which carries only the header, so a reopened draft does not show the block twice.
   */
  private async buildOutgoing(
    s: ComposeSession,
    account: ActiveAccount,
    asDraft: boolean,
    linksSentAt: Date | null = null
  ): Promise<OutgoingMessage> {
    const settings = await getSettings(account.email)
    const domain = domainOf(account.email)
    // The user's text and signature carry the writing font; the quote keeps the original's look.
    const signature =
      s.fields.includeSignature && s.signatureHtml
        ? `<br><div class="${SIGNATURE_CLASS}">${s.signatureHtml}</div>`
        : ''
    const ready = [...s.links.values()].filter((l) => l.remote && l.state.status === 'ready')
    const links =
      linksSentAt && ready.length
        ? fileLinksBlock(
            ready.map((l) => ({ url: l.remote!.url, filename: l.filename, size: l.size })),
            new Date(linksSentAt.getTime() + LINK_DAYS * 24 * 60 * 60_000)
          )
        : ''
    const written = `<div class="${FONT_CLASS}" style="${fontStyle(settings.fontFamily, settings.fontSize)}">${s.fields.html}${links}${signature}</div>`
    const body = await sanitizeOutgoingHtml(`${written}${s.quoteHtml ?? ''}`, domain)
    const isReply = s.mode === 'reply' || s.mode === 'replyAll'
    const thread =
      isReply && s.original
        ? threadHeaders({
            messageId: s.original.messageId,
            references: s.original.references,
            subject: '',
            from: [],
            replyTo: [],
            to: [],
            cc: [],
            date: null,
            html: ''
          })
        : { references: [] as string[] }

    const headers: Record<string, string> = {}
    if (ready.length) headers[FILE_LINKS_HEADER] = ready.map((l) => l.remote!.id).join(',')
    if (asDraft) {
      headers['X-Hosther-Draft-Id'] = s.draftId
      headers['X-Hosther-Mode'] = s.mode
      if (s.fields.remindDays > 0) headers[REMIND_HEADER] = String(s.fields.remindDays)
      if (s.original) {
        headers['X-Hosther-Reply-Folder'] = encodeURIComponent(s.original.folder)
        headers['X-Hosther-Reply-Uid'] = String(s.original.uid)
      }
    }

    return {
      from: { name: settings.senderName, address: account.email },
      to: s.fields.to,
      cc: s.fields.cc,
      bcc: s.fields.bcc,
      subject: s.fields.subject,
      html: body.html,
      text: await htmlToText(body.html),
      inReplyTo: 'inReplyTo' in thread ? thread.inReplyTo : undefined,
      references: thread.references,
      attachments: [...s.attachments.values()].map((a) => ({
        filename: a.filename,
        contentType: a.contentType,
        content: a.content
      })),
      inline: body.inline,
      headers,
      messageId: newMessageId(account.email),
      date: new Date()
    }
  }

  private async saveSentCopy(
    client: ImapFlow,
    s: ComposeSession,
    msg: OutgoingMessage
  ): Promise<boolean> {
    try {
      const folder = await findSpecialFolder(client, 'sent')
      if (!folder) {
        logger.warn('no Sent folder on server; sent copy not saved')
        return false
      }
      await appendMessage(client, folder, await buildMime(msg, true), ['\\Seen'])
      this.mail.notifyChangedFor(s.account, folder)
      return true
    } catch (err) {
      logger.warn('saving sent copy failed', err)
      return false
    }
  }

  private async flagOriginal(client: ImapFlow, s: ComposeSession): Promise<void> {
    if (!s.original || s.mode === 'new') return
    const flag = s.mode === 'forward' ? '$Forwarded' : '\\Answered'
    try {
      await addFlags(client, s.original.folder, s.original.uid, [flag])
      this.mail.notifyChangedFor(s.account, s.original.folder)
    } catch (err) {
      logger.warn('flagging original failed', err)
    }
  }
}

// ---- helpers -----------------------------------------------------------------------

function domainOf(email: string): string {
  return email.split('@')[1] || 'hosther.mail'
}

function listAttachments(s: ComposeSession): ComposeAttachment[] {
  const files: ComposeAttachment[] = [...s.attachments.values()].map((a) => ({
    id: a.id,
    filename: a.filename,
    size: a.content.length
  }))
  const links: ComposeAttachment[] = [...s.links.values()].map((l) => ({
    id: l.id,
    filename: l.filename,
    size: l.size,
    link: { ...l.state }
  }))
  return [...files, ...links].sort((a, b) => a.id - b.id)
}

function readyLinkIds(s: ComposeSession): string[] {
  return [...s.links.values()]
    .filter((l) => l.remote && l.state.status === 'ready')
    .map((l) => l.remote!.id)
}

function estimatedSize(s: ComposeSession): number {
  let total = BODY_RESERVE
  for (const a of s.attachments.values()) total += a.content.length * ENCODING_OVERHEAD
  return total
}

function hashOf(s: ComposeSession): string {
  const h = createHash('sha256')
  h.update(JSON.stringify(s.fields))
  h.update(s.quoteHtml ?? '')
  for (const a of s.attachments.values()) h.update(`|${a.id}:${a.content.length}`)
  for (const l of s.links.values()) h.update(`|L${l.id}:${l.remote?.id ?? ''}`)
  return h.digest('hex')
}

function toList(v: string | string[] | undefined): string[] {
  if (!v) return []
  return Array.isArray(v) ? v : v.split(/\s+/).filter(Boolean)
}

function toAddress(v: { name?: string; address?: string }): Address {
  return { name: v.name ?? '', address: v.address ?? '' }
}

function addresses(field: AddressObject | AddressObject[] | undefined): Address[] {
  if (!field) return []
  const list = Array.isArray(field) ? field : [field]
  return list.flatMap((o) => o.value.map(toAddress)).filter((a) => a.address)
}

function addressList(field: AddressObject | AddressObject[] | undefined): string[] {
  return addresses(field).map((a) => a.address)
}

function toOriginal(mail: ParsedMail): OriginalMessage {
  return {
    messageId: mail.messageId,
    references: toList(mail.references),
    subject: mail.subject ?? '',
    from: addresses(mail.from),
    replyTo: addresses(mail.replyTo),
    to: addresses(mail.to),
    cc: addresses(mail.cc),
    date: mail.date ?? null,
    html: mail.html || mail.textAsHtml || ''
  }
}

/** Inline CSS for the writing font (values come from the fixed lists in @shared/fonts). */
function fontStyle(font: FontChoice, size: number): string {
  return `font-family: ${fontStack(font).replace(/"/g, "'")}; font-size: ${size}px`
}
