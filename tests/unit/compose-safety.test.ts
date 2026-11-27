import type { ImapFlow } from 'imapflow'
import { describe, expect, it, vi } from 'vitest'
import { deleteDraftVersion } from '../../src/main/services/mail/imap-client'
import { sanitizeOutgoingHtml } from '../../src/main/services/compose/outgoing-html'
import { isValidEmail, splitRecipients } from '../../src/renderer/src/recipients'

const DRAFT_ID = '3f2b8c1e-6a7d-4e2f-9b10-1c2d3e4f5a6b'

function fakeClient(opts: { uidplus?: boolean; uidValidity?: string; header?: string }) {
  const messageDelete = vi.fn<(range: string, opts: { uid: boolean }) => Promise<boolean>>(
    async () => true
  )
  const client = {
    capabilities: new Map(opts.uidplus === false ? [] : [['UIDPLUS', true]]),
    mailbox: { uidValidity: BigInt(opts.uidValidity ?? '100') },
    getMailboxLock: vi.fn<() => Promise<{ release(): void }>>(async () => ({
      release: () => undefined
    })),
    fetchOne: vi.fn<() => Promise<{ headers: Buffer }>>(async () => ({
      headers: Buffer.from(opts.header ?? `X-Hosther-Draft-Id: ${DRAFT_ID}\r\n`)
    })),
    messageDelete
  }
  return { client: client as unknown as ImapFlow, messageDelete }
}

const target = { folder: 'INBOX.Drafts', uid: 42, uidValidity: '100' }

describe('deleteDraftVersion (the only delete operation in the app)', () => {
  it('deletes our own previous draft version', async () => {
    const { client, messageDelete } = fakeClient({})
    expect(await deleteDraftVersion(client, target, DRAFT_ID, false)).toBe(true)
    expect(messageDelete).toHaveBeenCalledWith('42', { uid: true })
  })

  it('refuses without UIDPLUS (EXPUNGE could remove other messages)', async () => {
    const { client, messageDelete } = fakeClient({ uidplus: false })
    expect(await deleteDraftVersion(client, target, DRAFT_ID, false)).toBe(false)
    expect(messageDelete).not.toHaveBeenCalled()
  })

  it('refuses when UIDVALIDITY changed (the UID may now be another message)', async () => {
    const { client, messageDelete } = fakeClient({ uidValidity: '999' })
    expect(await deleteDraftVersion(client, target, DRAFT_ID, false)).toBe(false)
    expect(messageDelete).not.toHaveBeenCalled()
  })

  it('refuses a message that is not ours', async () => {
    const { client, messageDelete } = fakeClient({ header: 'Subject: something else\r\n' })
    expect(await deleteDraftVersion(client, target, DRAFT_ID, false)).toBe(false)
    expect(messageDelete).not.toHaveBeenCalled()
  })

  it('replaces a draft the user opened even without our header', async () => {
    const { client, messageDelete } = fakeClient({ header: '' })
    expect(await deleteDraftVersion(client, target, DRAFT_ID, true)).toBe(true)
    expect(messageDelete).toHaveBeenCalledOnce()
  })
})

describe('recipients', () => {
  it('splits pasted lists and "Name <address>" forms', () => {
    expect(
      splitRecipients('Jan Kowalski <jan@firma.pl>; anna@firma.pl, ola@x.pl\nmailto:ewa@y.pl')
    ).toEqual(['jan@firma.pl', 'anna@firma.pl', 'ola@x.pl', 'ewa@y.pl'])
  })

  it('validates addresses', () => {
    expect(isValidEmail('jan@firma.pl')).toBe(true)
    expect(isValidEmail('jan@firma')).toBe(false)
    expect(isValidEmail('jan firma@x.pl')).toBe(false)
    expect(isValidEmail('jan@@x.pl')).toBe(false)
  })
})

describe('sanitizeOutgoingHtml image modes', () => {
  const html = '<p><img src="data:image/png;base64,iVBORw0KGgo="><img src="https://x.pl/a.png"></p>'

  it('keep: leaves data: images for a stored quote', async () => {
    const out = await sanitizeOutgoingHtml(html, 'hosther.pl', { images: 'keep' })
    expect(out.inline).toHaveLength(0)
    expect(out.html).toContain('data:image/png')
  })

  it('drop: removes all images (signatures)', async () => {
    const out = await sanitizeOutgoingHtml(html, 'hosther.pl', { images: 'drop' })
    expect(out.html).not.toContain('<img')
  })
})
