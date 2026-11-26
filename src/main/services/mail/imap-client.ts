import { ImapFlow } from 'imapflow'
import type { FolderInfo, MessagePage, MessageSummary } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import type { ServerInfo } from '../server-resolver'
import { buildFolderList } from './folders'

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
 * Lists one page of messages, newest first. The folder is opened read-only
 * (EXAMINE), so listing never changes flags on the server.
 */
export async function listMessages(
  client: ImapFlow,
  folder: string,
  beforeUid?: number
): Promise<MessagePage> {
  const lock = await client.getMailboxLock(folder, { readOnly: true, acquireTimeout: LOCK_TIMEOUT })
  try {
    if (!client.mailbox || client.mailbox.exists === 0) {
      return { folder, messages: [], hasMore: false }
    }
    let uids = (await client.search({ all: true }, { uid: true })) || []
    uids.sort((a, b) => a - b)
    if (beforeUid !== undefined) uids = uids.filter((u) => u < beforeUid)
    const page = uids.slice(-PAGE_SIZE)
    if (page.length === 0) return { folder, messages: [], hasMore: false }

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
        seen: msg.flags?.has('\\Seen') ?? false
      })
    }
    messages.sort((a, b) => b.uid - a.uid)
    return { folder, messages, hasMore: uids.length > page.length }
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
): Promise<{ source: Buffer; seen: boolean }> {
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
    return { source: full.source, seen: meta.flags?.has('\\Seen') ?? false }
  } finally {
    lock.release()
  }
}

/** Sets the \Seen flag. This is a write operation (approved for M2). */
export async function markSeen(client: ImapFlow, folder: string, uid: number): Promise<void> {
  const lock = await client.getMailboxLock(folder, { acquireTimeout: LOCK_TIMEOUT })
  try {
    await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })
  } finally {
    lock.release()
  }
}

function toIso(value: Date | string | undefined): string {
  const d = value instanceof Date ? value : value ? new Date(value) : null
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date(0).toISOString()
}
