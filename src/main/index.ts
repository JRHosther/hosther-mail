import { app, BrowserWindow, powerMonitor } from 'electron'
import { IPC } from '@shared/ipc'
import { registerIpc } from './ipc/register'
import { logger } from './services/diagnostics/logger'
import { MessageCache } from './services/mail/message-cache'
import {
  handleLinkClick,
  handleMessageProtocol,
  isLinkUrl,
  isMessageUrl,
  registerMessageScheme
} from './services/mail/message-protocol'
import { MailSession } from './services/mail/mail-session'
import { parseServerMap, StaticServerResolver } from './services/server-resolver'
import { applyAppSecurity, createMainWindow } from './window'

// Privileged schemes must be registered before the app is ready.
registerMessageScheme()

function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const { map, invalid } = parseServerMap(import.meta.env.MAIN_VITE_SERVER_MAP)
  if (invalid.length > 0) logger.warn('invalid server map entries ignored', invalid)
  if (map.size === 0) logger.warn('server map is empty: no domain can log in')

  const cache = new MessageCache()
  const mailSession = new MailSession(new StaticServerResolver(map), cache, {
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

  app.whenReady().then(() => {
    logger.info('app start', { version: app.getVersion(), platform: process.platform })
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
