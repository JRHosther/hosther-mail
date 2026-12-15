import { app, dialog, net, type BrowserWindow } from 'electron'
import { findFileLinkIds } from '../compose/file-links-html'
import { timingSafeEqual } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImapFlow } from 'imapflow'
import type { AddressObject, ParsedMail } from 'mailparser'
import type { ErrorCode, Result } from '@shared/errors'
import type {
  AccountSummary,
  Address,
  ConnectionState,
  FolderInfo,
  MessageDetail,
  MessagePage,
  MessageRef,
  SaveAttachmentRequest,
  SessionExpiredInfo,
  SessionInfo
} from '@shared/ipc'
import { MAX_ACCOUNTS, MESSAGE_SCHEME } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { mapImapError } from '../../errors/map-error'
import { clearAccounts, loadAccounts, saveAccounts } from '../auth/credential-store'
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
  sessionExpired(info: SessionExpiredInfo): void
  /** The mailboxes of the program or their unread counts changed */
  accounts(list: AccountSummary[]): void
}

const LOGGED_OUT: SessionInfo = { loggedIn: false }

/** Failures where another name for the same server may get through (not a wrong password). */
const NETWORK_FAILURES = new Set<ErrorCode>(['TIMEOUT', 'SERVER_UNREACHABLE', 'TLS_ERROR'])

async function lookupAll(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((a) => a.address)
}
const CHANGE_DEBOUNCE_MS = 400
/** How often the other mailboxes' unread counts are checked */
const UNREAD_POLL_MS = 60_000

/** One mailbox added to the program, with its own connection for operations. */
interface AccountConn {
  account: ActiveAccount
  client: ImapFlow | null
  connecting: Promise<ImapFlow> | null
  /** Unread messages in its Inbox, for the switcher; null until known */
  unread: number | null
}

/**
 * Holds the mailboxes added to the program (up to MAX_ACCOUNTS) and their IMAP
 * connections. One of them is active — the one the window shows; the rest keep a
 * connection for their unread count and scheduled messages. Main process only.
 */
export class MailSession {
  private conns: AccountConn[] = []
  private active: AccountConn | null = null
  private restoring: Promise<Result<SessionInfo>> | null = null
  private pollTimer: NodeJS.Timeout | null = null
  private polling = false
  private unreadTimer: NodeJS.Timeout | null = null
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

  /** Called whenever a mailbox becomes the shown one (login, restored at startup, switch). */
  onSessionStart(handler: () => void): void {
    this.startHandlers.push(handler)
  }

  private startSession(): void {
    for (const handler of this.startHandlers) handler()
  }

  /**
   * Called when the shown mailbox stops being shown (logout, expiry, switch to another),
   * e.g. to drop open compose sessions. hasAccounts tells whether any mailbox is left.
   */
  onLogout(handler: () => void): void {
    this.logoutHandlers.push(handler)
  }

  /** Start of Hosther large-file links (M19); empty: not looked for. */
  fileLinkPrefix = ''

  /** The mailbox shown in the window, if any. */
  get currentAccount(): ActiveAccount | null {
    return this.active?.account ?? null
  }

  /** Whether any mailbox is logged in (not only the shown one). */
  get hasAccounts(): boolean {
    return this.conns.length > 0
  }

  /** Address and password of a logged-in mailbox (shown or not), e.g. for the Hosther API. */
  credentialsFor(email: string): { email: string; password: string } | null {
    const c = this.conns.find((x) => x.account.email.toLowerCase() === email.toLowerCase())
    return c ? { email: c.account.email, password: c.account.password } : null
  }

  /** Addresses of all mailboxes in the program, in the order they were added. */
  get accountEmails(): string[] {
    return this.conns.map((c) => c.account.email)
  }

  constructor(
    private readonly resolver: ServerResolver,
    private readonly cache: MessageCache,
    private readonly events: SessionEvents
  ) {
    this.watcher = new InboxWatcher({
      changed: (folder) => this.notifyChanged(folder),
      connection: (state) => this.events.connection(state),
      authFailed: () => {
        if (this.active) void this.expire(this.active)
      }
    })
  }

  // ---- session -------------------------------------------------------------

  getSession(): Promise<Result<SessionInfo>> {
    if (this.active) return Promise.resolve({ ok: true, data: loggedIn(this.active.account.email) })
    // Asked twice at startup (React development mode): restore only once.
    this.restoring ??= this.restore().finally(() => {
      this.restoring = null
    })
    return this.restoring
  }

