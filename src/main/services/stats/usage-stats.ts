// Anonymous weekly usage statistics and the satisfaction survey (M18).
// Nothing is counted or sent without the user's consent (asked once, in a dialog).
// Counted: feature use (numbers only) and error codes, grouped by ISO week; a week is
// sent to the Hosther backend once it is over. Never addresses, subjects, folder names
// or message content. The install id is random and not tied to any mailbox.
// The survey works without the statistics consent: answering it is voluntary anyway.

import { randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STATS_FEATURES, type StatsFeature, type SurveyInput } from '@shared/ipc'

const DAY = 86_400_000
/** First survey after this many days of use */
export const SURVEY_FIRST_DAYS = 30
/** "Nie teraz" */
export const SURVEY_LATER_DAYS = 30
/** After an answer or closing it: at most twice a year */
export const SURVEY_NEXT_DAYS = 182
/** Unsent weeks kept when the backend cannot be reached */
const MAX_WEEKS = 8
const MAX_COMMENT = 1000

interface WeekBucket {
  /** Local dates (YYYY-MM-DD) the program was used */
  days: string[]
  /** Most mailboxes in the program during the week */
  mailboxes: number
  features: Record<string, number>
  errors: Record<string, number>
}

interface PendingSurvey {
  score: number
  comment: string
  contact: string | null
  version: string
  os: string
}

interface StatsFile {
  install: string
  /** null: not asked yet */
  consent: boolean | null
  firstUse: string
  surveyAt: string
  pendingSurvey: PendingSurvey | null
  weeks: Record<string, WeekBucket>
}

/** What a POST to the backend came to: done, refused for good, or try again later. */
export type PostOutcome = 'ok' | 'rejected' | 'failed'

export interface UsageStatsDeps {
  dir: string
  post(path: string, body: object): Promise<PostOutcome>
  now(): Date
  app: { version: string; os: string; osVersion: string; arch: string }
  /** Mailboxes in the program now */
  mailboxCount(): number
  log(msg: string, data?: unknown): void
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** ISO week ("2026-W50") of a moment, by the computer's local date. */
export function localIsoWeek(d: Date): string {
  const t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const day = new Date(t).getUTCDay() || 7
  const thursday = new Date(t + (4 - day) * DAY)
  const year = thursday.getUTCFullYear()
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY / 7) + 1
  return `${year}-W${String(week).padStart(2, '0')}`
}

const isFeature = (k: string): k is StatsFeature =>
  (STATS_FEATURES as readonly string[]).includes(k)
const ERROR_KEY = /^[A-Z][A-Z0-9_]{0,39}$/

function emptyWeek(): WeekBucket {
  return { days: [], mailboxes: 0, features: {}, errors: {} }
}

/** Only whole, non-negative counts survive a damaged file. */
function numbers(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) out[k] = v
  }
  return out
}

function parseFile(raw: unknown, now: Date): StatsFile | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<StatsFile>
  if (typeof r.install !== 'string' || typeof r.firstUse !== 'string') return null
  const weeks: Record<string, WeekBucket> = {}
  for (const [k, w] of Object.entries(r.weeks ?? {})) {
    if (!/^\d{4}-W\d{2}$/.test(k) || !w || typeof w !== 'object') continue
    weeks[k] = {
      days: Array.isArray(w.days) ? w.days.filter((d) => typeof d === 'string').slice(0, 7) : [],
      mailboxes: typeof w.mailboxes === 'number' ? w.mailboxes : 0,
      features: numbers(w.features),
      errors: numbers(w.errors)
    }
  }
  return {
    install: r.install,
    consent: r.consent === true || r.consent === false ? r.consent : null,
    firstUse: r.firstUse,
    surveyAt:
      typeof r.surveyAt === 'string'
        ? r.surveyAt
        : new Date(now.getTime() + SURVEY_FIRST_DAYS * DAY).toISOString(),
    pendingSurvey: r.pendingSurvey ?? null,
    weeks
  }
}

export class UsageStats {
  private file: StatsFile | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private flushing: Promise<void> | null = null

  constructor(private readonly deps: UsageStatsDeps) {}

  private get path(): string {
    return join(this.deps.dir, 'usage-stats.json')
  }

  async load(): Promise<void> {
    const now = this.deps.now()
    try {
      this.file = parseFile(JSON.parse(await readFile(this.path, 'utf8')), now)
    } catch {
      this.file = null
    }
    if (!this.file) {
      // First start with this version: the survey clock starts now.
      this.file = {
        install: randomUUID(),
        consent: null,
        firstUse: now.toISOString(),
        surveyAt: new Date(now.getTime() + SURVEY_FIRST_DAYS * DAY).toISOString(),
        pendingSurvey: null,
        weeks: {}
      }
      await this.save()
    }
  }

  private get f(): StatsFile {
    if (!this.file) throw new Error('usage stats not loaded')
    return this.file
  }

  get consent(): boolean | null {
    return this.file?.consent ?? null
  }

