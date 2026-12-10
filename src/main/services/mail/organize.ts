import type { ImapFlow } from 'imapflow'
import type { FolderInfo, Quota } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { childPath, cleanFolderName, renamedPath } from './folder-names'
import { buildFolderList } from './folders'

const LOCK_TIMEOUT = 30_000

interface FolderContext {
  folders: FolderInfo[]
  prefix: string
  delimiter: string
}

async function folderContext(client: ImapFlow): Promise<FolderContext> {
  const raw = await client.list()
  const prefix = client.namespace?.prefix ?? ''
  const delimiter = client.namespace?.delimiter ?? raw.find((f) => f.delimiter)?.delimiter ?? '.'
  return { folders: buildFolderList(raw, prefix), prefix, delimiter }
}

function specialPath(ctx: FolderContext, kind: 'trash' | 'junk'): string | null {
  return ctx.folders.find((f) => f.special === kind)?.path ?? null
}

function sameFolder(a: string, b: string): boolean {
  return a.toLocaleLowerCase('pl') === b.toLocaleLowerCase('pl')
}

/**
 * Moving needs MOVE, or UIDPLUS for the COPY + UID EXPUNGE fallback. Without either,
 * the fallback's plain EXPUNGE would also remove other messages marked as deleted.
 */
function assertCanMove(client: ImapFlow): void {
  if (!client.capabilities.has('MOVE') && !client.capabilities.has('UIDPLUS')) {
    throw new AppError('MOVE_NOT_SUPPORTED')
  }
}

function range(uids: number[]): string {
  return uids.join(',')
}

export async function moveMessages(
  client: ImapFlow,
  folder: string,
  uids: number[],
  to: string
): Promise<void> {
  if (sameFolder(folder, to)) return
  assertCanMove(client)
  const ctx = await folderContext(client)
  if (!ctx.folders.some((f) => f.path === to)) throw new AppError('FOLDER_NOT_FOUND')
  const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    const res = await client.messageMove(range(uids), to, { uid: true })
    if (!res) throw new AppError('UNKNOWN', 'move failed')
  } finally {
    lock.release()
  }
}

export async function setFlag(
  client: ImapFlow,
  folder: string,
  uids: number[],
  flag: 'seen' | 'flagged',
  value: boolean
): Promise<void> {
  const imapFlag = flag === 'seen' ? '\\Seen' : '\\Flagged'
  const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    if (value) await client.messageFlagsAdd(range(uids), [imapFlag], { uid: true })
    else await client.messageFlagsRemove(range(uids), [imapFlag], { uid: true })
  } finally {
    lock.release()
  }
}

/**
 * "Usuń": moves to Trash. Only messages already in Trash or Spam are removed
 * permanently (the window asks first). Returns which of the two happened.
 */
export async function deleteMessages(
  client: ImapFlow,
  folder: string,
  uids: number[]
): Promise<{ permanent: boolean }> {
  const ctx = await folderContext(client)
  const kind = ctx.folders.find((f) => f.path === folder)?.special
  if (kind === 'trash' || kind === 'junk') {
    // Removing single messages needs UID EXPUNGE (UIDPLUS); plain EXPUNGE would take others too.
    if (!client.capabilities.has('UIDPLUS')) throw new AppError('MOVE_NOT_SUPPORTED')
    const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
    try {
      await client.messageDelete(range(uids), { uid: true })
    } finally {
      lock.release()
    }
    return { permanent: true }
  }
  const trash = specialPath(ctx, 'trash')
  if (!trash) throw new AppError('NO_TRASH_FOLDER')
  await moveMessages(client, folder, uids, trash)
  return { permanent: false }
}

/** Permanently removes every message in Trash or Spam. Other folders are refused. */
export async function emptyFolder(client: ImapFlow, folder: string): Promise<void> {
  const ctx = await folderContext(client)
  const kind = ctx.folders.find((f) => f.path === folder)?.special
  if (kind !== 'trash' && kind !== 'junk') throw new AppError('FOLDER_NOT_EDITABLE')
  const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    if (client.mailbox && client.mailbox.exists > 0) await client.messageDelete('1:*')
  } finally {
    lock.release()
  }
}

