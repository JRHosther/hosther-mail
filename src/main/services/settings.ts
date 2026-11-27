import { app } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '@shared/ipc'
import { sanitizeOutgoingHtml } from './compose/outgoing-html'
import { logger } from './diagnostics/logger'

const DEFAULTS: Settings = { senderName: '', signatureHtml: '' }
const MAX_SIGNATURE = 20_000

type Store = Record<string, Settings>

function filePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

async function readStore(): Promise<Store> {
  try {
    const parsed = JSON.parse(await readFile(filePath(), 'utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {}
  } catch {
    return {}
  }
}

/** Per-account settings: sender name and signature. Not sensitive, stored as plain JSON. */
export async function getSettings(account: string): Promise<Settings> {
  const s = (await readStore())[account.toLowerCase()]
  return {
    senderName: typeof s?.senderName === 'string' ? s.senderName : DEFAULTS.senderName,
    signatureHtml: typeof s?.signatureHtml === 'string' ? s.signatureHtml : DEFAULTS.signatureHtml
  }
}

export async function saveSettings(account: string, input: Settings): Promise<Settings> {
  // Header-safe name: no line breaks, bounded length.
  const senderName = input.senderName
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 100)
  // The signature goes into outgoing mail, so it is cleaned like any outgoing HTML;
  // images are not supported in signatures for now.
  const cleaned = await sanitizeOutgoingHtml(input.signatureHtml.slice(0, MAX_SIGNATURE), 'local', {
    images: 'drop'
  })
  const settings = { senderName, signatureHtml: cleaned.html }
  const store = await readStore()
  store[account.toLowerCase()] = settings
  await writeFile(filePath(), JSON.stringify(store, null, 2), 'utf8')
  logger.info('settings saved')
  return settings
}
