import { ImapFlow } from 'imapflow'
import type { FolderInfo, MessagePage, MessageSummary } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import type { ServerInfo } from '../server-resolver'
import { buildFolderList } from './folders'
import { buildSearchCriteria } from './search-query'

export const PAGE_SIZE = 50
/** Messages larger than this are not downloaded for display. */
export const MAX_MESSAGE_BYTES = 40 * 1024 * 1024
const LOCK_TIMEOUT = 30_000

export function createImapClient(server: ServerInfo, email: string, password: string): ImapFlow {
  return new ImapFlow({
    host: server.imapHost,
    port: server.imapPort,
    secure: true, // implicit TLS; there is deliberately no way to turn it off
    tls: { servername: server.imapHost, minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user: email, pass: password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 120_000
  })
}

export async function listFolders(client: ImapFlow): Promise<FolderInfo[]> {
  const raw = await client.list({ statusQuery: { messages: true, unseen: true } })
  return buildFolderList(raw, client.namespace?.prefix ?? '')
}

/**
 * Lists one page of messages, newest first, optionally only those matching a
 * search phrase. The folder is opened read-only (EXAMINE), so listing and
 * searching never change flags on the server.
 */
export async function listMessages(
  client: ImapFlow,
  folder: string,
  beforeUid?: number,
  query?: string
): Promise<MessagePage> {
  const lock = await client.getMailboxLock(folder, { readOnly: true, acquireTimeout: LOCK_TIMEOUT })
  try {
    if (!client.mailbox || client.mailbox.exists === 0) {
      return { folder, messages: [], hasMore: false, query }
    }
    const criteria = query ? buildSearchCriteria(query) : { all: true }
    let uids = (await client.search(criteria, { uid: true })) || []
    uids.sort((a, b) => a - b)
    if (beforeUid !== undefined) uids = uids.filter((u) => u < beforeUid)
    const page = uids.slice(-PAGE_SIZE)
    if (page.length === 0) return { folder, messages: [], hasMore: false, query }

    const messages: MessageSummary[] = []
    for await (const msg of client.fetch(
      page.join(','),
      { uid: true, envelope: true, flags: true, internalDate: true },
      { uid: true }
    )) {
      const from = msg.envelope?.from?.[0]
      messages.push({
        uid: msg.uid,
        fromName: from?.name ?? '',
        fromAddress: from?.address ?? '',
        subject: msg.envelope?.subject ?? '',
        date: toIso(msg.envelope?.date ?? msg.internalDate),
        seen: msg.flags?.has('\\Seen') ?? false,
        flagged: msg.flags?.has('\\Flagged') ?? false,
        warning: null
      })
    }
    messages.sort((a, b) => b.uid - a.uid)
    return { folder, messages, hasMore: uids.length > page.length, query }
  } finally {
    lock.release()
  }
}

/**
 * Downloads the raw message. FETCH BODY.PEEK[] is used, so this alone does not
 * mark the message as read.
 */
export async function fetchMessageSource(
  client: ImapFlow,
  folder: string,
  uid: number
): Promise<{ source: Buffer; seen: boolean; flags: Set<string>; uidValidity: string | null }> {
  const lock = await client.getMailboxLock(folder, { readOnly: true, acquireTimeout: LOCK_TIMEOUT })
  try {
    const meta = await client.fetchOne(
      String(uid),
      { uid: true, size: true, flags: true },
      { uid: true }
    )
    if (!meta) throw new AppError('MESSAGE_NOT_FOUND')
    if ((meta.size ?? 0) > MAX_MESSAGE_BYTES) throw new AppError('MESSAGE_TOO_LARGE')
    const full = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true })
    if (!full || !full.source) throw new AppError('MESSAGE_NOT_FOUND')
    return {
      source: full.source,
      seen: meta.flags?.has('\\Seen') ?? false,
      flags: meta.flags ?? new Set<string>(),
      uidValidity: client.mailbox ? String(client.mailbox.uidValidity) : null
    }
  } finally {
    lock.release()
  }
}

/** Sets the \Seen flag. This is a write operation (approved for M2). */
export async function markSeen(client: ImapFlow, folder: string, uid: number): Promise<void> {
  await addFlags(client, folder, uid, ['\\Seen'])
}

/** Adds flags to one message, e.g. \Answered after a reply (approved for M3). */
export async function addFlags(
  client: ImapFlow,
  folder: string,
  uid: number,
  flags: string[]
): Promise<void> {
  const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    await client.messageFlagsAdd(String(uid), flags, { uid: true })
  } finally {
    lock.release()
  }
}

/** Path of a special folder (Sent, Drafts...) or null when the server has none. */
export async function findSpecialFolder(
  client: ImapFlow,
  kind: 'sent' | 'drafts'
): Promise<string | null> {
  const folders = buildFolderList(await client.list(), client.namespace?.prefix ?? '')
  return folders.find((f) => f.special === kind)?.path ?? null
}

export interface AppendedMessage {
  folder: string
  uid: number | null
  uidValidity: string | null
}

/** Uploads a raw message to a folder (Sent copy, draft version). */
export async function appendMessage(
  client: ImapFlow,
  folder: string,
  raw: Buffer,
  flags: string[]
): Promise<AppendedMessage> {
  const res = await client.append(folder, raw, flags, new Date())
  return {
    folder,
    uid: res && res.uid ? res.uid : null,
    uidValidity: res && res.uidValidity !== undefined ? String(res.uidValidity) : null
  }
}

/**
 * Deletes one earlier draft version, only when it is safe:
 * - the server supports UIDPLUS (otherwise EXPUNGE would remove every \Deleted message),
 * - the folder's UIDVALIDITY still matches (the UID still means the same message),
 * - and the message is ours (carries our draft id) or is the draft the user opened.
 * Returns true when the message was deleted.
 */
export async function deleteDraftVersion(
  client: ImapFlow,
  target: { folder: string; uid: number; uidValidity: string | null },
  draftId: string,
  openedByUser: boolean
): Promise<boolean> {
  if (!client.capabilities.has('UIDPLUS')) return false
  const lock = await client.getMailboxLock(target.folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    const current = client.mailbox ? String(client.mailbox.uidValidity) : null
    if (target.uidValidity && current !== target.uidValidity) return false
    if (!openedByUser) {
      const msg = await client.fetchOne(
        String(target.uid),
        { uid: true, headers: ['x-hosther-draft-id'] },
        { uid: true }
      )
      const header = msg && msg.headers ? msg.headers.toString('utf8') : ''
      if (!header.toLowerCase().includes(draftId.toLowerCase())) return false
    }
    return await client.messageDelete(String(target.uid), { uid: true })
  } finally {
    lock.release()
  }
}

function toIso(value: Date | string | undefined): string {
  const d = value instanceof Date ? value : value ? new Date(value) : null
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date(0).toISOString()
}
