import { app, dialog, net, type BrowserWindow } from 'electron'
import { timingSafeEqual } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImapFlow } from 'imapflow'
import type { AddressObject, ParsedMail } from 'mailparser'
import type { ErrorCode, Result } from '@shared/errors'
import type {
  Address,
  ConnectionState,
  FolderInfo,
  MessageDetail,
  MessagePage,
  MessageRef,
  SaveAttachmentRequest,
  SessionInfo
} from '@shared/ipc'
import { MESSAGE_SCHEME } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { mapImapError } from '../../errors/map-error'
import { clearCredentials, loadCredentials, saveCredentials } from '../auth/credential-store'
import { forgetSecrets, logger, registerSecret } from '../diagnostics/logger'
import { noteError } from '../diagnostics/recent-errors'
import type { HostherApiClient } from '../hosther-api/client'
import { customerDomainServer, type ServerInfo, type ServerResolver } from '../server-resolver'
import { safeFilename } from './filename'
import {
  createImapClient,
  fetchMessageSource,
  listFolders,
  listMessages,
  markSeen
} from './imap-client'
import { InboxWatcher } from './inbox-watcher'
import { clearRoute, loadRoute, saveRoute } from './mail-routes'
import type { MessageCache } from './message-cache'
import { assessMessage, listMarker } from './phishing'
import { SORTED_KEYWORD } from './sorted-keyword'
import { parseSendAt, SEND_AT_HEADER } from '../compose/scheduled-mime'
import { warmUpSanitizer } from './sanitize'
import { authenticateSender } from './sender-auth'

export interface ActiveAccount {
  email: string
  password: string
  server: ServerInfo
}

/** Events pushed to the renderer. */
export interface SessionEvents {
  changed(folder: string): void
  connection(state: ConnectionState): void
  sessionExpired(): void
}

const LOGGED_OUT: SessionInfo = { loggedIn: false }

/** Failures where another name for the same server may get through (not a wrong password). */
const NETWORK_FAILURES = new Set<ErrorCode>(['TIMEOUT', 'SERVER_UNREACHABLE', 'TLS_ERROR'])

async function lookupAll(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((a) => a.address)
}
const CHANGE_DEBOUNCE_MS = 400

/** Holds the single account of the MVP and its IMAP connections. Main process only. */
export class MailSession {
  private account: ActiveAccount | null = null
  private client: ImapFlow | null = null
  private connecting: Promise<ImapFlow> | null = null
  private readonly watcher: InboxWatcher
  private readonly pendingChanges = new Map<string, NodeJS.Timeout>()
  private readonly logoutHandlers: (() => void)[] = []
  private readonly startHandlers: (() => void)[] = []

  /** Told the senders of every listed page, so typos in recipients can be caught (contacts module). */
  onSendersListed: (account: string, senders: string[]) => void = () => undefined

  /** Decides whether a sender's remote images are shown automatically (set by the contacts module). */
  isTrustedSender: (account: string, email: string) => Promise<boolean> = async () => false
  /** When the reply reminder for a sent message is due (set by the reminders service) */
  reminderFor: (
    account: string,
    messageId: string | undefined
  ) => Promise<{ messageId: string; dueAt: string } | null> = async () => null

  /** A login failed because the server could not be reached (set by the notices service) */
  onLoginTrouble: () => void = () => undefined

  /** Called once a session starts (login or restored at startup), e.g. to sort new mail. */
  onSessionStart(handler: () => void): void {
    this.startHandlers.push(handler)
  }

  private startSession(): void {
    for (const handler of this.startHandlers) handler()
  }

  /** Called on logout and session expiry, e.g. to drop open compose sessions. */
  onLogout(handler: () => void): void {
    this.logoutHandlers.push(handler)
  }

  /** The logged-in account, if any. */
  get currentAccount(): ActiveAccount | null {
    return this.account
  }

