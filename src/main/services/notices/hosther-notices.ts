import { app, net } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { HostherStatus } from '@shared/ipc'
import { logger } from '../diagnostics/logger'
import { HOSTHER_MAIL_SERVERS } from '../server-resolver'
import {
  dismissNotice,
  EMPTY_NOTICE_STATE,
  MAX_FILE_CHARS,
  parseNoticeFile,
  readNoticeState,
  visibleNotices,
  type NoticeState,
  type ParsedNotice
} from './notice-file'
import { probePort, serverDown, type PortAnswer } from './server-check'

/**
 * The notice file lives in its own small public repository, so the code repository can
 * be private and the notices still work when the Hosther server itself is down.
 */
export const NOTICES_URL =
  'https://raw.githubusercontent.com/JRHosther/hosther-komunikaty/main/komunikat.txt'

const FETCH_EVERY_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 10_000
/** How long the mail connection must be lost before the server is checked */
const TROUBLE_GRACE_MS = 60 * 1000
const RECHECK_MS = 60 * 1000

export interface NoticeHost {
  /** The name the logged-in account connects to (may be the customer's domain), if any */
  accountHost(): string | null
  broadcast(status: HostherStatus): void
}

/**
 * Messages from Hosther and the automatic "server does not answer" signal.
 * Reads one text file from GitHub every few minutes (no data about the user is sent);
 * when the mail connection is lost, checks whether the server answers at all.
 */
export class HostherNotices {
  private all: ParsedNotice[] = []
  private state: NoticeState = EMPTY_NOTICE_STATE
  private stateLoaded = false
  private down = false
  /** The mail connection is lost (or a login failed for network reasons) */
  private troubled = false
  private fetchTimer: NodeJS.Timeout | null = null
  private troubleTimer: NodeJS.Timeout | null = null
  private checking: Promise<void> | null = null
  private last = ''

  constructor(
    private readonly host: NoticeHost,
    private readonly url: string = NOTICES_URL
  ) {}

  start(): void {
    void this.refresh()
    this.fetchTimer ??= setInterval(() => void this.refresh(), FETCH_EVERY_MS)
  }

  /** The current status for this screen (login screen: outages only). */
  async status(): Promise<HostherStatus> {
    await this.loadState()
    const loggedIn = this.host.accountHost() !== null
    const { notices, state } = visibleNotices(this.all, this.state, new Date(), loggedIn)
    if (state !== this.state) {
      this.state = state
      await this.saveState()
    }
    return { notices, serverDown: this.down }
  }

  async dismiss(id: string): Promise<HostherStatus> {
    await this.loadState()
    this.state = dismissNotice(this.state, id, new Date())
    await this.saveState()
    return this.publish()
  }

  /** The page of a shown notice; null when there is none (or it is not on hosther.pl). */
  linkFor(id: string): string | null {
    return this.all.find((n) => n.id === id)?.link ?? null
  }

  /** Fetches the notice file again, e.g. after the computer wakes up. */
  async refresh(): Promise<boolean> {
    const internet = await this.fetchFile()
    await this.publish()
    return internet
  }

  /** Mail connection state from the inbox watcher. */
  connection(state: 'online' | 'reconnecting'): void {
    if (state === 'online') {
      this.clearTrouble()
      return
    }
    if (this.troubled) return
    this.troubled = true
    this.troubleTimer = setTimeout(() => this.troubleTick(), TROUBLE_GRACE_MS)
  }

  /** A login failed for network reasons: check the server now. */
  loginTrouble(): void {
    this.clearTroubleTimer()
    this.troubled = true
    this.troubleTick()
  }

  /** Logged in, or logged out: the connection problem (if any) is over or no longer ours. */
  sessionChanged(): void {
    this.clearTrouble()
    void this.publish()
  }

  private troubleTick(): void {
    this.troubleTimer = null
    void this.checkServer().then(() => {
      // Keep watching until the connection comes back. On the login screen there is
      // no connection to watch: stop as soon as the server answers.
      if (this.host.accountHost() === null && !this.down) this.troubled = false
      if (this.troubled) this.troubleTimer ??= setTimeout(() => this.troubleTick(), RECHECK_MS)
    })
  }

  private clearTroubleTimer(): void {
    if (this.troubleTimer) clearTimeout(this.troubleTimer)
    this.troubleTimer = null
  }

  private clearTrouble(): void {
    this.troubled = false
    this.clearTroubleTimer()
    if (this.down) {
      this.down = false
      logger.info('mail server answers again')
      void this.publish()
    }
  }

  private checkServer(): Promise<void> {
    this.checking ??= this.runCheck().finally(() => {
      this.checking = null
    })
    return this.checking
  }

  private async runCheck(): Promise<void> {
    const main = HOSTHER_MAIL_SERVERS[0]!
    const names = [...new Set([main, this.host.accountHost() ?? main])]
    const [internet, web, ...mail] = await Promise.all([
      this.fetchFile(),
      probePort(main, 443),
      ...names.flatMap((name) => [probePort(name, 993), probePort(name, 465)])
    ] as [Promise<boolean>, Promise<PortAnswer>, ...Promise<PortAnswer>[]])
    // The connection may have come back while checking.
    const down = this.troubled && serverDown({ internet, web, mail })
    logger.info('mail server check', { internet, web, mail, down })
    if (down !== this.down) {
      this.down = down
      if (down) logger.warn('mail server does not answer (shown to the user)')
    }
    await this.publish()
  }

  /** true when GitHub answered at all (the internet works), whatever the file says. */
  private async fetchFile(): Promise<boolean> {
    try {
      const res = await net.fetch(this.url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (res.status === 200) {
        this.all = parseNoticeFile((await res.text()).slice(0, MAX_FILE_CHARS))
      } else if (res.status === 404) {
        // No file (yet): no notices.
        this.all = []
      } else {
        logger.warn('notice file: unexpected answer', { status: res.status })
      }
      return true
    } catch (err) {
      logger.info('notice file not reachable', { error: String(err) })
      return false
    }
  }

  private async publish(): Promise<HostherStatus> {
    const status = await this.status()
    const key = JSON.stringify(status)
    if (key !== this.last) {
      this.last = key
      this.host.broadcast(status)
    }
    return status
  }

  private statePath(): string {
    return join(app.getPath('userData'), 'notices.json')
  }

  private async loadState(): Promise<void> {
    if (this.stateLoaded) return
    this.stateLoaded = true
    try {
      this.state = readNoticeState(JSON.parse(await readFile(this.statePath(), 'utf8')))
    } catch {
      this.state = EMPTY_NOTICE_STATE
    }
  }

  private async saveState(): Promise<void> {
    try {
      await writeFile(this.statePath(), JSON.stringify(this.state), 'utf8')
    } catch (err) {
      logger.warn('saving notice state failed', err)
    }
  }
}