export async function createFolder(
  client: ImapFlow,
  parent: string | null,
  rawName: string
): Promise<string> {
  const ctx = await folderContext(client)
  const name = cleanFolderName(rawName, ctx.delimiter)
  if (!name) throw new AppError('INVALID_FOLDER_NAME')
  if (parent !== null) {
    const p = ctx.folders.find((f) => f.path === parent)
    // New folders go at the top or inside user folders, never inside system folders.
    if (!p || !p.editable) throw new AppError('FOLDER_NOT_EDITABLE')
  }
  const path = childPath(parent, name, ctx.prefix, ctx.delimiter)
  if (ctx.folders.some((f) => sameFolder(f.path, path))) throw new AppError('FOLDER_EXISTS')
  await client.mailboxCreate(path)
  // Subscribed folders also show up in webmail (Roundcube shows only subscribed ones).
  await client.mailboxSubscribe(path).catch(() => undefined)
  return path
}

/**
 * A top-level folder the program itself uses ("Faktury", "Zaplanowane"): an existing
 * one with that name (any case) is reused, otherwise it is created and subscribed.
 */
export async function ensureFolder(client: ImapFlow, name: string): Promise<string> {
  const ctx = await folderContext(client)
  const existing = ctx.folders.find((f) => f.editable && f.depth === 0 && sameFolder(f.name, name))
  if (existing) return existing.path
  const path = childPath(null, name, ctx.prefix, ctx.delimiter)
  await client.mailboxCreate(path)
  await client.mailboxSubscribe(path).catch(() => undefined)
  return path
}

export async function renameFolder(
  client: ImapFlow,
  path: string,
  rawName: string
): Promise<string> {
  const ctx = await folderContext(client)
  const folder = ctx.folders.find((f) => f.path === path)
  if (!folder || !folder.editable) throw new AppError('FOLDER_NOT_EDITABLE')
  const name = cleanFolderName(rawName, ctx.delimiter)
  if (!name) throw new AppError('INVALID_FOLDER_NAME')
  const newPath = renamedPath(path, name, ctx.delimiter)
  if (newPath === path) return path
  if (ctx.folders.some((f) => sameFolder(f.path, newPath) && f.path !== path)) {
    throw new AppError('FOLDER_EXISTS')
  }
  await client.mailboxRename(path, newPath)
  await client.mailboxSubscribe(newPath).catch(() => undefined)
  return newPath
}

/** Moves the folder's messages to Trash, then removes the (now empty) folder. */
export async function deleteFolder(client: ImapFlow, path: string): Promise<void> {
  const ctx = await folderContext(client)
  const folder = ctx.folders.find((f) => f.path === path)
  if (!folder || !folder.editable) throw new AppError('FOLDER_NOT_EDITABLE')
  if (folder.hasChildren) throw new AppError('FOLDER_HAS_SUBFOLDERS')
  const trash = specialPath(ctx, 'trash')
  if (!trash) throw new AppError('NO_TRASH_FOLDER')

  const lock = await client.getMailboxLock(path, { acquireTimeout: LOCK_TIMEOUT })
  try {
    if (client.mailbox && client.mailbox.exists > 0) {
      assertCanMove(client)
      const res = await client.messageMove('1:*', trash)
      if (!res) throw new AppError('UNKNOWN', 'moving folder contents to trash failed')
    }
  } finally {
    lock.release()
  }
  await client.mailboxDelete(path)
}

/** Mailbox usage from the server (IMAP QUOTA), or null when the server reports none. */
export async function getQuota(client: ImapFlow): Promise<Quota | null> {
  if (!client.capabilities.has('QUOTA')) return null
  const q = await client.getQuota('INBOX')
  if (!q || !q.storage || typeof q.storage.usage !== 'number') return null
  return { used: q.storage.usage, limit: q.storage.limit ?? null }
}