  constructor(
    private readonly resolver: ServerResolver,
    private readonly cache: MessageCache,
    private readonly events: SessionEvents
  ) {
    this.watcher = new InboxWatcher({
      changed: (folder) => this.notifyChanged(folder),
      connection: (state) => this.events.connection(state),
      authFailed: () => void this.expire()
    })
  }

  // ---- session -------------------------------------------------------------

  async getSession(): Promise<Result<SessionInfo>> {
    if (this.account) return { ok: true, data: { loggedIn: true, email: this.account.email } }

    const stored = await loadCredentials()
    if (!stored) return { ok: true, data: LOGGED_OUT }

    // No lookup service here: the window must open fast, also offline. A wrong server
    // would only make the login fail, and the user would be asked to log in again.
    const server =
      (await this.rememberedRoute(stored.email)) ?? this.resolver.serverForAccount(stored.email)
    if (!server) {
      logger.warn('no mail server known for the stored account')
      return { ok: true, data: LOGGED_OUT }
    }
    registerSecret(stored.password)
    this.account = { ...stored, server }
    this.watcher.start(this.account)
    warmUpReader()
    logger.info('session restored', { email: stored.email, host: server.imapHost })
    this.startSession()
    return { ok: true, data: { loggedIn: true, email: stored.email } }
  }

  async login(email: string, password: string): Promise<Result<SessionInfo>> {
    const found = await this.resolver.lookup(email)
    if (found.status === 'notHosted') {
      logger.info('login rejected: domain not served', { domain: email.split('@')[1] })
      noteError('login', 'DOMAIN_NOT_HOSTHER')
      return { ok: false, code: 'DOMAIN_NOT_HOSTHER' }
    }
    const server = found.status === 'hosted' ? found.server : found.fallback
    if (!server) {
      noteError('login', 'SERVER_UNREACHABLE')
      if (!net.isOnline()) return { ok: false, code: 'OFFLINE' }
      this.onLoginTrouble()
      return { ok: false, code: 'SERVER_UNREACHABLE' }
    }
    if (found.status === 'unavailable') logger.warn('lookup unavailable, using the Hosther server')

    await this.disconnect()
    registerSecret(password)
    let used = server
    let attempt = await this.connectTo(server, email, password)
    // The server's name may be blocked by a company network that still lets the
    // customer's own domain through (as Outlook uses it): try that, if it is ours.
    if (!attempt.ok && NETWORK_FAILURES.has(attempt.code)) {
      const addresses =
        found.status === 'hosted' ? found.addresses : ((await loadRoute(email))?.addresses ?? [])
      const alt = await customerDomainServer(email, addresses, lookupAll)
      if (alt) {
        logger.info('trying the customer domain name', { host: alt.imapHost })
        const second = await this.connectTo(alt, email, password)
        if (second.ok) {
          used = alt
          await saveRoute(email, { host: alt.imapHost, addresses })
        }
        attempt = second.ok || !NETWORK_FAILURES.has(second.code) ? second : attempt
      }
    } else if (attempt.ok) {
      await clearRoute(email)
    }
    if (!attempt.ok) {
      noteError('login', attempt.code)
      if (attempt.code === 'TIMEOUT' || attempt.code === 'SERVER_UNREACHABLE') this.onLoginTrouble()
      return { ok: false, code: attempt.code }
    }
    const client = attempt.client

    this.client = client
    this.account = { email, password, server: used }
    this.watcher.start(this.account)
    warmUpReader()
    const persisted = await saveCredentials({ email, password }).catch((err) => {
      logger.error('saving credentials failed', err)
      return false
    })
    logger.info('login ok', { email, host: used.imapHost, persisted })
    this.startSession()
    return { ok: true, data: { loggedIn: true, email } }
  }

