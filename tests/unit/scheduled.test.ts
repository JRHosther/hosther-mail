import { describe, expect, it } from 'vitest'
import {
  parseSendAt,
  rewriteHeaders,
  validSendAt,
  waitingMessage
} from '../../src/main/services/compose/scheduled-mime'
import {
  isScheduledFolder,
  MISSED_AFTER_MS,
  splitDue
} from '../../src/main/services/compose/scheduled-sender'
import {
  nextMondayMorning,
  schedulable,
  toLocalInput,
  tomorrowMorning
} from '../../src/renderer/src/schedule-times'

const stored = [
  'From: Ola <ola@firma.pl>',
  'To: jan@klient.pl',
  'Bcc: szef@firma.pl,',
  ' archiwum@firma.pl',
  'Subject: =?UTF-8?Q?Oferta?=',
  'Date: Fri, 11 Dec 2026 07:00:00 +0000',
  'X-Hosther-Send-At: 2026-12-11T07:00:00.000Z',
  'X-Hosther-Draft-Id: 3f2b8c1e-6a7d-4e2f-9b10-1c2d3e4f5a6b',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Bcc: not a header, this is the body',
  'X-Hosther-Send-At: also body'
].join('\r\n')

describe('rewriteHeaders', () => {
  const now = new Date('2026-12-11T07:00:30Z')

  it('for SMTP: no Bcc (with its folded line), no X-Hosther-*, real Date; body untouched', () => {
    const out = rewriteHeaders(Buffer.from(stored), now, false).toString()
    const [head = '', body] = out.split('\r\n\r\n')
    expect(head).not.toMatch(/bcc|archiwum|x-hosther/i)
    expect(head).toContain('Date: Fri, 11 Dec 2026 07:00:30 +0000')
    expect(head.match(/^Date:/gm)).toHaveLength(1)
    expect(head).toContain('Subject: =?UTF-8?Q?Oferta?=')
    expect(body).toBe('Bcc: not a header, this is the body\r\nX-Hosther-Send-At: also body')
  })

  it('for the Sent copy: Bcc kept', () => {
    const out = rewriteHeaders(Buffer.from(stored), now, true).toString()
    expect(out).toContain('Bcc: szef@firma.pl,\r\n archiwum@firma.pl')
    expect(out.split('\r\n\r\n')[0]).not.toMatch(/^x-hosther/im)
  })

  it('keeps non-ASCII bytes as they were', () => {
    const raw = Buffer.concat([Buffer.from('Subject: x\r\n\r\n'), Buffer.from('Zażółć', 'utf8')])
    const out = rewriteHeaders(raw, now, false)
    expect(out.subarray(out.length - Buffer.byteLength('Zażółć')).toString('utf8')).toBe('Zażółć')
  })
})

describe('send time', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  it('parses the header and rejects junk', () => {
    expect(parseSendAt(' 2026-12-11T07:00:00.000Z ')?.toISOString()).toBe(
      '2026-12-11T07:00:00.000Z'
    )
    expect(parseSendAt('jutro')).toBeNull()
    expect(parseSendAt(undefined)).toBeNull()
  })
  it('allows a minute to a year ahead', () => {
    expect(validSendAt(new Date('2026-12-10T12:00:30Z'), now)).toBe(false)
    expect(validSendAt(new Date('2026-12-10T12:05:00Z'), now)).toBe(true)
    expect(validSendAt(new Date('2028-01-01T00:00:00Z'), now)).toBe(false)
  })
})

describe('splitDue', () => {
  const now = new Date('2026-12-11T08:00:00Z')
  const w = (uid: number, due: string) => ({
    folder: 'INBOX.Zaplanowane',
    uid,
    subject: '',
    to: [],
    sendAt: due,
    due: new Date(due)
  })
  it('sends what is due now, asks about long-missed ones, leaves the future alone', () => {
    const list = [
      w(1, '2026-12-11T07:59:40Z'),
      w(2, new Date(now.getTime() - MISSED_AFTER_MS - 1000).toISOString()),
      w(3, '2026-12-11T09:00:00Z')
    ]
    const { send, ask } = splitDue(list, now, new Set())
    expect(send.map((x) => x.uid)).toEqual([1])
    expect(ask.map((x) => x.uid)).toEqual([2])
  })
  it('does not ask twice', () => {
    const { send, ask } = splitDue([w(2, '2026-12-10T08:00:00Z')], now, new Set([2]))
    expect(send).toEqual([])
    expect(ask).toEqual([])
  })
})

describe('isScheduledFolder', () => {
  it('matches the top-level folder only', () => {
    expect(isScheduledFolder('INBOX.Zaplanowane', 'INBOX.')).toBe(true)
    expect(isScheduledFolder('Zaplanowane')).toBe(true)
    expect(isScheduledFolder('INBOX.Projekty.Zaplanowane', 'INBOX.')).toBe(false)
    expect(isScheduledFolder('INBOX', 'INBOX.')).toBe(false)
  })
})

describe('waitingMessage', () => {
  it.each([
    [1, 'Masz 1 zaplanowaną wiadomość'],
    [3, 'Masz 3 zaplanowane wiadomości'],
    [5, 'Masz 5 zaplanowanych wiadomości'],
    [12, 'Masz 12 zaplanowanych wiadomości'],
    [22, 'Masz 22 zaplanowane wiadomości']
  ])('%i', (n, start) => expect(waitingMessage(n)).toMatch(new RegExp(`^${start}`)))
})

describe('ready-made times', () => {
  it('tomorrow 8:00 and next Monday 8:00 (a week ahead on a Monday)', () => {
    const wed = new Date(2026, 11, 9, 15, 30) // Wednesday
    expect(toLocalInput(tomorrowMorning(wed))).toBe('2026-12-10T08:00')
    expect(toLocalInput(nextMondayMorning(wed))).toBe('2026-12-14T08:00')
    const mon = new Date(2026, 11, 14, 7, 0)
    expect(toLocalInput(nextMondayMorning(mon))).toBe('2026-12-21T08:00')
    const sun = new Date(2026, 11, 13, 22, 0)
    expect(toLocalInput(nextMondayMorning(sun))).toBe('2026-12-14T08:00')
  })
  it('schedulable: not in the past, not further than a year', () => {
    const now = new Date(2026, 11, 10, 12, 0)
    expect(schedulable(new Date(2026, 11, 10, 11, 0), now)).toBe(false)
    expect(schedulable(new Date(2026, 11, 11, 8, 0), now)).toBe(true)
    expect(schedulable(new Date('x'), now)).toBe(false)
  })
})
