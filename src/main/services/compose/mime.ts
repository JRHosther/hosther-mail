import { randomUUID } from 'node:crypto'
import MailComposer from 'nodemailer/lib/mail-composer'
import type { InlineImage } from './outgoing-html'

export interface OutgoingAttachment {
  filename: string
  contentType?: string
  content: Buffer
}

export interface OutgoingMessage {
  from: { name: string; address: string }
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  html: string
  text: string
  inReplyTo?: string
  references?: string[]
  attachments: OutgoingAttachment[]
  inline: InlineImage[]
  /** Extra headers, e.g. draft bookkeeping. Never user-controlled. */
  headers?: Record<string, string>
  messageId: string
  date: Date
}

export function newMessageId(fromAddress: string): string {
  const domain = fromAddress.split('@')[1] || 'hosther.mail'
  return `<${randomUUID()}@${domain}>`
}

/**
 * Builds the raw RFC 5322 message. `keepBcc` keeps the Bcc header: used for the
 * copy saved in Sent / Drafts, never for what goes to the SMTP server.
 * File and URL access is disabled: all content is passed in as buffers.
 */
export async function buildMime(msg: OutgoingMessage, keepBcc: boolean): Promise<Buffer> {
  const composer = new MailComposer({
    from: msg.from.name ? { name: msg.from.name, address: msg.from.address } : msg.from.address,
    to: msg.to,
    cc: msg.cc.length > 0 ? msg.cc : undefined,
    bcc: msg.bcc.length > 0 ? msg.bcc : undefined,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    inReplyTo: msg.inReplyTo,
    references: msg.references && msg.references.length > 0 ? msg.references : undefined,
    messageId: msg.messageId,
    date: msg.date,
    headers: msg.headers,
    attachments: [
      ...msg.attachments.map((a) => ({
        filename: a.filename,
        contentType: a.contentType,
        content: a.content
      })),
      ...msg.inline.map((i) => ({
        cid: i.cid,
        contentType: i.contentType,
        content: i.content,
        filename: `${i.cid.split('@')[0]}.${i.contentType.split('/')[1] ?? 'img'}`
      }))
    ],
    disableFileAccess: true,
    disableUrlAccess: true,
    xMailer: 'Hosther Mail'
  })
  const node = composer.compile()
  node.keepBcc = keepBcc
  return node.build()
}

/** Envelope recipients: every To, Cc and Bcc address, without duplicates. */
export function envelopeRecipients(msg: Pick<OutgoingMessage, 'to' | 'cc' | 'bcc'>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const a of [...msg.to, ...msg.cc, ...msg.bcc]) {
    const k = a.trim().toLowerCase()
    if (k && !seen.has(k)) {
      seen.add(k)
      out.push(a.trim())
    }
  }
  return out
}