  /** One IMAP login attempt on one server; the error code when it fails. */
  private async connectTo(
    server: ServerInfo,
    email: string,
    password: string
  ): Promise<{ ok: true; client: ImapFlow } | { ok: false; code: ErrorCode }> {
    const client = this.wireClient(createImapClient(server, email, password))
    try {
      await client.connect()
      return { ok: true, client }
    } catch (err) {
      const code = mapImapError(err, net.isOnline())
      logger.warn('login failed', { host: server.imapHost, code }, err)
      return { ok: false, code }
    }
  }

  /** The customer-domain route remembered for this account, if it still leads to our server. */
  private async rememberedRoute(email: string): Promise<ServerInfo | null> {
    const route = await loadRoute(email)
    if (!route) return null
    const server = await customerDomainServer(email, route.addresses, lookupAll)
    if (server?.imapHost === route.host) return server
    logger.warn('remembered mail route no longer leads to the Hosther server')
    return null
  }

  async logout(): Promise<Result<SessionInfo>> {
    this.watcher.stop()
    await this.disconnect()
    this.account = null
    this.cache.clear()
    for (const handler of this.logoutHandlers) handler()
    await clearCredentials()
    forgetSecrets()
    logger.info('logged out')
    return { ok: true, data: LOGGED_OUT }
  }

  /**
   * Changes the mailbox password through the Hosther API, then keeps working with
   * the new one: saved login updated, connections reopened.
   */
  async changePassword(
    api: HostherApiClient,
    currentPassword: string,
    newPassword: string
  ): Promise<Result<{ settingsIntact: boolean }>> {
    const account = this.account
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    // Checked here first: a wrong password never reaches the server (and its limits).
    if (!sameSecret(currentPassword, account.password)) {
      return { ok: false, code: 'CURRENT_PASSWORD_WRONG' }
    }
    if (newPassword === currentPassword) return { ok: false, code: 'PASSWORD_SAME' }

    registerSecret(newPassword)
    const res = await api.changePassword(account.email, currentPassword, newPassword)
    if (!res.ok) {
      noteError('changePassword', res.code)
      return res
    }
    if (!res.data.settingsIntact)
      logger.error('server reports mailbox settings changed by password update')

    this.account = { ...account, password: newPassword }
    await saveCredentials({ email: account.email, password: newPassword }).catch((err) =>
      logger.error('saving new credentials failed', err)
    )
    await this.disconnect()
    this.watcher.start(this.account)
    logger.info('password changed')
    return res
  }

  /** Computer resumed from sleep: reconnect right away instead of waiting for backoff. */
  wake(): void {
    this.watcher.wake()
  }

  async shutdown(): Promise<void> {
    this.watcher.stop()
    await this.disconnect()
  }

  // ---- mail ----------------------------------------------------------------

  listFolders(): Promise<Result<FolderInfo[]>> {
    return this.withClient('listFolders', (c) => listFolders(c))
  }

  listMessages(folder: string, beforeUid?: number, query?: string): Promise<Result<MessagePage>> {
    return this.withClient(query ? 'search' : 'listMessages', async (c, account) => {
      const page = await listMessages(c, folder, beforeUid, query)
      const own = account.email.split('@')[1] ?? ''
      for (const m of page.messages) m.warning = listMarker(m.fromName, m.fromAddress, own)
      this.onSendersListed(
        account.email,
        // Suspicious senders are not remembered: they must not make a look-alike "known".
        page.messages.filter((m) => !m.warning).map((m) => m.fromAddress)
      )
      return page
    })
  }

