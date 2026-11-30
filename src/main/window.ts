import { BrowserWindow, app, session, type WebContents, nativeTheme } from 'electron'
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

export interface FramePolicy {
  /** Sub-frame URLs that may load (sanitized message bodies). */
  isAllowedFrameUrl(url: string): boolean
  /** Sub-frame URLs that represent a clicked link: blocked, then handed to this callback. */
  isLinkUrl(url: string): boolean
  onLinkClicked(url: string, contents: WebContents): void
}

/** Process-wide hardening: deny permissions, block webviews, new windows and navigation. */
export function applyAppSecurity(frames: FramePolicy): void {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (e, url) => {
      if (!isTrustedRendererUrl(url)) e.preventDefault()
    })
    contents.on('will-frame-navigate', (e) => {
      if (e.isMainFrame) return // covered by will-navigate
      if (frames.isLinkUrl(e.url)) {
        e.preventDefault()
        frames.onLinkClicked(e.url, contents)
        return
      }
      if (!frames.isAllowedFrameUrl(e.url) && e.url !== 'about:blank') e.preventDefault()
    })
  })
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    // Matches the app background, so there is no white flash before the page paints.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1319' : '#fbf6f3',
    minWidth: 900,
    minHeight: 560,
    show: false,
    title: 'Hosther Mail',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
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
