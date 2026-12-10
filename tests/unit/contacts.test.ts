import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { AddressBook, Contact } from '@shared/ipc'
import { fold, suggestRecipients } from '../../src/main/services/contacts/suggest'

const dir = mkdtempSync(join(tmpdir(), 'hm-contacts-'))
let failDecrypt = false

vi.mock('electron', () => ({
  app: { getPath: () => dir },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'dpapi',
    // Fake "encryption": reversible, and visibly not plain JSON on disk.
    encryptStringAsync: async (s: string) => Buffer.from(s).reverse(),
    decryptStringAsync: async (b: Buffer) => {
      if (failDecrypt) throw new Error('cannot decrypt')
      return { result: Buffer.from(b).reverse().toString(), shouldReEncrypt: false }
    }
  }
}))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined }
}))

const { ContactStore } = await import('../../src/main/services/contacts/contact-store')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const contact = (id: string, name: string, emails: string[], groupIds: string[] = []): Contact => ({
  id,
  name,
  emails,
  phone: '',
  company: '',
  note: '',
  groupIds
})

describe('fold', () => {
  it('ignores case and Polish diacritics', () => {
    expect(fold('Łukasz Żółć')).toBe('lukasz zolc')
  })
})

describe('suggestRecipients', () => {
  const book: AddressBook = {
    trustedSenders: [],
    knownSenders: [],
    contacts: [
      contact('1', 'Łukasz Nowak', ['lukasz@firma.pl', 'l.nowak@prywatny.pl'], ['g1']),
      contact('2', 'Anna Kowalska', ['anna@firma.pl'], ['g1']),
      contact('3', 'Zenon', ['zenon@x.pl'])
    ],
    groups: [
      { id: 'g1', name: 'Księgowość' },
      { id: 'g2', name: 'Pusta' }
    ],
    collected: [
      { email: 'rzadko@klient.pl', count: 1, lastUsed: '2026-01-01T00:00:00Z' },
      { email: 'czesto@klient.pl', count: 30, lastUsed: '2026-11-20T00:00:00Z' },
      { email: 'anna@firma.pl', count: 99, lastUsed: '2026-11-26T00:00:00Z' }
    ]
  }
  const now = Date.parse('2026-11-27T00:00:00Z')

  it('finds contacts by any name word without diacritics, every address', () => {
    // A name match offers every address of the contact, so the user can pick one.
    const s = suggestRecipients(book, 'luk', now)
    expect(s).toEqual([
      { kind: 'contact', id: '1', name: 'Łukasz Nowak', email: 'lukasz@firma.pl' },
      { kind: 'contact', id: '1', name: 'Łukasz Nowak', email: 'l.nowak@prywatny.pl' }
    ])
    expect(
      suggestRecipients(book, 'nowak', now).map((x) => x.kind === 'contact' && x.email)
    ).toEqual(['lukasz@firma.pl', 'l.nowak@prywatny.pl'])
  })

  it('finds by domain', () => {
    // lukasz@firma.pl and anna@firma.pl (the collected anna@firma.pl is not repeated)
    expect(suggestRecipients(book, 'firma', now)).toHaveLength(2)
  })

  it('suggests groups with their members, skipping empty groups', () => {
    expect(suggestRecipients(book, 'ksie', now)).toEqual([
      { kind: 'group', id: 'g1', name: 'Księgowość', emails: ['lukasz@firma.pl', 'anna@firma.pl'] }
    ])
    expect(suggestRecipients(book, 'pusta', now)).toEqual([])
  })

  it('ranks collected addresses by use and does not repeat contacts', () => {
    const s = suggestRecipients(book, 'k', now)
    // "Kowalska" contact first; "anna@firma.pl" collected is not repeated
    expect(s[0]).toMatchObject({ kind: 'contact', name: 'Anna Kowalska' })
    expect(
      suggestRecipients(book, 'klient', now).map((x) => x.kind === 'collected' && x.email)
    ).toEqual(['czesto@klient.pl', 'rzadko@klient.pl'])
  })

  it('returns nothing for an empty query and at most 8 results', () => {
    expect(suggestRecipients(book, '  ', now)).toEqual([])
    const many: AddressBook = {
      trustedSenders: [],
      knownSenders: [],
      contacts: Array.from({ length: 20 }, (_, i) =>
        contact(String(i), `Jan ${i}`, [`jan${i}@x.pl`])
      ),
      groups: [],
      collected: []
    }
    expect(suggestRecipients(many, 'jan', now)).toHaveLength(8)
  })
})