  private async restore(): Promise<Result<SessionInfo>> {
    const stored = await loadAccounts()
    if (!stored || this.active) return { ok: true, data: this.info() }

    for (const creds of stored.accounts) {
      // No lookup service here: the window must open fast, also offline. A wrong server
      // would only make the login fail, and the user would be asked to log in again.
      const server =
        (await this.rememberedRoute(creds.email)) ?? this.resolver.serverForAccount(creds.email)
      if (!server) {
        logger.warn('no mail server known for a stored account')
        continue
      }
      registerSecret(creds.password)
      this.conns.push(newConn({ ...creds, server }))
    }
    const first = this.find(stored.active) ?? this.conns[0]
    if (!first) return { ok: true, data: LOGGED_OUT }
    this.activate(first)
    warmUpReader()
    logger.info('session restored', {
      email: first.account.email,
      host: first.account.server.imapHost,
      mailboxes: this.conns.length
    })
    return { ok: true, data: this.info() }
  }

  /** The login screen: the first mailbox (or one more, the same way). */
  login(email: string, password: string): Promise<Result<SessionInfo>> {
    return this.addAccount(email, password)
  }

  /** Logs in to a mailbox and makes it the shown one; the others stay logged in. */
  async addAccount(email: string, password: string): Promise<Result<SessionInfo>> {
    if (this.find(email)) return { ok: false, code: 'ACCOUNT_EXISTS' }
    if (this.conns.length >= MAX_ACCOUNTS) return { ok: false, code: 'ACCOUNT_LIMIT' }

    const res = await this.connectAccount(email, password)
    if (!res.ok) return res
    // Two clicks on "Zaloguj" can race: keep the first.
    if (this.find(email) || this.conns.length >= MAX_ACCOUNTS) {
      res.data.client.close()
      return { ok: false, code: this.find(email) ? 'ACCOUNT_EXISTS' : 'ACCOUNT_LIMIT' }
    }
    const conn = newConn({ email, password, server: res.data.server })
    this.attachClient(conn, res.data.client)
    this.conns.push(conn)
    this.leave()
    this.activate(conn)
    warmUpReader()
    const persisted = await this.persist()
    logger.info('login ok', {
      email,
      host: res.data.server.imapHost,
      persisted,
      mailboxes: this.conns.length
    })
    return { ok: true, data: loggedIn(email) }
  }

  /** Shows another mailbox of the program. */
  async switchAccount(email: string): Promise<Result<SessionInfo>> {
    const conn = this.find(email)
    if (!conn) return { ok: false, code: 'NOT_LOGGED_IN' }
    if (conn !== this.active) {
      this.leave()
      this.activate(conn)
      await this.persist()
      logger.info('mailbox switched', { email: conn.account.email })
    }
    return { ok: true, data: loggedIn(conn.account.email) }
  }

  /** Mailboxes for the switcher. */
  accounts(): AccountSummary[] {
    return this.conns.map((c) => ({
      email: c.account.email,
      unread: c.unread,
      active: c === this.active
    }))
  }

  /**
   * Resolves the server and logs in once; when the Hosther server's name is blocked,
   * tries the customer's own domain (only if it leads to our server).
   */
  private async connectAccount(
    email: string,
    password: string
  ): Promise<Result<{ client: ImapFlow; server: ServerInfo }>> {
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
    return { ok: true, data: { client: attempt.client, server: used } }
  }

