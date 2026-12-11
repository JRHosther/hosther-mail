import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

import {
  answers,
  dueNow,
  idsIn,
  makeReminder,
  normalizeId,
  normalizeSubject,
  parseRemindDays
} from '../../src/main/services/compose/reminder-rules'
import { parseHeaders } from '../../src/main/services/compose/reply-reminders'
import {
  buildSignatureHtml,
  EMPTY_SIGNATURE_FIELDS,
  hasSignatureContent,
  websiteLink
} from '../../src/renderer/src/signature-wizard'
import { autoreplyActive } from '../../src/renderer/src/mailbox-helpers'

const SENT = new Date('2026-12-08T10:00:00Z')
const reminder = makeReminder(
  '<ABC-1@roza.pl>',
  'Oferta na styczeń',
  ['Anna@Firma.pl', 'jan@klient.pl'],
  3,
  SENT
)
const reply = {
  fromAddress: 'anna@firma.pl',
  subject: 'Re: Oferta na styczeń',
  threadIds: [] as string[],
  autoSubmitted: ''
}

describe('reply reminder rules', () => {
  it('accepts only 1, 3 or 7 days', () => {
    expect(parseRemindDays(3)).toBe(3)
    expect(parseRemindDays('7')).toBe(7)
    expect(parseRemindDays(' 1 ')).toBe(1)
    expect(parseRemindDays(2)).toBe(0)
    expect(parseRemindDays(undefined)).toBe(0)
    expect(parseRemindDays('abc')).toBe(0)
  })

  it('makes a reminder due after the chosen days, with clean addresses and id', () => {
    expect(reminder.messageId).toBe('<abc-1@roza.pl>')
    expect(reminder.to).toEqual(['anna@firma.pl', 'jan@klient.pl'])
    expect(reminder.dueAt).toBe('2026-12-11T10:00:00.000Z')
  })

  it('normalizes ids and finds them in thread headers', () => {
    expect(normalizeId('abc@x.pl')).toBe('<abc@x.pl>')
    expect(normalizeId(' <ABC@x.pl> ')).toBe('<abc@x.pl>')
    expect(normalizeId('')).toBe('')
    expect(idsIn('<a@x.pl>\r\n <B@y.pl>')).toEqual(['<a@x.pl>', '<b@y.pl>'])
  })

  it('strips reply and forward prefixes from subjects', () => {
    expect(normalizeSubject('Re: Odp: AW:  Oferta  na styczeń')).toBe('oferta na styczeń')
    expect(normalizeSubject('RE[2]: Oferta')).toBe('oferta')
  })

  it('counts a reply linked by the thread headers, from anyone', () => {
    expect(
      answers(
        {
          ...reply,
          fromAddress: 'szef@firma.pl',
          subject: 'Inny temat',
          threadIds: ['<abc-1@roza.pl>']
        },
        reminder,
        'ja@roza.pl'
      )
    ).toBe(true)
  })

  it('counts a recipient writing back with the same subject (programs that drop headers)', () => {
    expect(answers(reply, reminder, 'ja@roza.pl')).toBe(true)
  })

  it('does not count other people, other subjects, own mail or out-of-office replies', () => {
    expect(answers({ ...reply, fromAddress: 'obcy@x.pl' }, reminder, 'ja@roza.pl')).toBe(false)
    expect(answers({ ...reply, subject: 'Faktura' }, reminder, 'ja@roza.pl')).toBe(false)
    expect(
      answers(
        { ...reply, fromAddress: 'ja@roza.pl', threadIds: ['<abc-1@roza.pl>'] },
        reminder,
        'ja@roza.pl'
      )
    ).toBe(false)
    expect(
      answers(
        { ...reply, autoSubmitted: 'auto-replied', threadIds: ['<abc-1@roza.pl>'] },
        reminder,
        'ja@roza.pl'
      )
    ).toBe(false)
    expect(answers({ ...reply, autoSubmitted: 'no' }, reminder, 'ja@roza.pl')).toBe(true)
  })

  it('a message without a subject is matched only by thread headers', () => {
    const r = makeReminder('<x@y.pl>', '', ['anna@firma.pl'], 1, SENT)
    expect(answers({ ...reply, subject: 'Re: ' }, r, 'ja@roza.pl')).toBe(false)
  })

  it('is due once per run, after the time', () => {
    const shown = new Set<string>()
    expect(dueNow([reminder], new Date('2026-12-11T09:59:00Z'), shown)).toEqual([])
    expect(dueNow([reminder], new Date('2026-12-11T10:00:00Z'), shown)).toEqual([reminder])
    shown.add(reminder.messageId)
    expect(dueNow([reminder], new Date('2026-12-12T10:00:00Z'), shown)).toEqual([])
  })

  it('reads folded raw headers', () => {
    const h = parseHeaders(
      'References: <a@x.pl>\r\n <b@x.pl>\r\nAuto-Submitted: auto-replied\r\n\r\n'
    )
    expect(idsIn(h.references ?? '')).toEqual(['<a@x.pl>', '<b@x.pl>'])
    expect(h['auto-submitted']).toBe('auto-replied')
  })
})

