import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  localIsoWeek,
  UsageStats,
  type PostOutcome
} from '../../src/main/services/stats/usage-stats'

const DAY = 86_400_000

describe('localIsoWeek', () => {
  it('uses the local calendar date', () => {
    expect(localIsoWeek(new Date(2026, 11, 14, 0, 30))).toBe('2026-W51')
    expect(localIsoWeek(new Date(2026, 11, 13, 23, 30))).toBe('2026-W50')
    expect(localIsoWeek(new Date(2027, 0, 1, 12))).toBe('2026-W53')
    expect(localIsoWeek(new Date(2025, 11, 29, 12))).toBe('2026-W01')
  })
})

describe('UsageStats', () => {
  let dir = ''
  let now = new Date(2026, 11, 9, 10) // Wednesday, 2026-W50
  let posts: { path: string; body: Record<string, unknown> }[] = []
  let answer: PostOutcome = 'ok'
  let mailboxes = 2

  const make = () =>
    new UsageStats({
      dir,
      post: async (path, body) => {
        posts.push({ path, body: body as Record<string, unknown> })
        return answer
      },
      now: () => now,
      app: { version: '0.8.0', os: 'win32', osVersion: '10.0.26300', arch: 'x64' },
      mailboxCount: () => mailboxes,
      log: () => undefined
    })

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'hm-stats-'))
    now = new Date(2026, 11, 9, 10)
    posts = []
    answer = 'ok'
    mailboxes = 2
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('counts nothing and sends nothing before consent', async () => {
    const s = make()
    await s.load()
    expect(s.consent).toBeNull()
    s.count('send')
    s.error('OFFLINE')
    now = new Date(now.getTime() + 7 * DAY)
    await s.flush()
    expect(posts).toEqual([])
  })

  it('sends a finished week once, with counters only', async () => {
    const s = make()
    await s.load()
    await s.setConsent(true)
    s.count('send')
    s.count('send')
    s.count('invoices', 3)
    s.error('OFFLINE')
    s.error('not a code')
    now = new Date(2026, 11, 11, 9) // Friday, same week
    mailboxes = 3
    s.used()
    await s.flush()
    expect(posts).toEqual([]) // the week is not over yet

    now = new Date(2026, 11, 15, 9) // next Tuesday
    await s.flush()
    expect(posts).toHaveLength(1)
    const body = posts[0]?.body
    expect(posts[0]?.path).toBe('/v1/stats')
    expect(body).toMatchObject({
      week: '2026-W50',
      version: '0.8.0',
      os: 'win32',
      mailboxes: 3,
      activeDays: 2,
      features: { send: 2, invoices: 3 },
      errors: { OFFLINE: 1 }
    })
    expect(String(body?.install)).toMatch(/^[0-9a-f-]{36}$/)
    expect(JSON.stringify(body)).not.toContain('@')

    await s.flush()
    expect(posts).toHaveLength(1)
  })

  it('keeps a week when the backend is unreachable and drops it when refused', async () => {
    const s = make()
    await s.load()
    await s.setConsent(true)
    s.count('search')
    now = new Date(now.getTime() + 7 * DAY)
    answer = 'failed'
    await s.flush()
    answer = 'ok'
    await s.flush()
    expect(posts.map((p) => p.body.week)).toEqual(['2026-W50', '2026-W50'])

    s.count('search')
    now = new Date(now.getTime() + 7 * DAY)
    answer = 'rejected'
    await s.flush()
    answer = 'ok'
    await s.flush()
    expect(posts).toHaveLength(3)
  })

  it('survives a restart (counters are saved to disk)', async () => {
    const s = make()
    await s.load()
    await s.setConsent(true)
    s.count('vacation')
    await s.save()
    const again = make()
    await again.load()
    expect(again.consent).toBe(true)
    now = new Date(now.getTime() + 7 * DAY)
    await again.flush()
    expect(posts[0]?.body.features).toEqual({ vacation: 1 })
  })

  it('withdrawing consent drops unsent data and renews the install id', async () => {
    const s = make()
    await s.load()
    await s.setConsent(true)
    s.count('send')
    const before = JSON.parse(await readFile(join(dir, 'usage-stats.json'), 'utf8')).install
    await s.setConsent(false)
    const file = JSON.parse(await readFile(join(dir, 'usage-stats.json'), 'utf8'))
    expect(file.weeks).toEqual({})
    expect(file.install).not.toBe(before)
    s.count('send')
    now = new Date(now.getTime() + 7 * DAY)
    await s.flush()
    expect(posts).toEqual([])
  })

  it('reads a damaged file without crashing', async () => {
    await writeFile(join(dir, 'usage-stats.json'), '{"install":', 'utf8')
    const s = make()
    await s.load()
    expect(s.consent).toBeNull()
    await writeFile(
      join(dir, 'usage-stats.json'),
      JSON.stringify({
        install: 'x',
        firstUse: now.toISOString(),
        consent: true,
        weeks: { '2026-W49': { days: ['a'], features: { send: 'many', reply: 2 } } }
      }),
      'utf8'
    )
    const t = make()
    await t.load()
    await t.flush()
    expect(posts[0]?.body.features).toEqual({ reply: 2 })
  })

  describe('survey', () => {
    it('is offered after 30 days, only once the consent question was answered', async () => {
      const s = make()
      await s.load()
      now = new Date(now.getTime() + 31 * DAY)
      expect(s.surveyDue).toBe(false)
      await s.setConsent(false)
      expect(s.surveyDue).toBe(true)
    })

    it('"Nie teraz" waits 30 days, closing it half a year', async () => {
      const s = make()
      await s.load()
      await s.setConsent(false)
      now = new Date(now.getTime() + 31 * DAY)
      await s.surveyLater()
      now = new Date(now.getTime() + 29 * DAY)
      expect(s.surveyDue).toBe(false)
      now = new Date(now.getTime() + 2 * DAY)
      expect(s.surveyDue).toBe(true)
      await s.surveyClose()
      now = new Date(now.getTime() + 181 * DAY)
      expect(s.surveyDue).toBe(false)
    })

    it('sends the address only when the user agreed to be contacted', async () => {
      const s = make()
      await s.load()
      await s.setConsent(false)
      await s.surveyAnswer({ score: 7, comment: '  Dobrze  ', contact: false }, 'ania@sklep.pl')
      await s.surveyAnswer({ score: 3, comment: '', contact: true }, 'ania@sklep.pl')
      expect(posts.map((p) => [p.path, p.body.contact, p.body.score])).toEqual([
        ['/v1/survey', null, 7],
        ['/v1/survey', 'ania@sklep.pl', 3]
      ])
      expect(posts[0]?.body.comment).toBe('Dobrze')
    })

    it('keeps an answer when offline and sends it with the next flush', async () => {
      const s = make()
      await s.load()
      await s.setConsent(false)
      answer = 'failed'
      await s.surveyAnswer({ score: 10, comment: 'Super', contact: false }, null)
      expect(s.surveyDue).toBe(false)
      answer = 'ok'
      await s.flush()
      await s.flush()
      expect(posts.filter((p) => p.path === '/v1/survey')).toHaveLength(2)
      expect(posts.at(-1)?.body.score).toBe(10)
    })
  })

  it('saves counters a moment later, not on every click', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const s = make()
      await s.load()
      await s.setConsent(true)
      s.count('send')
      const early = JSON.parse(await readFile(join(dir, 'usage-stats.json'), 'utf8'))
      expect(Object.values(early.weeks)).toHaveLength(1)
      expect((Object.values(early.weeks)[0] as { features: object }).features).toEqual({})
      await vi.advanceTimersByTimeAsync(2500)
      await vi.waitFor(async () => {
        const later = JSON.parse(await readFile(join(dir, 'usage-stats.json'), 'utf8'))
        expect((Object.values(later.weeks)[0] as { features: object }).features).toEqual({
          send: 1
        })
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
