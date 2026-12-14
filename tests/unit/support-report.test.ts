import { describe, expect, it } from 'vitest'
import {
  buildReport,
  buildSummary,
  maskAddress,
  maskAddresses,
  tailLines,
  type ReportInput
} from '../../src/main/services/diagnostics/report'
import { errorMessages, suggestsSupport } from '../../src/renderer/src/i18n/pl'

const SUPPORT = 'biuro@hosther.pl'
const PASSWORD = 'Tajne-Haslo#2026'

function input(over: Partial<ReportInput> = {}): ReportInput {
  return {
    generatedAt: new Date('2026-11-27T10:00:00Z'),
    app: {
      version: '0.1.0',
      electron: '45.0.0',
      os: 'Windows 11 Home 10.0.26300',
      arch: 'x64',
      locale: 'pl'
    },
    online: true,
    account: {
      email: 'admin@hosther.pl',
      imapHost: 'serwer.hosther.pl',
      smtpHost: 'serwer.hosther.pl'
    },
    typedEmail: null,
    typedDomain: null,
    mailboxes: [],
    checks: [
      { name: 'Odbiór poczty (IMAP)', ok: true, detail: 'logowanie OK', ms: 320 },
      { name: 'Wysyłka poczty (SMTP)', ok: false, detail: 'SMTP_AUTH_FAILED', ms: 410 }
    ],
    capabilities: ['IMAP4rev1', 'IDLE', 'UIDPLUS', 'QUOTA'],
    quota: { used: 512 * 1024 ** 2, limit: 1024 ** 3 },
    settings: ['podpis: tak, prosty'],
    recentErrors: [
      { at: new Date('2026-11-27T09:59:00Z'), op: 'send', code: 'RECIPIENT_REJECTED' }
    ],
    logTail: [
      '[info] login ok {"email":"admin@hosther.pl","host":"serwer.hosther.pl"}',
      '[warn] smtp send failed 550 5.1.1 <jan.kowalski@firma.com.pl>: user unknown',
      `[info] log file {"path":"C:\\\\Users\\\\ryste\\\\AppData\\\\Roaming\\\\Hosther Mail\\\\logs\\\\main.log"}`,
      `[warn] something leaked ${PASSWORD}`
    ].join('\n'),
    homeDir: 'C:\\Users\\ryste',
    secrets: [PASSWORD],
    ...over
  }
}

describe('maskAddress', () => {
  it('keeps only first letters and the top-level domain', () => {
    expect(maskAddress('jan.kowalski@firma.com.pl')).toBe('j***@f***.c***.pl')
    expect(maskAddress('łucja@żabka.pl')).toBe('ł***@ż***.pl')
  })

  it('masks every address except the kept ones, case-insensitively', () => {
    const out = maskAddresses('od Admin@Hosther.pl do jan@firma.pl i biuro@hosther.pl', [
      'admin@hosther.pl',
      SUPPORT
    ])
    expect(out).toBe('od Admin@Hosther.pl do j***@f***.pl i biuro@hosther.pl')
  })
})

describe('tailLines', () => {
  it('returns the last lines without a trailing empty one', () => {
    expect(tailLines('a\nb\nc\n', 2)).toBe('b\nc')
    expect(tailLines('a\r\nb', 5)).toBe('a\nb')
  })
})

describe('buildReport', () => {
  const report = buildReport(input(), SUPPORT)

  it('never contains the password', () => {
    expect(report).not.toContain(PASSWORD)
  })

  it('masks other people but keeps the account, server and support address', () => {
    expect(report).not.toContain('jan.kowalski@firma.com.pl')
    expect(report).toContain('j***@f***.c***.pl')
    expect(report).toContain('admin@hosther.pl')
    expect(report).toContain('serwer.hosther.pl')
  })

  it('hides the Windows user name in paths', () => {
    expect(report).not.toMatch(/ryste/i)
    expect(report).toContain('~')
  })

  it('shows checks, capabilities, quota, settings and recent errors', () => {
    expect(report).toContain('Odbiór poczty (IMAP): działa')
    expect(report).toContain('Wysyłka poczty (SMTP): NIE DZIAŁA (SMTP_AUTH_FAILED')
    expect(report).toContain('IDLE tak, MOVE nie, UIDPLUS tak, QUOTA tak')
    expect(report).toContain('512 MB z 1.00 GB (50%)')
    expect(report).toContain('- podpis: tak, prosty')
    expect(report).toContain('send: RECIPIENT_REJECTED')
  })

  it('lists every mailbox in the program, unmasked, when there are several', () => {
    const r = buildReport(
      input({
        mailboxes: [
          { email: 'admin@hosther.pl', unread: 2, active: true },
          { email: 'faktury@sklep-ani.pl', unread: 0, active: false },
          { email: 'kontakt@sklep-ani.pl', unread: null, active: false }
        ]
      }),
      SUPPORT
    )
    expect(r).toContain('Skrzynki w programie (3):')
    expect(r).toContain(
      '- admin@hosther.pl (pokazana, raport dotyczy tej skrzynki, nieprzeczytane: 2)'
    )
    expect(r).toContain('- faktury@sklep-ani.pl (nieprzeczytane: 0)')
    expect(r).toContain('- kontakt@sklep-ani.pl\n')
    expect(r).toContain('j***@f***.c***.pl')
  })

  it('leaves the mailbox list out with a single mailbox', () => {
    const r = buildReport(
      input({ mailboxes: [{ email: 'admin@hosther.pl', unread: null, active: true }] }),
      SUPPORT
    )
    expect(r).not.toContain('Skrzynki w programie')
  })

  it('describes the login screen case: typed address and domain check', () => {
    const r = buildReport(
      input({
        account: null,
        typedEmail: 'ktos@nieznana.pl',
        typedDomain: 'notHosted',
        checks: [],
        capabilities: null,
        quota: null,
        settings: null,
        secrets: []
      }),
      SUPPORT
    )
    expect(r).toContain('Konto: niezalogowany')
    expect(r).toContain('Wpisany adres: ktos@nieznana.pl')
    expect(r).toContain('NIE (usługa Hosther nie zna tej domeny)')
    expect(r).toContain('nie wykonano')
  })
})

describe('buildSummary', () => {
  it('is short, has no log and no password, and names the failing check', () => {
    const s = buildSummary(input(), SUPPORT)
    expect(s.split('\n').length).toBeLessThan(12)
    expect(s).not.toContain(PASSWORD)
    expect(s).not.toContain('smtp send failed')
    expect(s).toContain('Wysyłka poczty (SMTP) SMTP_AUTH_FAILED')
    expect(s).toContain('Ostatni błąd: send RECIPIENT_REJECTED')
  })
})

describe('support button next to errors', () => {
  it('is offered for messages that send the user to support', () => {
    expect(suggestsSupport(errorMessages.TLS_ERROR)).toBe(true)
    expect(suggestsSupport(errorMessages.NO_TRASH_FOLDER)).toBe(true)
    expect(suggestsSupport(errorMessages.AUTH_FAILED)).toBe(false)
  })
})
