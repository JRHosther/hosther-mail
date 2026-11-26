import { BrowserWindow, app, session } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEV_URL = process.env['ELECTRON_RENDERER_URL']
const RENDERER_FILE = join(HERE, '../renderer/index.html')
const PRELOAD_FILE = join(HERE, '../preload/index.cjs')

export function isTrustedRendererUrl(url: string): boolean {
  try {
    if (!app.isPackaged && DEV_URL) {
      return new URL(url).origin === new URL(DEV_URL).origin
    }
    return url.split('#')[0] === pathToFileURL(RENDERER_FILE).href
  } catch {
    return false
  }
}

/** Process-wide hardening: deny permissions, block webviews, new windows and navigation. */
export function applyAppSecurity(): void {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (e, url) => {
      if (!isTrustedRendererUrl(url)) e.preventDefault()
    })
  })
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'Hosther Mail',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())

  if (!app.isPackaged && DEV_URL) {
    void win.loadURL(DEV_URL)
  } else {
    void win.loadFile(RENDERER_FILE)
  }
  return win
}
