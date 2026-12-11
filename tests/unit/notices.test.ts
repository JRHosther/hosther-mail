import { describe, expect, it } from 'vitest'
import {
  dismissNotice,
  EMPTY_NOTICE_STATE,
  MAX_NOTICE_TEXT,
  parseNoticeFile,
  parseUntil,
  readNoticeState,
  safeLink,
  visibleNotices,
  type NoticeState
} from '../../src/main/services/notices/notice-file'
import { serverDown } from '../../src/main/services/notices/server-check'

const NOW = new Date(2026, 11, 11, 12, 0)

describe('notice file', () => {
  it('an empty file or only comments gives no notices', () => {
    expect(parseNoticeFile('')).toEqual([])
    expect(parseNoticeFile('# rodzaj: awaria\n# treść: przykład\n\n')).toEqual([])
  })

  it('reads one notice with Polish keys', () => {
    const [n] = parseNoticeFile('rodzaj: awaria\ntreść: Poczta nie działa, naprawiamy.\n')
    expect(n).toMatchObject({ kind: 'outage', text: 'Poczta nie działa, naprawiamy.', link: null })
    expect(n!.id).toMatch(/^[0-9a-f]{16}$/)
  })

  it('accepts keys and kinds without Polish letters or in capitals', () => {
    const [n] = parseNoticeFile('Rodzaj: NOWOSC\nTRESC: Nowa wersja programu')
    expect(n).toMatchObject({ kind: 'news', text: 'Nowa wersja programu' })
    expect(parseNoticeFile('rodzaj: Planowane prace\ntreść: x')[0]!.kind).toBe('maintenance')
    expect(parseNoticeFile('rodzaj: promocja\ntreść: x')[0]!.kind).toBe('offer')
  })

  it('an unknown or missing kind is treated as news', () => {
    expect(parseNoticeFile('rodzaj: coś innego\ntreść: x')[0]!.kind).toBe('news')
    expect(parseNoticeFile('treść: x')[0]!.kind).toBe('news')
  })

  it('text may continue on the next lines, also with a colon inside', () => {
    const [n] = parseNoticeFile(
      'treść: Pierwsza linia\nUwaga: druga linia\n\ntrzecia\nrodzaj: prace'
    )
    expect(n!.text).toBe('Pierwsza linia Uwaga: druga linia trzecia')
    expect(n!.kind).toBe('maintenance')
  })

  it('splits notices on a dashed line and skips blocks without text', () => {
    const list = parseNoticeFile(
      'rodzaj: awaria\ntreść: A\n---\nrodzaj: oferta\n-----\nrodzaj: nowość\ntreść: B'
    )
    expect(list.map((n) => n.text)).toEqual(['A', 'B'])
  })

  it('shortens very long text', () => {
    const [n] = parseNoticeFile(`treść: ${'a'.repeat(1000)}`)
    expect(n!.text.length).toBe(MAX_NOTICE_TEXT)
    expect(n!.text.endsWith('…')).toBe(true)
  })

  it('handles Windows line endings and a byte order mark', () => {
    const [n] = parseNoticeFile('﻿rodzaj: awaria\r\ntreść: X\r\n')
    expect(n).toMatchObject({ kind: 'outage', text: 'X' })
  })

  it('the id changes when the text changes, so an updated outage shows again', () => {
    const a = parseNoticeFile('rodzaj: awaria\ntreść: do 14:00')[0]!.id
    const b = parseNoticeFile('rodzaj: awaria\ntreść: do 15:00')[0]!.id
    const c = parseNoticeFile('rodzaj: awaria\ntreść:   do 14:00  ')[0]!.id
    expect(a).not.toBe(b)
    expect(a).toBe(c)
  })

  it('keeps only https links on hosther.pl', () => {
    expect(safeLink('https://hosther.pl/cennik')).toBe('https://hosther.pl/cennik')
    expect(safeLink('https://sklep.hosther.pl/x')).toBe('https://sklep.hosther.pl/x')
    expect(safeLink('http://hosther.pl/')).toBeNull()
    expect(safeLink('https://hosther.pl.evil.com/')).toBeNull()
    expect(safeLink('https://evilhosther.pl/')).toBeNull()
    expect(safeLink('https://user:pw@hosther.pl/')).toBeNull()
    expect(safeLink('javascript:alert(1)')).toBeNull()
    const [n] = parseNoticeFile('treść: x\nlink: https://example.com/')
    expect(n!.link).toBeNull()
  })

  it('reads end dates in Polish and ISO form', () => {
    expect(parseUntil('14.12.2026 18:00')).toBe(new Date(2026, 11, 14, 18, 0).toISOString())
    expect(parseUntil('14.12.2026, 18:00')).toBe(new Date(2026, 11, 14, 18, 0).toISOString())
    expect(parseUntil('2026-12-14 08:30')).toBe(new Date(2026, 11, 14, 8, 30).toISOString())
    expect(parseUntil('14.12.2026')).toBe(new Date(2026, 11, 14, 23, 59, 59).toISOString())
    expect(parseUntil('31.02.2026')).toBeNull()
    expect(parseUntil('jutro')).toBeNull()
  })
})

function notices(text: string) {
  return parseNoticeFile(text)
}

