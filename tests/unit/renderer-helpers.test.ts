import { describe, expect, it } from 'vitest'
import type { MessagePage, MessageSummary } from '@shared/ipc'
import { formatSize } from '../../src/renderer/src/format'
import { plural } from '../../src/renderer/src/i18n/pl'
import { mergeFirstPage } from '../../src/renderer/src/merge-page'
import { meetsPasswordPolicy } from '../../src/renderer/src/password-policy'

const msg = (uid: number): MessageSummary => ({
  uid,
  fromName: '',
  fromAddress: '',
  subject: '',
  date: new Date(0).toISOString(),
  seen: true,
  flagged: false
})
const page = (uids: number[], hasMore: boolean, folder = 'INBOX'): MessagePage => ({
  folder,
  messages: uids.map(msg),
  hasMore
})

describe('mergeFirstPage', () => {
  it('keeps older messages the user already loaded', () => {
    const prev = page([10, 9, 8, 7, 6, 5], true)
    const merged = mergeFirstPage(prev, page([11, 10, 9, 8], true))
    expect(merged.messages.map((m) => m.uid)).toEqual([11, 10, 9, 8, 7, 6, 5])
    expect(merged.hasMore).toBe(true)
  })

  it('replaces the list when the folder changed or nothing is loaded', () => {
    expect(mergeFirstPage(null, page([3, 2], false)).messages).toHaveLength(2)
    const other = mergeFirstPage(page([5, 4], false, 'INBOX.Sent'), page([3], false))
    expect(other.messages.map((m) => m.uid)).toEqual([3])
  })
})

describe('plural (Polish)', () => {
  it.each([
    [1, 'obrazek'],
    [2, 'obrazki'],
    [4, 'obrazki'],
    [5, 'obrazków'],
    [12, 'obrazków'],
    [22, 'obrazki'],
    [25, 'obrazków']
  ])('%i → %s', (n, word) => {
    expect(plural(n, 'obrazek', 'obrazki', 'obrazków')).toBe(word)
  })
})

describe('formatSize', () => {
  it('formats bytes, kilobytes and megabytes', () => {
    expect(formatSize(512)).toBe('512 B')
    expect(formatSize(34 * 1024)).toBe('34 KB')
    expect(formatSize(1.25 * 1024 * 1024)).toMatch(/^1,[23] MB$/)
  })
})

describe('meetsPasswordPolicy (Plesk "strong")', () => {
  it('accepts 8+ characters with all character kinds, or any 14+', () => {
    expect(meetsPasswordPolicy('Haslo-12')).toBe(true)
    expect(meetsPasswordPolicy('Żółw#2026')).toBe(true)
    expect(meetsPasswordPolicy('dlugie haslo bez cyfr')).toBe(true)
  })
  it('rejects short or one-kind passwords', () => {
    expect(meetsPasswordPolicy('Ab1!')).toBe(false)
    expect(meetsPasswordPolicy('haslo-123')).toBe(false)
    expect(meetsPasswordPolicy('HasloHaslo1')).toBe(false)
    expect(meetsPasswordPolicy('krotkie13znak')).toBe(false)
  })
})
