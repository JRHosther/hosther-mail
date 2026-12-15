import { app, BrowserWindow, dialog, nativeTheme, net, powerMonitor, session } from 'electron'
import { IPC } from '@shared/ipc'
import { attachContextMenu } from './context-menu'
import {
  registerComposeIpc,
  registerContactsIpc,
  registerFilesIpc,
  registerIpc,
  registerOrganizeIpc,
  registerM12Ipc,
  registerNoticeIpc,
  registerMailboxIpc,
  registerReminderIpc,
  registerStatsIpc,
  registerSupportIpc
} from './ipc/register'
import { SentLinks } from './services/compose/file-links'
import { arch, release } from 'node:os'
import { onNoteError } from './services/diagnostics/recent-errors'
import { UsageStats } from './services/stats/usage-stats'
import { attachUsageCounter, countFeature } from './services/stats/usage'
import { ReplyReminders } from './services/compose/reply-reminders'
import { HostherNotices } from './services/notices/hosther-notices'
import { InvoiceSorter } from './services/mail/invoice-sorter'
import { ScheduledSender } from './services/compose/scheduled-sender'
import { waitingMessage } from './services/compose/scheduled-mime'
import { ContactsService } from './services/contacts/contacts-service'
import { ComposeService } from './services/compose/compose-service'
import { logFilePath, logger } from './services/diagnostics/logger'
import { MessageCache } from './services/mail/message-cache'
import {
  handleLinkClick,
  handleMessageProtocol,
  isLinkUrl,
  isMessageUrl,
  registerMessageScheme
} from './services/mail/message-protocol'
import { MailSession } from './services/mail/mail-session'
import { ApiServerResolver, HOSTHER_MAIL_SERVERS } from './services/server-resolver'
import { apiBaseUrl, HostherApiClient } from './services/hosther-api/client'
import { RecoveryHints } from './services/auth/recovery-hints'
import { join } from 'node:path'
import { applyAppSecurity, createMainWindow } from './window'
import { loadAppPrefs } from './services/app-prefs'

// Privileged schemes must be registered before the app is ready.
registerMessageScheme()