describe('which notices are shown', () => {
  it('hides expired and dismissed notices', () => {
    const all = notices(
      'treść: stare\ndo: 10.12.2026\n---\ntreść: nowe\ndo: 12.12.2026\n---\ntreść: C'
    )
    const state = dismissNotice(EMPTY_NOTICE_STATE, all[2]!.id, NOW)
    const shown = visibleNotices(all, state, NOW, true).notices
    expect(shown.map((n) => n.text)).toEqual(['nowe'])
  })

  it('the login screen shows outages only', () => {
    const all = notices(
      'rodzaj: nowość\ntreść: N\n---\nrodzaj: awaria\ntreść: A\n---\nrodzaj: oferta\ntreść: O'
    )
    expect(visibleNotices(all, EMPTY_NOTICE_STATE, NOW, false).notices.map((n) => n.text)).toEqual([
      'A'
    ])
  })

  it('orders outage, planned work, news, offer and shows at most three', () => {
    const all = notices(
      'rodzaj: oferta\ntreść: O\n---\nrodzaj: nowość\ntreść: N\n---\nrodzaj: prace\ntreść: P\n---\nrodzaj: awaria\ntreść: A'
    )
    const shown = visibleNotices(all, EMPTY_NOTICE_STATE, NOW, true).notices
    expect(shown.map((n) => n.kind)).toEqual(['outage', 'maintenance', 'news'])
  })

  it('never passes the link itself to the window, only whether there is one', () => {
    const [n] = visibleNotices(
      notices('treść: x\nlink: https://hosther.pl/a'),
      EMPTY_NOTICE_STATE,
      NOW,
      true
    ).notices
    expect(n).toEqual({
      id: expect.any(String),
      kind: 'news',
      text: 'x',
      hasLink: true,
      until: null
    })
  })

  it('shows one offer and remembers when it first appeared', () => {
    const all = notices('rodzaj: oferta\ntreść: O1\n---\nrodzaj: oferta\ntreść: O2')
    const first = visibleNotices(all, EMPTY_NOTICE_STATE, NOW, true)
    expect(first.notices.map((n) => n.text)).toEqual(['O1'])
    expect(first.state.offer).toEqual({ id: all[0]!.id, shownAt: NOW.toISOString() })
    // Shown again: the state does not change.
    const again = visibleNotices(all, first.state, new Date(NOW.getTime() + 86400000), true)
    expect(again.state).toBe(first.state)
  })

  it('a new offer waits 30 days after the previous one first appeared', () => {
    const o1 = notices('rodzaj: oferta\ntreść: O1')
    const shown = visibleNotices(o1, EMPTY_NOTICE_STATE, NOW, true).state
    const closed = dismissNotice(shown, o1[0]!.id, NOW)
    const o2 = notices('rodzaj: oferta\ntreść: O2')
    const day = 86400000
    expect(visibleNotices(o2, closed, new Date(NOW.getTime() + 29 * day), true).notices).toEqual([])
    const later = visibleNotices(o2, closed, new Date(NOW.getTime() + 30 * day), true)
    expect(later.notices.map((n) => n.text)).toEqual(['O2'])
  })

  it('offers on the login screen are not counted as shown', () => {
    const all = notices('rodzaj: oferta\ntreść: O')
    expect(visibleNotices(all, EMPTY_NOTICE_STATE, NOW, false).state).toBe(EMPTY_NOTICE_STATE)
  })

  it('forgets dismissed notices after half a year', () => {
    const old: NoticeState = { dismissed: { aaa: '2026-01-01T00:00:00.000Z' }, offer: null }
    expect(Object.keys(dismissNotice(old, 'bbb', NOW).dismissed)).toEqual(['bbb'])
  })

  it('reads only a well-formed saved state', () => {
    expect(readNoticeState(null)).toEqual(EMPTY_NOTICE_STATE)
    expect(readNoticeState('x')).toEqual(EMPTY_NOTICE_STATE)
    expect(
      readNoticeState({
        dismissed: { a: '2026-12-01T00:00:00Z', b: 5, c: 'nie data' },
        offer: { id: 1 }
      })
    ).toEqual({ dismissed: { a: '2026-12-01T00:00:00Z' }, offer: null })
  })
})

describe('server does not answer', () => {
  it('not when the internet itself does not work', () => {
    expect(serverDown({ internet: false, web: 'failed', mail: ['failed', 'failed'] })).toBe(false)
  })

  it('not when any mail port answers', () => {
    expect(serverDown({ internet: true, web: 'failed', mail: ['failed', 'open'] })).toBe(false)
  })

  it('yes when the whole machine is silent', () => {
    expect(serverDown({ internet: true, web: 'failed', mail: ['failed', 'failed'] })).toBe(true)
  })

  it('yes when the website works but mail is refused (mail service down)', () => {
    expect(serverDown({ internet: true, web: 'open', mail: ['refused', 'refused'] })).toBe(true)
  })

  it('not when the website works and mail ports time out (likely a blocking network)', () => {
    expect(serverDown({ internet: true, web: 'open', mail: ['failed', 'failed'] })).toBe(false)
  })

  it('not without any mail check', () => {
    expect(serverDown({ internet: true, web: 'failed', mail: [] })).toBe(false)
  })
})
