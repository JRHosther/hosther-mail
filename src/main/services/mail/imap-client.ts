import { ImapFlow } from 'imapflow'
import type { MessageSummary } from '@shared/ipc'
import type { ServerInfo } from '../server-resolver'

const INBOX_PAGE_SIZE = 50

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

/**
 * Lists the newest INBOX messages. The mailbox is opened read-only (EXAMINE),
 * so listing never changes flags on the server.
 */
export async function listInbox(client: ImapFlow): Promise<MessageSummary[]> {
  const lock = await client.getMailboxLock('INBOX', { readOnly: true, acquireTimeout: 30_000 })
  try {
    const mailbox = client.mailbox
    const exists = mailbox ? mailbox.exists : 0
    if (exists === 0) return []

    const start = Math.max(1, exists - INBOX_PAGE_SIZE + 1)
    const out: MessageSummary[] = []
    for await (const msg of client.fetch(`${start}:*`, {
      uid: true,
      envelope: true,
      flags: true,
      internalDate: true
    })) {
      const from = msg.envelope?.from?.[0]
      const date = msg.envelope?.date ?? msg.internalDate
      out.push({
        uid: msg.uid,
        fromName: from?.name ?? '',
        fromAddress: from?.address ?? '',
        subject: msg.envelope?.subject ?? '',
        date: toIso(date),
        seen: msg.flags?.has('\\Seen') ?? false
      })
    }
    out.sort((a, b) => b.date.localeCompare(a.date))
    return out
  } finally {
    lock.release()
  }
}

function toIso(value: Date | string | undefined): string {
  const d = value instanceof Date ? value : value ? new Date(value) : null
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date(0).toISOString()
}
