import { app } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { logger } from '../diagnostics/logger'
import { addQuotaSample, growthPerDay, type QuotaSample } from './storage'

/**
 * Daily mailbox size per account (plain numbers, no content), so "Dokup miejsce"
 * can suggest enough space for a year at the mailbox's own pace.
 */
type History = Record<string, QuotaSample[]>

function historyPath(): string {
  return join(app.getPath('userData'), 'quota-history.json')
}

async function readHistory(): Promise<History> {
  try {
    const raw = JSON.parse(await readFile(historyPath(), 'utf8')) as unknown
    if (!raw || typeof raw !== 'object') return {}
    const out: History = {}
    for (const [account, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue
      out[account] = list.filter(
        (s): s is QuotaSample =>
          !!s &&
          typeof (s as QuotaSample).day === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test((s as QuotaSample).day) &&
          typeof (s as QuotaSample).used === 'number' &&
          Number.isFinite((s as QuotaSample).used)
      )
    }
    return out
  } catch {
    return {}
  }
}

export async function recordQuota(account: string, used: number, now = new Date()): Promise<void> {
  const history = await readHistory()
  const key = account.toLowerCase()
  history[key] = addQuotaSample(history[key] ?? [], used, now)
  try {
    await writeFile(historyPath(), JSON.stringify(history), 'utf8')
  } catch (err) {
    logger.warn('saving quota history failed', err)
  }
}

export async function quotaGrowth(account: string, now = new Date()): Promise<number | null> {
  const history = await readHistory()
  return growthPerDay(history[account.toLowerCase()] ?? [], now)
}