function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const apiBase = apiBaseUrl(import.meta.env.MAIN_VITE_HOSTHER_API)
  const apiFetch = (url: string, init: RequestInit) => net.fetch(url, init)

  const cache = new MessageCache()
  const resolver = new ApiServerResolver(apiBase, apiFetch, HOSTHER_MAIL_SERVERS, (msg, data) =>
    logger.warn(msg, data)
  )
  const hostherApi = new HostherApiClient(
    apiBase,
    // Chunks of large files are bytes (M19); everything else is JSON text.
    (url, init) => net.fetch(url, init as RequestInit),
    () => net.isOnline(),
    (msg, data) => logger.warn(msg, data)
  )
  let sortInvoices = () => undefined as void
  let usageStats: UsageStats | null = null
  let checkReplies = () => undefined as void
  // accountHost is only called once the app runs, after mailSession exists.
  const notices = new HostherNotices({
    accountHost: () => mailSession.currentAccount?.server.imapHost ?? null,
    broadcast: (status) => broadcast(IPC.evtNotices, status)
  })
  const mailSession = new MailSession(resolver, cache, {
    changed: (folder) => {
      broadcast(IPC.evtMailChanged, folder)
      if (folder === 'INBOX') {
        sortInvoices()
        checkReplies()
      }
    },
    connection: (state) => {
      notices.connection(state)
      broadcast(IPC.evtConnection, state)
    },
    sessionExpired: (info) => broadcast(IPC.evtSessionExpired, info),
    accounts: (list) => broadcast(IPC.evtAccounts, list)
  })

  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(async () => {
    // Theme first, so the first window paints in the right colors.
    nativeTheme.themeSource = (await loadAppPrefs()).theme
    logger.info('app start', { version: app.getVersion(), platform: process.platform })
    // Printed to the console too, so the log location is visible in development.
    logger.info('log file', { path: logFilePath() })
    applyAppSecurity({
      isAllowedFrameUrl: isMessageUrl,
      isLinkUrl,
      onLinkClicked: (url, contents) => {
        handleLinkClick(url, contents, cache).catch((err) =>
          logger.error('link handling failed', err)
        )
      }
    })
    handleMessageProtocol(cache)
    registerIpc(mailSession)
    registerOrganizeIpc(mailSession)
    const contacts = new ContactsService()
    const compose = new ComposeService(mailSession, cache, (account, recipients) =>
      contacts.storeFor(account).collect(recipients)
    )
    registerComposeIpc(compose, mailSession, cache)
    registerSupportIpc(mailSession, compose, resolver)
    registerMailboxIpc(
      mailSession,
      hostherApi,
      new RecoveryHints(join(app.getPath('userData'), 'recovery-hints.json'))
    )
    registerContactsIpc(contacts, mailSession)
    const invoices = new InvoiceSorter(mailSession, {
      sorted: (count) => {
        countFeature('invoices', count)
        broadcast(IPC.evtInvoicesSorted, count)
      },
      found: (count) => broadcast(IPC.evtInvoicesFound, count)
    })
    sortInvoices = () => invoices.run()
    mailSession.onSessionStart(() => invoices.run())
    const scheduled = new ScheduledSender(
      mailSession,
      {
        missed: (list) => broadcast(IPC.evtScheduledMissed, list),
        sent: (subject) => broadcast(IPC.evtScheduledSent, subject),
        failed: (subject) => broadcast(IPC.evtScheduledFailed, subject)
      },
      (account, recipients) => contacts.storeFor(account).collect(recipients)
    )
    compose.onScheduled = () => scheduled.tick()
    registerM12Ipc(mailSession, invoices, scheduled)
    const reminders = new ReplyReminders(mailSession, {
      due: (list) => broadcast(IPC.evtRemindersDue, list)
    })
    checkReplies = () => reminders.run()
    compose.onDelivered = (account, sent) => reminders.add(account, sent)
    scheduled.onDelivered = (account, sent) => reminders.add(account, sent)
    mailSession.reminderFor = (account, messageId) => reminders.dueFor(account, messageId)
    registerReminderIpc(reminders)
    // Large files as links (M19).
    const sentLinks = new SentLinks(
      join(app.getPath('userData'), 'pending-file-links.json'),
      hostherApi,
      (email) => mailSession.credentialsFor(email)
    )
    compose.files = { api: hostherApi, sent: sentLinks }
    compose.onAttachmentsChanged = (composeId, attachments) =>
      broadcast(IPC.evtComposeAttachments, { composeId, attachments })
    scheduled.onLinksSent = (account, ids) => sentLinks.markSent(account, ids)
    mailSession.fileLinkPrefix = hostherApi.fileLinkPrefix
    mailSession.onSessionStart(() => void sentLinks.retry())
    setInterval(() => void sentLinks.retry(), 15 * 60_000).unref()
    registerFilesIpc(mailSession, hostherApi)
    registerNoticeIpc(notices)
    const stats = new UsageStats({
      dir: app.getPath('userData'),
      post: (path, body) => hostherApi.postData(path, body),
      now: () => new Date(),
      app: {
        version: app.getVersion(),
        os: process.platform,
        osVersion: release(),
        arch: arch()
      },
      mailboxCount: () => mailSession.accountEmails.length,
      log: (msg, data) => logger.warn(msg, data)
    })
    await stats.load()
    usageStats = stats
    attachUsageCounter((feature, n) => stats.count(feature, n))
    onNoteError((code) => stats.error(code))
    registerStatsIpc(stats, mailSession)
    mailSession.onSessionStart(() => stats.used())
    // Finished weeks go out shortly after start and every few hours while the app runs.
    const flushStats = () => void stats.flush().catch((err) => logger.warn('statistics', err))
    setTimeout(flushStats, 60_000)
    setInterval(flushStats, 6 * 60 * 60_000)
    mailSession.onLoginTrouble = () => notices.loginTrouble()
    mailSession.onSessionStart(() => notices.sessionChanged())
    mailSession.onLogout(() => notices.sessionChanged())
    notices.start()
    mailSession.onSendersListed = (account, senders) => {
      contacts
        .storeFor(account)
        .rememberSenders(senders)
        .catch((err) => logger.warn('remembering senders failed', err))
    }
    mailSession.isTrustedSender = (account, email) =>
      account ? contacts.storeFor(account).isTrusted(email) : Promise.resolve(false)
    app.on('web-contents-created', (_e, contents) => attachContextMenu(contents))
    setSpellCheckLanguages()
    const warnOnClose = (win: BrowserWindow) =>
      win.on('close', (e) => {
        if (!mailSession.currentAccount || scheduled.waiting === 0) return
        const choice = dialog.showMessageBoxSync(win, {
          type: 'warning',
          buttons: ['Nie zamykaj', 'Zamknij mimo to'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
          title: 'Hosther Mail',
          message: waitingMessage(scheduled.waiting),
          detail:
            'Program musi być włączony o zaplanowanej godzinie, żeby je wysłać. Możesz go zminimalizować zamiast zamykać.'
        })
        if (choice === 0) e.preventDefault()
      })
    warnOnClose(createMainWindow())

    powerMonitor.on('resume', () => {
      logger.info('system resumed')
      mailSession.wake()
      scheduled.tick()
      void notices.refresh()
      stats.used()
      flushStats()
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) warnOnClose(createMainWindow())
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    void usageStats?.save()
    void mailSession.shutdown()
  })
}

/** Polish first, English as a fallback. On Windows the OS spellchecker is used automatically. */
function setSpellCheckLanguages(): void {
  if (process.platform === 'win32' || process.platform === 'darwin') return
  const available = new Set(session.defaultSession.availableSpellCheckerLanguages)
  const wanted = ['pl', 'pl-PL', 'en-US'].filter((l) => available.has(l))
  if (wanted.length > 0) session.defaultSession.setSpellCheckerLanguages(wanted)
}