describe('ContactStore', () => {
  it('saves encrypted and reads back', async () => {
    const a = new ContactStore('a@hosther.pl')
    await a.saveContact(contact('', 'Jan', ['jan@x.pl']))
    const files = readdirSync(join(dir, 'contacts'))
    expect(files).toHaveLength(1)
    expect(files[0]).not.toContain('hosther')
    const b = new ContactStore('a@hosther.pl')
    expect((await b.get()).contacts.map((c) => c.name)).toEqual(['Jan'])
  })

  it('collects recipients, counts repeats, skips known contacts', async () => {
    const s = new ContactStore('b@hosther.pl')
    await s.saveContact(contact('', 'Znany', ['znany@x.pl']))
    await s.collect(['nowy@x.pl', 'znany@x.pl'])
    await s.collect(['NOWY@x.pl'])
    expect((await s.get()).collected).toMatchObject([{ email: 'nowy@x.pl', count: 2 }])
  })

  it('promoting a collected address makes it a contact and removes it from collected', async () => {
    const s = new ContactStore('c@hosther.pl')
    await s.collect(['klient@x.pl'])
    const book = await s.promoteCollected('klient@x.pl')
    expect(book.contacts.map((c) => c.emails[0])).toEqual(['klient@x.pl'])
    expect(book.collected).toEqual([])
  })

  it('addSender does not duplicate a known address', async () => {
    const s = new ContactStore('d@hosther.pl')
    expect(await s.addSender('Jan', 'jan@x.pl')).toBe(true)
    expect(await s.addSender('Jan K.', 'JAN@x.pl')).toBe(false)
    expect((await s.get()).contacts).toHaveLength(1)
  })

  it('removing a group removes it from contacts; duplicate group names are refused', async () => {
    const s = new ContactStore('e@hosther.pl')
    let book = await s.saveGroup({ id: '', name: 'Klienci' })
    const gid = book.groups[0]!.id
    await s.saveContact(contact('', 'Jan', ['jan@x.pl'], [gid]))
    await expect(s.saveGroup({ id: '', name: 'klienci' })).rejects.toMatchObject({
      appCode: 'GROUP_EXISTS'
    })
    book = await s.removeGroup(gid)
    expect(book.contacts[0]!.groupIds).toEqual([])
  })

  it('an unreadable file is set aside, never overwritten', async () => {
    const s0 = new ContactStore('f@hosther.pl')
    await s0.saveContact(contact('', 'Stary', ['stary@x.pl']))
    const [file] = readdirSync(join(dir, 'contacts')).filter((f) => !f.includes('unreadable'))
    failDecrypt = true
    const s = new ContactStore('f@hosther.pl')
    expect((await s.get()).contacts).toEqual([])
    failDecrypt = false
    await s.saveContact(contact('', 'Nowy', ['nowy@x.pl']))
    const aside = readdirSync(join(dir, 'contacts')).filter((f) => f.includes('unreadable'))
    expect(aside.length).toBeGreaterThan(0)
    expect(existsSync(join(dir, 'contacts', file!))).toBe(true)
  })
})

describe('trusted senders', () => {
  it('trusts, checks case-insensitively and untrusts', async () => {
    const s = new ContactStore('trust@hosther.pl')
    expect(await s.trust('Newsletter@Sklep.pl')).toEqual(['newsletter@sklep.pl'])
    expect(await s.isTrusted('NEWSLETTER@sklep.pl')).toBe(true)
    expect(await s.untrust('newsletter@sklep.pl')).toEqual([])
    expect(await s.isTrusted('newsletter@sklep.pl')).toBe(false)
  })
})
