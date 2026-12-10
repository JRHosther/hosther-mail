import { app, safeStorage } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AddressBook, CollectedAddress, Contact, ContactGroup } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { logger } from '../diagnostics/logger'

const MAX_COLLECTED = 2000
const MAX_SENDERS = 3000

const empty = (): AddressBook => ({
  contacts: [],
  groups: [],
  collected: [],
  trustedSenders: [],
  knownSenders: []
})

const strings = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []

function fileFor(account: string): string {
  // The file name does not reveal the address.
  const id = createHash('sha256').update(account.toLowerCase()).digest('hex').slice(0, 32)
  return join(app.getPath('userData'), 'contacts', `${id}.bin`)
}

async function encryptionAvailable(): Promise<boolean> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
  return !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
}

/**
 * The local, encrypted address book of one account: contacts, groups and
 * collected recipient addresses. Loaded once, written after every change.
 */
export class ContactStore {
  private book: AddressBook | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly account: string) {}

  async get(): Promise<AddressBook> {
    if (this.book) return this.book
    this.book = await this.load()
    return this.book
  }

  private async load(): Promise<AddressBook> {
    if (!(await encryptionAvailable())) return empty()
    let buf: Buffer
    try {
      buf = await readFile(fileFor(this.account))
    } catch {
      return empty()
    }
    try {
      const { result } = await safeStorage.decryptStringAsync(buf)
      const parsed = JSON.parse(result) as Partial<AddressBook>
      return {
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        collected: Array.isArray(parsed.collected) ? parsed.collected : [],
        trustedSenders: strings(parsed.trustedSenders),
        knownSenders: strings(parsed.knownSenders)
      }
    } catch (err) {
      // Never lose the old data: set the unreadable file aside (it may decrypt later),
      // and start a fresh address book that can be saved normally.
      const path = fileFor(this.account)
      const aside = path.replace(/\.bin$/, `.unreadable-${Date.now()}.bin`)
      await rename(path, aside).catch(() => undefined)
      logger.warn('address book unreadable; set aside, starting a new one', err)
      return empty()
    }
  }

  private async save(): Promise<void> {
    const book = this.book
    if (!book) return
    if (!(await encryptionAvailable())) {
      logger.warn('OS encryption unavailable: address book kept in memory only')
      return
    }
    const run = async () => {
      const path = fileFor(this.account)
      await mkdir(join(path, '..'), { recursive: true })
      const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(book))
      await writeFile(path, encrypted, { mode: 0o600 })
    }
    this.writing = this.writing.then(run, run)
    await this.writing
  }

  async saveContact(input: Contact): Promise<AddressBook> {
    const book = await this.get()
    const groupIds = input.groupIds.filter((g) => book.groups.some((x) => x.id === g))
    const contact: Contact = { ...input, groupIds, id: input.id || randomUUID() }
    const i = book.contacts.findIndex((c) => c.id === contact.id)
    if (input.id && i < 0) throw new AppError('CONTACT_NOT_FOUND')
    if (i >= 0) book.contacts[i] = contact
    else book.contacts.push(contact)
    // A saved contact replaces its collected entries.
    const own = new Set(contact.emails.map((e) => e.toLowerCase()))
    book.collected = book.collected.filter((a) => !own.has(a.email.toLowerCase()))
    await this.save()
    return book
  }

  async removeContact(id: string): Promise<AddressBook> {
    const book = await this.get()
    book.contacts = book.contacts.filter((c) => c.id !== id)
    await this.save()
    return book
  }

  /** Adds a sender as a contact unless the address is already in the address book. */
  async addSender(name: string, email: string): Promise<boolean> {
    const book = await this.get()
    const key = email.toLowerCase()
    if (book.contacts.some((c) => c.emails.some((e) => e.toLowerCase() === key))) return false
    await this.saveContact({
      id: '',
      name: name.trim(),
      emails: [email],
      phone: '',
      company: '',
      note: '',
      groupIds: []
    })
    return true
  }

  async saveGroup(input: ContactGroup): Promise<AddressBook> {
    const book = await this.get()
    const name = input.name.replace(/\s+/g, ' ').trim()
    const clash = book.groups.find(
      (g) => g.id !== input.id && g.name.toLocaleLowerCase('pl') === name.toLocaleLowerCase('pl')
    )
    if (clash) throw new AppError('GROUP_EXISTS')
    const i = book.groups.findIndex((g) => g.id === input.id)
    if (input.id && i >= 0) book.groups[i] = { id: input.id, name }
    else book.groups.push({ id: randomUUID(), name })
    await this.save()
    return book
  }

  async removeGroup(id: string): Promise<AddressBook> {
    const book = await this.get()
    book.groups = book.groups.filter((g) => g.id !== id)
    for (const c of book.contacts) c.groupIds = c.groupIds.filter((g) => g !== id)
    await this.save()
    return book
  }

  /** Remembers the addresses a message was just sent to. */
  async collect(emails: string[], now: Date = new Date()): Promise<void> {
    const book = await this.get()
    const known = new Set(book.contacts.flatMap((c) => c.emails.map((e) => e.toLowerCase())))
    for (const email of emails) {
      const key = email.toLowerCase()
      if (known.has(key)) continue
      const entry = book.collected.find((a) => a.email.toLowerCase() === key)
      if (entry) {
        entry.count++
        entry.lastUsed = now.toISOString()
      } else {
        book.collected.push({ email, count: 1, lastUsed: now.toISOString() })
      }
    }
    if (book.collected.length > MAX_COLLECTED) {
      book.collected = byRecency(book.collected).slice(0, MAX_COLLECTED)
    }
    await this.save()
  }

  /** Remembers who mail came from; written only when a new address shows up. */
  async rememberSenders(emails: string[]): Promise<void> {
    const book = await this.get()
    const known = new Set(book.knownSenders)
    let added = false
    for (const email of emails) {
      const key = email.trim().toLowerCase()
      if (!key.includes('@') || key.length > 254 || known.has(key)) continue
      known.add(key)
      book.knownSenders.push(key)
      added = true
    }
    if (!added) return
    // Oldest first: when full, the longest-known addresses make room.
    if (book.knownSenders.length > MAX_SENDERS) {
      book.knownSenders = book.knownSenders.slice(-MAX_SENDERS)
    }
    await this.save()
  }

  /** Every address the user has written to or received mail from. */
  async knownAddresses(): Promise<string[]> {
    const book = await this.get()
    return [
      ...book.contacts.flatMap((c) => c.emails),
      ...book.collected.map((a) => a.email),
      ...book.knownSenders
    ]
  }

  async isTrusted(email: string): Promise<boolean> {
    return (await this.get()).trustedSenders.includes(email.toLowerCase())
  }

  /** "Zawsze pokazuj obrazki od tego nadawcy". Images only; scripts and links stay blocked. */
  async trust(email: string): Promise<string[]> {
    const book = await this.get()
    const key = email.toLowerCase()
    if (!book.trustedSenders.includes(key)) book.trustedSenders.push(key)
    await this.save()
    return book.trustedSenders
  }

  async untrust(email: string): Promise<string[]> {
    const book = await this.get()
    book.trustedSenders = book.trustedSenders.filter((x) => x !== email.toLowerCase())
    await this.save()
    return book.trustedSenders
  }

  async removeCollected(email: string): Promise<AddressBook> {
    const book = await this.get()
    book.collected = book.collected.filter((a) => a.email.toLowerCase() !== email.toLowerCase())
    await this.save()
    return book
  }

  async promoteCollected(email: string): Promise<AddressBook> {
    await this.addSender('', email)
    return this.get()
  }
}

function byRecency(list: CollectedAddress[]): CollectedAddress[] {
  return [...list].sort((a, b) => b.lastUsed.localeCompare(a.lastUsed))
}