  /** Yes: counting starts. No (or withdrawn): unsent data is dropped and the id renewed. */
  async setConsent(yes: boolean): Promise<void> {
    const f = this.f
    if (!yes) {
      f.weeks = {}
      if (f.consent === true) f.install = randomUUID()
    }
    f.consent = yes
    if (yes) this.touch()
    await this.save()
  }

  /** The current week's bucket, marking today as a day of use. */
  private touch(): WeekBucket {
    const now = this.deps.now()
    const key = localIsoWeek(now)
    const w = (this.f.weeks[key] ??= emptyWeek())
    const today = localDate(now)
    if (!w.days.includes(today)) w.days.push(today)
    w.mailboxes = Math.max(w.mailboxes, Math.min(5, this.deps.mailboxCount()))
    return w
  }

  /** Counts one use of a feature (only with consent). */
  count(feature: StatsFeature, n = 1): void {
    if (this.file?.consent !== true || !isFeature(feature) || n <= 0) return
    const w = this.touch()
    w.features[feature] = (w.features[feature] ?? 0) + n
    this.scheduleSave()
  }

  /** Counts one error code (only with consent). */
  error(code: string): void {
    if (this.file?.consent !== true || !ERROR_KEY.test(code)) return
    const w = this.touch()
    w.errors[code] = (w.errors[code] ?? 0) + 1
    this.scheduleSave()
  }

  /** Marks the program as used today (start, wake-up). */
  used(): void {
    if (this.file?.consent !== true) return
    this.touch()
    this.scheduleSave()
  }

  // ---- survey --------------------------------------------------------------------

  /** Time to show the survey (never before the consent question was answered). */
  get surveyDue(): boolean {
    if (!this.file || this.file.consent === null || this.file.pendingSurvey) return false
    return this.deps.now().getTime() >= Date.parse(this.file.surveyAt)
  }

  async surveyLater(): Promise<void> {
    this.f.surveyAt = new Date(this.deps.now().getTime() + SURVEY_LATER_DAYS * DAY).toISOString()
    await this.save()
  }

  async surveyClose(): Promise<void> {
    this.f.surveyAt = new Date(this.deps.now().getTime() + SURVEY_NEXT_DAYS * DAY).toISOString()
    await this.save()
  }

  /** Saves the answer and sends it; when the backend is unreachable it goes with the next flush. */
  async surveyAnswer(input: SurveyInput, contactEmail: string | null): Promise<void> {
    const f = this.f
    f.surveyAt = new Date(this.deps.now().getTime() + SURVEY_NEXT_DAYS * DAY).toISOString()
    f.pendingSurvey = {
      score: Math.max(0, Math.min(10, Math.round(input.score))),
      comment: input.comment.trim().slice(0, MAX_COMMENT),
      contact: input.contact ? contactEmail : null,
      version: this.deps.app.version,
      os: this.deps.app.os
    }
    await this.save()
    await this.sendSurvey()
  }

  private async sendSurvey(): Promise<void> {
    const pending = this.f.pendingSurvey
    if (!pending) return
    const outcome = await this.deps.post('/v1/survey', pending)
    if (outcome === 'failed') return
    if (outcome === 'rejected') this.deps.log('survey answer refused by the backend')
    this.f.pendingSurvey = null
    await this.save()
  }

  // ---- sending -------------------------------------------------------------------

  /** Sends every finished week (and a waiting survey answer). Safe to call often. */
  flush(): Promise<void> {
    this.flushing ??= this.doFlush().finally(() => {
      this.flushing = null
    })
    return this.flushing
  }

  private async doFlush(): Promise<void> {
    if (!this.file) return
    await this.sendSurvey()
    const f = this.f
    const current = localIsoWeek(this.deps.now())
    const finished = Object.keys(f.weeks)
      .filter((k) => k < current)
      .sort()
    // Too many waiting (the backend was unreachable for weeks): drop the oldest.
    for (const old of finished.splice(0, Math.max(0, finished.length - MAX_WEEKS))) {
      delete f.weeks[old]
    }
    if (f.consent !== true) return
    for (const week of finished) {
      const w = f.weeks[week]
      if (!w) continue
      const outcome = await this.deps.post('/v1/stats', {
        install: f.install,
        week,
        version: this.deps.app.version,
        os: this.deps.app.os,
        osVersion: this.deps.app.osVersion,
        arch: this.deps.app.arch,
        mailboxes: w.mailboxes,
        activeDays: Math.min(7, w.days.length),
        features: w.features,
        errors: w.errors
      })
      if (outcome === 'failed') break
      if (outcome === 'rejected')
        this.deps.log('weekly statistics refused by the backend', { week })
      delete f.weeks[week]
      await this.save()
    }
  }

  // ---- file ----------------------------------------------------------------------

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.save()
    }, 2000)
  }

  async save(): Promise<void> {
    if (!this.file) return
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    const tmp = `${this.path}.tmp`
    try {
      await writeFile(tmp, JSON.stringify(this.file), 'utf8')
      await rename(tmp, this.path)
    } catch (err) {
      this.deps.log('saving usage statistics failed', err)
    }
  }
}
