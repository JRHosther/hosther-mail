import { app, BrowserWindow } from 'electron'
import { registerIpc } from './ipc/register'
import { logger } from './services/diagnostics/logger'
import { MailSession } from './services/mail/mail-session'
import { parseServerMap, StaticServerResolver } from './services/server-resolver'
import { applyAppSecurity, createMainWindow } from './window'

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const { map, invalid } = parseServerMap(import.meta.env.MAIN_VITE_SERVER_MAP)
  if (invalid.length > 0) logger.warn('invalid server map entries ignored', invalid)
  if (map.size === 0) logger.warn('server map is empty: no domain can log in')

  const mailSession = new MailSession(new StaticServerResolver(map))

  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    logger.info('app start', { version: app.getVersion(), platform: process.platform })
    applyAppSecurity()
    registerIpc(mailSession)
    createMainWindow()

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
