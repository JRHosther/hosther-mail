import { describe, expect, it } from 'vitest'
import type { MessagePage, MessageSummary } from '@shared/ipc'
import { formatSize } from '../../src/renderer/src/format'
import { plural } from '../../src/renderer/src/i18n/pl'
import { mergeFirstPage } from '../../src/renderer/src/merge-page'
import { meetsPasswordPolicy } from '../../src/renderer/src/password-policy'
import {
  formatDay,
  forwardProblem,
  forwardsOutsideDomain,
  todayIso,
  vacationText
} from '../../src/renderer/src/mailbox-helpers'

const msg = (uid: number): MessageSummary => ({
  uid,
  fromName: '',
  fromAddress: '',
  subject: '',
  date: new Date(0).toISOString(),
  seen: true,
  flagged: false,
  warning: null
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

describe('mailbox helpers', () => {
  it('builds the vacation text with Polish dates', () => {
    const text = vacationText('2026-12-14', '2026-12-31')
    expect(text).toContain('od 14.12.2026 do 31.12.2026')
    expect(text.startsWith('Dzień dobry,')).toBe(true)
  })

  it('checks forwarding addresses', () => {
    expect(forwardProblem('jan@gmail.com', [], 'biuro@firma.pl')).toBeNull()
    expect(forwardProblem('nie-adres', [], 'biuro@firma.pl')).toBe('INVALID_RECIPIENT')
    expect(forwardProblem(' Biuro@Firma.pl ', [], 'biuro@firma.pl')).toBe('FORWARD_TO_SELF')
    expect(forwardProblem('a@b.pl', ['a@b.pl'], 'x@y.pl')).toBe('DUPLICATE')
    expect(
      forwardProblem('f@b.pl', ['a@b.pl', 'b@b.pl', 'c@b.pl', 'd@b.pl', 'e@b.pl'], 'x@y.pl')
    ).toBe('TOO_MANY')
  })

  it('notices addresses outside the own domain and formats days', () => {
    expect(forwardsOutsideDomain(['kopia@firma.pl'], 'biuro@firma.pl')).toBe(false)
    expect(forwardsOutsideDomain(['jan@gmail.com'], 'biuro@firma.pl')).toBe(true)
    expect(formatDay('2026-01-05')).toBe('05.01.2026')
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
