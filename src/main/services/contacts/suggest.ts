import type { AddressBook, RecipientSuggestion } from '@shared/ipc'

export const MAX_SUGGESTIONS = 8

/** Lowercase without Polish diacritics, so "lukasz" finds "Łukasz". */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase('pl')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
}

/** Does the query start any word of the name, the address, or the part after "@"? */
function matches(query: string, name: string, email: string): boolean {
  const q = fold(query)
  if (!q) return false
  const words = fold(name).split(/[\s.,'-]+/)
  const mail = fold(email)
  const domain = mail.split('@')[1] ?? ''
  return words.some((w) => w.startsWith(q)) || mail.startsWith(q) || domain.startsWith(q)
}

/**
 * Suggestions for a recipient field: saved contacts first (by name), then groups,
 * then collected addresses by how often and how recently they were used.
 * Collected addresses that already belong to a contact are not repeated.
 */
export function suggestRecipients(
  book: AddressBook,
  query: string,
  now: number = Date.now()
): RecipientSuggestion[] {
  const q = query.trim()
  if (!q) return []
  const collator = new Intl.Collator('pl', { sensitivity: 'base' })

  const contacts: RecipientSuggestion[] = []
  const known = new Set<string>()
  for (const c of book.contacts) {
    for (const email of c.emails) known.add(email.toLowerCase())
    for (const email of c.emails) {
      if (matches(q, c.name, email)) {
        contacts.push({ kind: 'contact', id: c.id, name: c.name, email })
      }
    }
  }
  contacts.sort((a, b) =>
    collator.compare(a.kind === 'contact' ? a.name : '', b.kind === 'contact' ? b.name : '')
  )

  const groups: RecipientSuggestion[] = book.groups
    .filter((g) => matches(q, g.name, ''))
    .map((g) => ({
      kind: 'group' as const,
      id: g.id,
      name: g.name,
      emails: book.contacts
        .filter((c) => c.groupIds.includes(g.id) && c.emails[0])
        .map((c) => c.emails[0]!)
    }))
    .filter((g) => g.emails.length > 0)

  const score = (count: number, lastUsed: string) => {
    const days = Math.max(0, (now - Date.parse(lastUsed)) / 86_400_000)
    return Math.min(count, 50) - days / 30
  }
  const collected: RecipientSuggestion[] = book.collected
    .filter((a) => !known.has(a.email.toLowerCase()) && matches(q, '', a.email))
    .sort((a, b) => score(b.count, b.lastUsed) - score(a.count, a.lastUsed))
    .map((a) => ({ kind: 'collected' as const, email: a.email }))

  return [...contacts, ...groups, ...collected].slice(0, MAX_SUGGESTIONS)
}
