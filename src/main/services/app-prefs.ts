import { app, nativeTheme } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Theme } from '@shared/fonts'
import { logger } from './diagnostics/logger'

// Preferences of the app itself (not of an account): they apply before anyone logs in,
// e.g. the theme of the login screen.

interface AppPrefs {
  theme: Theme
}

const DEFAULTS: AppPrefs = { theme: 'system' }

function prefsPath(): string {
  return join(app.getPath('userData'), 'app-prefs.json')
}

const isTheme = (v: unknown): v is Theme => v === 'system' || v === 'light' || v === 'dark'

export async function loadAppPrefs(): Promise<AppPrefs> {
  try {
    const raw = JSON.parse(await readFile(prefsPath(), 'utf8')) as Partial<AppPrefs>
    return { theme: isTheme(raw.theme) ? raw.theme : DEFAULTS.theme }
  } catch {
    return { ...DEFAULTS }
  }
}

/** Light, dark or as in Windows; everything (pages, menus, dialogs) follows. */
export async function applyTheme(theme: Theme): Promise<void> {
  nativeTheme.themeSource = theme
  try {
    await writeFile(prefsPath(), JSON.stringify({ theme } satisfies AppPrefs), 'utf8')
  } catch (err) {
    logger.warn('saving app preferences failed', err)
  }
}