describe('signature wizard', () => {
  const full = {
    name: 'Anna Kowalska',
    role: 'Właścicielka',
    company: 'Pracownia <Róża>',
    phone: '+48 600 100 200',
    website: 'www.roza.pl/',
    email: 'anna@roza.pl',
    address: 'ul. Kwiatowa 5, Warszawa',
    logo: 'data:image/png;base64,iVBORw0KGgo='
  }

  it('builds paragraphs with logo, name, role and contact lines', () => {
    expect(buildSignatureHtml(full)).toBe(
      '<p><img src="data:image/png;base64,iVBORw0KGgo=" alt="Logo"></p>' +
        '<p><strong>Anna Kowalska</strong><br>Właścicielka, Pracownia &lt;Róża&gt;</p>' +
        '<p>tel. +48 600 100 200<br><a href="https://www.roza.pl/">www.roza.pl</a><br>anna@roza.pl<br>ul. Kwiatowa 5, Warszawa</p>'
    )
  })

  it('every field is optional', () => {
    expect(buildSignatureHtml({ ...EMPTY_SIGNATURE_FIELDS, phone: '600 100 200' })).toBe(
      '<p>tel. 600 100 200</p>'
    )
    expect(buildSignatureHtml({ ...EMPTY_SIGNATURE_FIELDS, company: 'Róża' })).toBe('<p>Róża</p>')
    expect(buildSignatureHtml(EMPTY_SIGNATURE_FIELDS)).toBe('')
    expect(hasSignatureContent(EMPTY_SIGNATURE_FIELDS)).toBe(false)
    expect(hasSignatureContent({ ...EMPTY_SIGNATURE_FIELDS, name: ' ' })).toBe(false)
  })

  it('never lets a non-image logo or script through', () => {
    const html = buildSignatureHtml({
      ...EMPTY_SIGNATURE_FIELDS,
      name: '<script>alert(1)</script>',
      logo: 'javascript:alert(1)'
    })
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
  })

  it('turns website input into a safe https link, or plain text', () => {
    expect(websiteLink('roza.pl')).toEqual({ href: 'https://roza.pl/', text: 'roza.pl' })
    expect(websiteLink('http://roza.pl/sklep')).toEqual({
      href: 'http://roza.pl/sklep',
      text: 'roza.pl/sklep'
    })
    expect(websiteLink('javascript:alert(1)')).toBeNull()
    expect(websiteLink('moja strona')).toBeNull()
    expect(buildSignatureHtml({ ...EMPTY_SIGNATURE_FIELDS, website: 'moja strona' })).toBe(
      '<p>moja strona</p>'
    )
  })
})

describe('automatic reply bar', () => {
  const now = new Date(2026, 11, 11, 15, 0)
  it('shows while on and the last day has not passed', () => {
    expect(autoreplyActive({ enabled: true, text: 'x', lastDay: '2026-12-11' }, now)).toBe(true)
    expect(autoreplyActive({ enabled: true, text: 'x', lastDay: null }, now)).toBe(true)
    expect(autoreplyActive({ enabled: true, text: 'x', lastDay: '2026-12-10' }, now)).toBe(false)
    expect(autoreplyActive({ enabled: false, text: 'x', lastDay: null }, now)).toBe(false)
  })
})
