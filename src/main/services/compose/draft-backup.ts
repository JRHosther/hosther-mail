import { app, safeStorage } from 'electron'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ComposeFields, ComposeMode } from '@shared/ipc'
import { logger } from '../diagnostics/logger'

/**
 * Local crash/offline safety net for messages being written. Everything is
 * encrypted by the OS (safeStorage); without OS encryption nothing is written,
 * because mail content must never sit on disk in plain text.
 */
export interface DraftBackupMeta {
  composeId: string
  account: string
  mode: ComposeMode
  draftId: string
  original: { folder: string; uid: number; messageId?: string; references: string[] } | null
  quoteHtml: string | null
  /** Missing in backups written before signatures moved out of the editor */
  signatureHtml?: string | null
  fields: ComposeFields
  serverDraft: {
    folder: string
    uid: number
    uidValidity: string | null
    openedByUser: boolean
  } | null
  attachments: { id: number; filename: string; contentType?: string; size: number }[]
  /** ISO 8601 */
  savedAt: string
}

const ID_RE = /^[a-f0-9-]{36}$/

function rootDir(): string {
  return join(app.getPath('userData'), 'drafts')
}

function dirOf(composeId: string): string {
  if (!ID_RE.test(composeId)) throw new Error('invalid compose id')
  return join(rootDir(), composeId)
}

async function available(): Promise<boolean> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
  return !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
}

async function writeEncrypted(path: string, data: Buffer): Promise<void> {
  const encrypted = await safeStorage.encryptStringAsync(data.toString('base64'))
  await writeFile(path, encrypted, { mode: 0o600 })
}

async function readEncrypted(path: string): Promise<Buffer> {
  const { result } = await safeStorage.decryptStringAsync(await readFile(path))
  return Buffer.from(result, 'base64')
}

export async function writeMeta(meta: DraftBackupMeta): Promise<boolean> {
  if (!(await available())) return false
  const dir = dirOf(meta.composeId)
  await mkdir(dir, { recursive: true })
  await writeEncrypted(join(dir, 'meta.bin'), Buffer.from(JSON.stringify(meta), 'utf8'))
  return true
}

/** Attachments are written once, when added, not on every keystroke. */
export async function writeAttachment(
  composeId: string,
  id: number,
  content: Buffer
): Promise<void> {
  if (!(await available())) return
  const dir = dirOf(composeId)
  await mkdir(dir, { recursive: true })
  await writeEncrypted(join(dir, `att-${id}.bin`), content)
}

export async function removeAttachment(composeId: string, id: number): Promise<void> {
  await rm(join(dirOf(composeId), `att-${id}.bin`), { force: true })
}

export async function readBackup(
  composeId: string
): Promise<{ meta: DraftBackupMeta; attachments: Map<number, Buffer> } | null> {
  try {
    const dir = dirOf(composeId)
    const meta = JSON.parse((await readEncrypted(join(dir, 'meta.bin'))).toString('utf8'))
    const attachments = new Map<number, Buffer>()
    for (const a of (meta as DraftBackupMeta).attachments) {
      try {
        attachments.set(a.id, await readEncrypted(join(dir, `att-${a.id}.bin`)))
      } catch {
        logger.warn('backup attachment missing', { id: a.id })
      }
    }
    return { meta: meta as DraftBackupMeta, attachments }
  } catch (err) {
    logger.warn('draft backup unreadable', err)
    return null
  }
}

export async function listBackups(account: string): Promise<DraftBackupMeta[]> {
  if (!(await available())) return []
  let ids: string[] = []
  try {
    ids = (await readdir(rootDir())).filter((d) => ID_RE.test(d))
  } catch {
    return []
  }
  const out: DraftBackupMeta[] = []
  for (const id of ids) {
    try {
      const meta = JSON.parse(
        (await readEncrypted(join(dirOf(id), 'meta.bin'))).toString('utf8')
      ) as DraftBackupMeta
      if (meta.account.toLowerCase() === account.toLowerCase()) out.push(meta)
    } catch {
      // A half-written or foreign backup: skip it.
    }
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export async function removeBackup(composeId: string): Promise<void> {
  await rm(dirOf(composeId), { recursive: true, force: true })
}