  openMessage(ref: MessageRef): Promise<Result<MessageDetail>> {
    return this.withClient('openMessage', async (c) => {
      let mail = this.cache.getParsed(ref.folder, ref.uid)
      let wasSeen = true
      if (!mail) {
        const { source, seen, flags } = await fetchMessageSource(c, ref.folder, ref.uid)
        this.cache.markSorted(ref.folder, ref.uid, flags.has(SORTED_KEYWORD))
        // The sender check runs alongside parsing; it is time-boxed and never blocks reading.
        const [parsed, auth] = await Promise.all([parseMail(source), authenticateSender(source)])
        mail = parsed
        this.cache.putParsed(ref.folder, ref.uid, mail)
        this.cache.putAuth(ref.folder, ref.uid, auth)
        wasSeen = seen
      }
      if (!wasSeen) {
        // Opening a message marks it as read. A failure here must not block reading.
        await markSeen(c, ref.folder, ref.uid).catch((err) => logger.warn('markSeen failed', err))
      }
      const sender = firstAddress(mail.from)?.address ?? ''
      const trusted = sender
        ? await this.isTrustedSender(this.account?.email ?? '', sender).catch(() => false)
        : false
      return await this.toDetail(ref, mail, trusted, trusted)
    })
  }

  showRemoteImages(ref: MessageRef): Promise<Result<MessageDetail>> {
    return this.withClient('showRemoteImages', async (c) => {
      const mail = await this.getOrFetch(c, ref)
      const sender = firstAddress(mail.from)?.address ?? ''
      const trusted = sender
        ? await this.isTrustedSender(this.account?.email ?? '', sender).catch(() => false)
        : false
      return await this.toDetail(ref, mail, true, trusted)
    })
  }

  saveAttachment(
    req: SaveAttachmentRequest,
    win: BrowserWindow | null
  ): Promise<Result<{ saved: boolean }>> {
    return this.withClient('saveAttachment', async (c) => {
      const mail = await this.getOrFetch(c, req)
      const att = mail.attachments[req.attachmentId]
      if (!att || att.related) throw new AppError('MESSAGE_NOT_FOUND')

      const defaultPath = join(app.getPath('downloads'), safeFilename(att.filename))
      const options = { title: 'Zapisz załącznik', defaultPath }
      const choice = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (choice.canceled || !choice.filePath) return { saved: false }

      try {
        await writeFile(choice.filePath, att.content)
      } catch (err) {
        logger.warn('saving attachment failed', err)
        throw new AppError('SAVE_FAILED')
      }
      logger.info('attachment saved', { size: att.size })
      return { saved: true }
    })
  }

  // ---- internals -----------------------------------------------------------

  /** Parsed message from the cache, or downloaded (without changing flags). */
  async getOrFetch(client: ImapFlow, ref: MessageRef): Promise<ParsedMail> {
    const cached = this.cache.getParsed(ref.folder, ref.uid)
    if (cached) return cached
    const { source } = await fetchMessageSource(client, ref.folder, ref.uid)
    const mail = await parseMail(source)
    this.cache.putParsed(ref.folder, ref.uid, mail)
    return mail
  }

  private async toDetail(
    ref: MessageRef,
    mail: ParsedMail,
    allowRemote: boolean,
    senderTrusted = false
  ): Promise<MessageDetail> {
    const render = await this.cache.render(mail, allowRemote)
    const from = firstAddress(mail.from)
    const warning = assessMessage({
      fromName: from?.name ?? '',
      fromAddress: from?.address ?? '',
      replyTo: firstAddress(mail.replyTo)?.address,
      links: render.links,
      auth: this.cache.getAuth(ref.folder, ref.uid) ?? { dmarc: 'unknown' },
      ownDomain: this.account?.email.split('@')[1]
    })
    return {
      folder: ref.folder,
      uid: ref.uid,
      subject: mail.subject ?? '',
      from: firstAddress(mail.from),
      to: addresses(mail.to),
      cc: addresses(mail.cc),
      date: (mail.date ?? new Date(0)).toISOString(),
      bodyUrl: `${MESSAGE_SCHEME}://message/${render.token}`,
      blockedImages: render.blockedImages,
      senderTrusted,
      warning,
      sortedInvoice: this.cache.isSorted(ref.folder, ref.uid),
      scheduledFor: scheduledFor(mail, ref.folder),
      reminder: await this.reminderFor(this.account?.email ?? '', mail.messageId).catch(() => null),
      attachments: mail.attachments
        .map((a, id) => ({ a, id }))
        .filter(({ a }) => !a.related)
        .map(({ a, id }) => ({ id, filename: safeFilename(a.filename), size: a.size }))
    }
  }

