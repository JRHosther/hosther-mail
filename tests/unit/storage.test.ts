import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' }, net: {}, dialog: {} }))

const {
  addQuotaSample,
  formatBytes,
  growthPerDay,
  HISTORY_DAYS,
  MAX_LARGE_MESSAGES,
  pickLargest,
  storageRequestText,
  suggestExtraGb
} = await import('../../src/main/services/mail/storage')

const GB = 1024 ** 3
const MB = 1024 ** 2
const NOW = new Date(2026, 11, 11, 12)

describe('extra space to ask for', () => {
  it('a nearly full 1 GB mailbox asks for 1 GB', () => {
    expect(suggestExtraGb({ used: 0.95 * GB, limit: GB }, null)).toBe(1)
  })

  it('aims at at most 70% full afterwards', () => {
    // 4.6 / 0.7 = 6.57 GB needed, 1.57 GB more → 2 GB
    expect(suggestExtraGb({ used: 4.6 * GB, limit: 5 * GB }, null)).toBe(2)
  })

  it('with known growth, enough for a year', () => {
    // 4.6 GB + 10 MB/day × 365 = 8.2 GB → 3.2 GB more → 5 GB
    expect(suggestExtraGb({ used: 4.6 * GB, limit: 5 * GB }, 10 * MB)).toBe(5)
  })

  it('a slow mailbox does not ask for less than the 70% rule', () => {
    expect(suggestExtraGb({ used: 4.6 * GB, limit: 5 * GB }, 0)).toBe(2)
  })

  it('always at least 1 GB, rounded to plain sizes, big ones to fifties', () => {
    expect(suggestExtraGb({ used: 0.1 * GB, limit: 5 * GB }, null)).toBe(1)
    expect(suggestExtraGb({ used: 9.5 * GB, limit: 10 * GB }, null)).toBe(5)
    expect(suggestExtraGb({ used: 200 * GB, limit: 200 * GB }, null)).toBe(100)
    expect(suggestExtraGb({ used: 300 * GB, limit: 300 * GB }, null)).toBe(150)
  })

  it('no limit: nothing to suggest', () => {
    expect(suggestExtraGb({ used: GB, limit: null }, null)).toBeNull()
  })
})

describe('mailbox growth', () => {
  const day = (d: number) => new Date(2026, 11, d, 12)

  it('one sample per day, the latest wins', () => {
    let list = addQuotaSample([], 100, day(1))
    list = addQuotaSample(list, 150, day(1))
    list = addQuotaSample(list, 200, day(2))
    expect(list).toEqual([
      { day: '2026-12-01', used: 150 },
      { day: '2026-12-02', used: 200 }
    ])
  })

  it('drops samples older than the history window', () => {
    const old = { day: '2026-01-01', used: 1 }
    expect(HISTORY_DAYS).toBeLessThan(365)
    expect(addQuotaSample([old], 5, NOW)).toEqual([{ day: '2026-12-11', used: 5 }])
  })

  it('unknown until two weeks of readings', () => {
    const list = [
      { day: '2026-12-01', used: 0 },
      { day: '2026-12-10', used: 900 }
    ]
    expect(growthPerDay(list, NOW)).toBeNull()
    expect(growthPerDay([{ day: '2026-12-01', used: 0 }], NOW)).toBeNull()
  })

  it('bytes per day over the period, never negative', () => {
    const list = [
      { day: '2026-11-01', used: 0 },
      { day: '2026-12-01', used: 30 * MB }
    ]
    expect(growthPerDay(list, NOW)).toBeCloseTo(MB, -3)
    const cleaned = [
      { day: '2026-11-01', used: 50 * MB },
      { day: '2026-12-01', used: 10 * MB }
    ]
    expect(growthPerDay(cleaned, NOW)).toBe(0)
  })
})

describe('request to Hosther', () => {
  it('says the address, usage, suggested size and asks for the price first', () => {
    const { subject, html } = storageRequestText(
      'anna@firma.pl',
      { used: 0.95 * GB, limit: GB },
      1,
      null
    )
    expect(subject).toBe('Więcej miejsca w skrzynce anna@firma.pl')
    expect(html).toContain('anna@firma.pl')
    expect(html).toContain('Teraz zajęte jest 973 MB z 1 GB (95%).')
    expect(html).toContain('Proszę o dodanie 1 GB (razem 2 GB).')
    expect(html).toContain('informację o koszcie')
    expect(html).not.toContain('rośnie')
  })

  it('mentions monthly growth when known', () => {
    const { html } = storageRequestText('a@b.pl', { used: 4.6 * GB, limit: 5 * GB }, 5, 10 * MB)
    expect(html).toContain('rośnie średnio o ok. 300 MB miesięcznie')
    expect(html).toContain('(razem 10 GB)')
  })

  it('escapes the address in HTML', () => {
    const { html } = storageRequestText('<x>@b.pl', { used: GB, limit: GB }, 1, null)
    expect(html).not.toContain('<x>')
  })

  it('formats sizes in Polish style', () => {
    expect(formatBytes(1.5 * GB)).toBe('1,5 GB')
    expect(formatBytes(750 * MB)).toBe('750 MB')
    expect(formatBytes(10)).toBe('1 MB')
  })
})

describe('largest messages', () => {
  it('largest first, at most the limit', () => {
    const list = Array.from({ length: 70 }, (_, i) => ({
      folder: 'INBOX',
      folderName: 'Odebrane',
      uid: i,
      size: i * 1000,
      fromName: '',
      fromAddress: '',
      subject: '',
      date: ''
    }))
    const picked = pickLargest(list)
    expect(picked).toHaveLength(MAX_LARGE_MESSAGES)
    expect(picked[0]!.uid).toBe(69)
  })
})