  /** One IMAP login attempt on one server; the error code when it fails. */
  private async connectTo(
    server: ServerInfo,
    email: string,
    password: string
  ): Promise<{ ok: true; client: ImapFlow } | { ok: false; code: ErrorCode }> {
    const client = createImapClient(server, email, password)
    // Without an 'error' listener a dropped socket would crash the main process.
    client.on('error', (err) => logger.warn('imap connection error', err))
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

  /** "Wyloguj": removes the shown mailbox from the program; another one is shown, if any. */
  async logout(): Promise<Result<SessionInfo>> {
    if (!this.active) return { ok: true, data: LOGGED_OUT }
    return { ok: true, data: await this.removeAccount(this.active) }
  }

  private async removeAccount(conn: AccountConn): Promise<SessionInfo> {
    if (!this.conns.includes(conn)) return this.info()
    const wasActive = conn === this.active
    this.conns = this.conns.filter((c) => c !== conn)
    if (wasActive) this.leave()
    await disconnectConn(conn)
    if (this.conns.length === 0) {
      this.stopPolling()
      await clearAccounts()
      forgetSecrets()
      this.publish()
      logger.info('logged out')
      return LOGGED_OUT
    }
    if (wasActive) this.activate(this.conns[0]!)
    else this.publish()
    await this.persist()
    logger.info('mailbox logged out', { mailboxes: this.conns.length })
    return this.info()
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
    const conn = this.active
    if (!conn) return { ok: false, code: 'NOT_LOGGED_IN' }
    const account = conn.account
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

    conn.account = { ...account, password: newPassword }
    await this.persist()
    await disconnectConn(conn)
    if (conn === this.active) this.watcher.start(conn.account)
    logger.info('password changed')
    return res
  }

  /** Computer resumed from sleep: reconnect right away instead of waiting for backoff. */
  wake(): void {
    this.watcher.wake()
    void this.refreshUnread()
  }

  async shutdown(): Promise<void> {
    this.watcher.stop()
    this.stopPolling()
    await Promise.all(this.conns.map((c) => disconnectConn(c)))
  }

  /** Makes a mailbox the shown one. */
  private activate(conn: AccountConn): void {
    this.active = conn
    this.cache.clear()
    this.watcher.start(conn.account)
    this.startPolling()
    this.startSession()
    this.publish()
    void this.refreshUnread()
  }

  /** The shown mailbox stops being shown; its connection stays for the switcher. */
  private leave(): void {
    if (!this.active) return
    this.watcher.stop()
    this.active = null
    this.cache.clear()
    for (const timer of this.pendingChanges.values()) clearTimeout(timer)
    this.pendingChanges.clear()
    for (const handler of this.logoutHandlers) handler()
  }

  private find(email: string): AccountConn | undefined {
    const key = email.toLowerCase()
    return this.conns.find((c) => c.account.email.toLowerCase() === key)
  }

  private info(): SessionInfo {
    return this.active ? loggedIn(this.active.account.email) : LOGGED_OUT
  }

  private publish(): void {
    this.events.accounts(this.accounts())
  }

  private async persist(): Promise<boolean> {
    const active = this.active ?? this.conns[0]
    if (!active) return false
    return saveAccounts({
      accounts: this.conns.map((c) => ({ email: c.account.email, password: c.account.password })),
      active: active.account.email
    }).catch((err) => {
      logger.error('saving credentials failed', err)
      return false
    })
  }

  // ---- unread counts for the switcher -------------------------------------

  private startPolling(): void {
    if (this.pollTimer) return
    this.pollTimer = setInterval(() => void this.refreshUnread(), UNREAD_POLL_MS)
  }

  private stopPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.pollTimer = null
    if (this.unreadTimer) clearTimeout(this.unreadTimer)
    this.unreadTimer = null
  }

  /**
   * Unread counts of every mailbox's Inbox. Only with more than one mailbox: with one,
   * the folder list already shows it. Quiet on failure — the next round tries again.
   */
  private async refreshUnread(): Promise<void> {
    if (this.polling || this.conns.length < 2) return
    this.polling = true
    let changed = false
    try {
      // conns is replaced, never changed in place: safe to walk while one is logged out.
      for (const conn of this.conns) {
        try {
          const client = await this.ensureClient(conn)
          const status = await client.status('INBOX', { unseen: true })
          const unread = (status && status.unseen) || 0
          if (conn.unread !== unread) {
            conn.unread = unread
            changed = true
          }
        } catch (err) {
          const code = mapImapError(err, net.isOnline())
          if (code === 'AUTH_FAILED') await this.expire(conn)
        }
      }
    } finally {
      this.polling = false
    }
    if (changed) this.publish()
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
    return this.withClient('openMessage', async (c, account) => {
      let mail = this.cache.getParsed(ref.folder, ref.uid)
      let wasSeen = true
      if (!mail) {
        const { source, seen, flags } = await fetchMessageSource(c, ref.folder, ref.uid)
        if (this.cacheable(c)) this.cache.markSorted(ref.folder, ref.uid, flags.has(SORTED_KEYWORD))
        // The sender check runs alongside parsing; it is time-boxed and never blocks reading.
        const [parsed, auth] = await Promise.all([parseMail(source), authenticateSender(source)])
        mail = parsed
        if (this.cacheable(c)) {
          this.cache.putParsed(ref.folder, ref.uid, mail)
          this.cache.putAuth(ref.folder, ref.uid, auth)
        }
        wasSeen = seen
      }
      if (!wasSeen) {
        // Opening a message marks it as read. A failure here must not block reading.
        await markSeen(c, ref.folder, ref.uid).catch((err) => logger.warn('markSeen failed', err))
      }
      const sender = firstAddress(mail.from)?.address ?? ''
      const trusted = sender
        ? await this.isTrustedSender(account.email, sender).catch(() => false)
        : false
      return await this.toDetail(account, ref, mail, trusted, trusted)
    })
  }