  /** Runs an IMAP operation with the shared connection and maps failures to error codes. */
  async withClient<T>(
    op: string,
    fn: (c: ImapFlow, account: ActiveAccount) => Promise<T>
  ): Promise<Result<T>> {
    const account = this.account
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    try {
      const client = await this.ensureClient()
      return { ok: true, data: await fn(client, account) }
    } catch (err) {
      const code = mapImapError(err, net.isOnline())
      logger.warn(`${op} failed`, { code }, err)
      noteError(op, code)
      if (code === 'AUTH_FAILED') {
        await this.expire()
        return { ok: false, code: 'SESSION_EXPIRED' }
      }
      return { ok: false, code }
    }
  }

  /** The saved password stopped working: forget it and send the user to login. */
  private async expire(): Promise<void> {
    if (!this.account) return
    logger.warn('session expired (password changed?)')
    await this.logout()
    this.events.sessionExpired()
  }

  /** Tells the window a folder changed (debounced). */
  notifyChanged(folder: string): void {
    const pending = this.pendingChanges.get(folder)
    if (pending) clearTimeout(pending)
    this.pendingChanges.set(
      folder,
      setTimeout(() => {
        this.pendingChanges.delete(folder)
        this.events.changed(folder)
      }, CHANGE_DEBOUNCE_MS)
    )
  }

  private async ensureClient(): Promise<ImapFlow> {
    if (this.client?.usable) return this.client
    if (this.connecting) return this.connecting
    const account = this.account
    if (!account) throw new AppError('NOT_LOGGED_IN')

    this.connecting = (async () => {
      const client = this.wireClient(
        createImapClient(account.server, account.email, account.password)
      )
      await client.connect()
      this.client = client
      return client
    })()
    try {
      return await this.connecting
    } finally {
      this.connecting = null
    }
  }

  private wireClient(client: ImapFlow): ImapFlow {
    // Without an 'error' listener a dropped socket would crash the main process.
    client.on('error', (err) => logger.warn('imap connection error', err))
    client.on('close', () => {
      if (this.client === client) this.client = null
    })
    return client
  }

  private async disconnect(): Promise<void> {
    const client = this.client
    this.client = null
    if (!client) return
    try {
      await client.logout()
    } catch {
      client.close()
    }
  }
}

export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** The planned sending time of a message waiting in "Zaplanowane". */
function scheduledFor(mail: ParsedMail, folder: string): string | null {
  if (!/(^|[./])zaplanowane$/i.test(folder)) return null
  const v = mail.headers.get(SEND_AT_HEADER.toLowerCase())
  const d = parseSendAt(typeof v === 'string' ? v : undefined)
  return d ? d.toISOString() : null
}

function toAddress(v: { name?: string; address?: string }): Address {
  return { name: v.name ?? '', address: v.address ?? '' }
}

function addresses(field: AddressObject | AddressObject[] | undefined): Address[] {
  if (!field) return []
  const list = Array.isArray(field) ? field : [field]
  return list.flatMap((o) => o.value.map(toAddress))
}

function firstAddress(field: AddressObject | undefined): Address | null {
  return addresses(field)[0] ?? null
}

// mailparser and the sanitizer load slowly, so they are imported on first use.
let parserModule: Promise<typeof import('mailparser')> | null = null

async function parseMail(source: Buffer): Promise<ParsedMail> {
  parserModule ??= import('mailparser')
  const { simpleParser } = await parserModule
  return simpleParser(source)
}

/** Loads the message parser and sanitizer in the background after login. */
function warmUpReader(): void {
  parserModule ??= import('mailparser')
  warmUpSanitizer()
}
