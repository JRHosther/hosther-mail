import { net } from 'electron'
import type { ImapFlow } from 'imapflow'
import type { ConnectionState } from '@shared/ipc'
import { mapImapError } from '../../errors/map-error'
import { logger } from '../diagnostics/logger'
import type { ServerInfo } from '../server-resolver'
import { createImapClient } from './imap-client'

export interface WatcherEvents {
  changed(folder: string): void
  connection(state: ConnectionState): void
  authFailed(): void
}

export interface WatchedAccount {
  email: string
  password: string
  server: ServerInfo
}

const BACKOFF_SECONDS = [2, 5, 15, 30, 60]

/**
 * A dedicated IMAP connection that keeps INBOX selected so the server can push
 * new mail (imapflow enters IDLE automatically). Reconnects on its own with
 * growing delays; wake() retries at once, e.g. after the computer resumes.
 */
export class InboxWatcher {
  private client: ImapFlow | null = null
  private account: WatchedAccount | null = null
  private timer: NodeJS.Timeout | null = null
  private attempt = 0
  private connecting = false
  private hadConnection = false

  constructor(private readonly events: WatcherEvents) {}

  start(account: WatchedAccount): void {
    this.stop()
    this.account = account
    this.hadConnection = false
    void this.connect()
  }

  stop(): void {
    this.account = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.attempt = 0
    const client = this.client
    this.client = null
    client?.close()
  }

  wake(): void {
    if (!this.account || this.client?.usable) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.attempt = 0
    void this.connect()
  }

  private async connect(): Promise<void> {
    const account = this.account
    if (!account || this.connecting) return
    this.connecting = true
    const client = createImapClient(account.server, account.email, account.password)
    client.on('error', (err) => logger.warn('watcher connection error', err))
    client.on('exists', (e: { path: string }) => this.events.changed(e.path))
    client.on('expunge', (e: { path: string }) => this.events.changed(e.path))
    client.on('flags', (e: { path: string }) => this.events.changed(e.path))
    client.on('close', () => {
      if (this.client !== client) return
      this.client = null
      if (this.account) {
        logger.info('watcher connection closed, will reconnect')
        this.events.connection('reconnecting')
        this.schedule()
      }
    })

    try {
      await client.connect()
      await client.mailboxOpen('INBOX', { readOnly: true })
      if (this.account !== account) {
        client.close()
        return
      }
      this.client = client
      this.attempt = 0
      this.events.connection('online')
      // After a reconnect, refresh in case mail arrived while we were away.
      if (this.hadConnection) this.events.changed('INBOX')
      this.hadConnection = true
    } catch (err) {
      client.close()
      const code = mapImapError(err, net.isOnline())
      logger.warn('watcher connect failed', { code }, err)
      if (this.account !== account) return
      if (code === 'AUTH_FAILED') {
        this.stop()
        this.events.authFailed()
        return
      }
      this.events.connection('reconnecting')
      this.schedule()
    } finally {
      this.connecting = false
    }
  }

  private schedule(): void {
    if (this.timer || !this.account) return
    const delay = BACKOFF_SECONDS[Math.min(this.attempt, BACKOFF_SECONDS.length - 1)]! * 1000
    this.attempt++
    this.timer = setTimeout(() => {
      this.timer = null
      void this.connect()
    }, delay)
  }
}
