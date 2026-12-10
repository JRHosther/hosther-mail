import { describe, expect, it } from 'vitest'
import type { MessagePage } from '@shared/ipc'
import {
  buildSearchCriteria,
  MAX_QUERY_LENGTH,
  normalizeQuery
} from '../../src/main/services/mail/search-query'
import { mergeFirstPage } from '../../src/renderer/src/merge-page'

describe('normalizeQuery', () => {
  it('trims, collapses spaces and keeps Polish letters', () => {
    expect(normalizeQuery('  Zażółć   gęślą\tjaźń ')).toBe('Zażółć gęślą jaźń')
  })

  it('removes control characters (no command injection into IMAP)', () => {
    expect(normalizeQuery('faktura\r\nA1 LOGOUT')).toBe('faktura A1 LOGOUT')
  })

  it('rejects too short phrases and bounds the length', () => {
    expect(normalizeQuery('a')).toBeNull()
    expect(normalizeQuery('   ')).toBeNull()
    expect(normalizeQuery('x'.repeat(500))?.length).toBe(MAX_QUERY_LENGTH)
  })
})

describe('buildSearchCriteria', () => {
  it('searches sender, recipients, subject and body', () => {
    expect(buildSearchCriteria('faktura')).toEqual({
      or: [{ from: 'faktura' }, { to: 'faktura' }, { subject: 'faktura' }, { body: 'faktura' }]
    })
  })
})

describe('mergeFirstPage with search', () => {
  const page = (uids: number[], query?: string): MessagePage => ({
    folder: 'INBOX',
    hasMore: true,
    query,
    messages: uids.map((uid) => ({
      uid,
      fromName: '',
      fromAddress: '',
      subject: '',
      date: new Date(0).toISOString(),
      seen: true,
      flagged: false,
      warning: null
    }))
  })

  it('does not mix search results with the normal list', () => {
    const merged = mergeFirstPage(page([10, 9, 8, 7]), page([9], 'faktura'))
    expect(merged.messages.map((m) => m.uid)).toEqual([9])
    expect(merged.query).toBe('faktura')
  })

  it('keeps older loaded results of the same search', () => {
    const merged = mergeFirstPage(page([9, 5, 2], 'x'), page([12, 9], 'x'))
    expect(merged.messages.map((m) => m.uid)).toEqual([12, 9, 5, 2])
  })
})
