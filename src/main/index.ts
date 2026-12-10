import { app, BrowserWindow, nativeTheme, net, powerMonitor, session } from 'electron'
import { IPC } from '@shared/ipc'
import { attachContextMenu } from './context-menu'
import {
  registerComposeIpc,
  registerContactsIpc,
  registerIpc,
  registerOrganizeIpc,
  registerMailboxIpc,
  registerSupportIpc
} from './ipc/register'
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
    apiFetch,
    () => net.isOnline(),
    (msg, data) => logger.warn(msg, data)
  )
  const mailSession = new MailSession(resolver, cache, {
    changed: (folder) => broadcast(IPC.evtMailChanged, folder),
    connection: (state) => broadcast(IPC.evtConnection, state),
    sessionExpired: () => broadcast(IPC.evtSessionExpired)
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
    registerMailboxIpc(mailSession, hostherApi)
    registerContactsIpc(contacts, mailSession)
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
    createMainWindow()

    powerMonitor.on('resume', () => {
      logger.info('system resumed')
      mailSession.wake()
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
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