  showRemoteImages(ref: MessageRef): Promise<Result<MessageDetail>> {
    return this.withClient('showRemoteImages', async (c, account) => {
      const mail = await this.getOrFetch(c, ref)
      const sender = firstAddress(mail.from)?.address ?? ''
      const trusted = sender
        ? await this.isTrustedSender(account.email, sender).catch(() => false)
        : false
      return await this.toDetail(account, ref, mail, true, trusted)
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
    if (this.cacheable(client)) this.cache.putParsed(ref.folder, ref.uid, mail)
    return mail
  }

  private async toDetail(
    account: ActiveAccount,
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
      ownDomain: account.email.split('@')[1]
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
      reminder: await this.reminderFor(account.email, mail.messageId).catch(() => null),
      attachments: mail.attachments
        .map((a, id) => ({ a, id }))
        .filter(({ a }) => !a.related)
        .map(({ a, id }) => ({ id, filename: safeFilename(a.filename), size: a.size })),
      // Only in what this mailbox sent: the sender may remove the file early (M19).
      fileLinks:
        this.fileLinkPrefix && from?.address?.toLowerCase() === account.email.toLowerCase()
          ? findFileLinkIds(`${mail.html || ''}\n${mail.text ?? ''}`, this.fileLinkPrefix)
          : []
    }
  }

  /** Runs an IMAP operation on the shown mailbox and maps failures to error codes. */
  withClient<T>(
    op: string,
    fn: (c: ImapFlow, account: ActiveAccount) => Promise<T>
  ): Promise<Result<T>> {
    return this.withConn(this.active, op, fn)
  }

  /** The same for a given mailbox of the program, shown or not (e.g. scheduled sending). */
  withAccount<T>(
    email: string,
    op: string,
    fn: (c: ImapFlow, account: ActiveAccount) => Promise<T>
  ): Promise<Result<T>> {
    return this.withConn(this.find(email) ?? null, op, fn)
  }

  private async withConn<T>(
    conn: AccountConn | null,
    op: string,
    fn: (c: ImapFlow, account: ActiveAccount) => Promise<T>
  ): Promise<Result<T>> {
    if (!conn) return { ok: false, code: 'NOT_LOGGED_IN' }
    try {
      const client = await this.ensureClient(conn)
      return { ok: true, data: await fn(client, conn.account) }
    } catch (err) {
      const code = mapImapError(err, net.isOnline())
      logger.warn(`${op} failed`, { code }, err)
      noteError(op, code)
      if (code === 'AUTH_FAILED') {
        await this.expire(conn)
        return { ok: false, code: 'SESSION_EXPIRED' }
      }
      return { ok: false, code }
    }
  }

  /** The saved password of a mailbox stopped working: log it out and tell the window. */
  private async expire(conn: AccountConn): Promise<void> {
    if (!this.conns.includes(conn)) return
    logger.warn('session expired (password changed?)')
    const now = await this.removeAccount(conn)
    this.events.sessionExpired({
      email: conn.account.email,
      next: now.loggedIn ? now.email : null
    })
  }

  /** Tells the window a folder of the shown mailbox changed (debounced). */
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
    if (folder === 'INBOX' && this.conns.length > 1) this.scheduleUnread()
  }

  /** The same for a folder of a given mailbox: only the shown one is in the window. */
  notifyChangedFor(email: string, folder: string): void {
    if (this.active?.account.email.toLowerCase() === email.toLowerCase()) {
      this.notifyChanged(folder)
    }
  }

  private scheduleUnread(): void {
    if (this.unreadTimer) clearTimeout(this.unreadTimer)
    this.unreadTimer = setTimeout(() => {
      this.unreadTimer = null
      void this.refreshUnread()
    }, CHANGE_DEBOUNCE_MS * 3)
  }

  /** Only what the shown mailbox reads goes to the cache (a switch may be under way). */
  private cacheable(client: ImapFlow): boolean {
    return !!this.active && this.active.client === client
  }

  private async ensureClient(conn: AccountConn): Promise<ImapFlow> {
    if (conn.client?.usable) return conn.client
    if (conn.connecting) return conn.connecting

    conn.connecting = (async () => {
      const { account } = conn
      const client = createImapClient(account.server, account.email, account.password)
      client.on('error', (err) => logger.warn('imap connection error', err))
      await client.connect()
      if (!this.conns.includes(conn)) {
        // Logged out while connecting.
        client.close()
        throw new AppError('NOT_LOGGED_IN')
      }
      this.attachClient(conn, client)
      return client
    })()
    try {
      return await conn.connecting
    } finally {
      conn.connecting = null
    }
  }

  private attachClient(conn: AccountConn, client: ImapFlow): void {
    conn.client = client
    client.on('close', () => {
      if (conn.client === client) conn.client = null
    })
  }
}

function newConn(account: ActiveAccount): AccountConn {
  return { account, client: null, connecting: null, unread: null }
}

function loggedIn(email: string): SessionInfo {
  return { loggedIn: true, email }
}

async function disconnectConn(conn: AccountConn): Promise<void> {
  const client = conn.client
  conn.client = null
  if (!client) return
  try {
    await client.logout()
  } catch {
    client.close()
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
