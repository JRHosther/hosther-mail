import { net } from 'electron'
import type { ImapFlow } from 'imapflow'
import type { Result } from '@shared/errors'
import type { MessageSummary, SessionInfo } from '@shared/ipc'
import { mapImapError } from '../../errors/map-error'
import { clearCredentials, loadCredentials, saveCredentials } from '../auth/credential-store'
import { forgetSecrets, logger, registerSecret } from '../diagnostics/logger'
import type { ServerInfo, ServerResolver } from '../server-resolver'
import { createImapClient, listInbox } from './imap-client'

interface ActiveAccount {
  email: string
  password: string
  server: ServerInfo
}

const LOGGED_OUT: SessionInfo = { loggedIn: false }

/** Holds the single account of the MVP and its IMAP connection. Lives in the main process only. */
export class MailSession {
  private account: ActiveAccount | null = null
  private client: ImapFlow | null = null
  private connecting: Promise<ImapFlow> | null = null

  constructor(private readonly resolver: ServerResolver) {}

  async getSession(): Promise<Result<SessionInfo>> {
    if (this.account) return { ok: true, data: { loggedIn: true, email: this.account.email } }

    const stored = await loadCredentials()
    if (!stored) return { ok: true, data: LOGGED_OUT }

    const server = await this.resolver.resolve(stored.email)
    if (!server) {
      logger.warn('stored account domain no longer resolvable, clearing')
      await clearCredentials()
      return { ok: true, data: LOGGED_OUT }
    }
    registerSecret(stored.password)
    this.account = { ...stored, server }
    logger.info('session restored', { email: stored.email, host: server.imapHost })
    return { ok: true, data: { loggedIn: true, email: stored.email } }
  }

  async login(email: string, password: string): Promise<Result<SessionInfo>> {
    const server = await this.resolver.resolve(email)
    if (!server) {
      logger.info('login rejected: domain not served', { domain: email.split('@')[1] })
      return { ok: false, code: 'DOMAIN_NOT_HOSTHER' }
    }

    await this.disconnect()
    registerSecret(password)
    const client = this.wireClient(createImapClient(server, email, password))
    try {
      await client.connect()
    } catch (err) {
      const code = mapImapError(err, net.isOnline())
      logger.warn('login failed', { host: server.imapHost, code }, err)
      return { ok: false, code }
    }

    this.client = client
    this.account = { email, password, server }
    const persisted = await saveCredentials({ email, password }).catch((err) => {
      logger.error('saving credentials failed', err)
      return false
    })
    logger.info('login ok', { email, host: server.imapHost, persisted })
    return { ok: true, data: { loggedIn: true, email } }
  }

  async logout(): Promise<Result<SessionInfo>> {
    await this.disconnect()
    this.account = null
    await clearCredentials()
    forgetSecrets()
    logger.info('logged out')
    return { ok: true, data: LOGGED_OUT }
  }

  async listInbox(): Promise<Result<MessageSummary[]>> {
    if (!this.account) return { ok: false, code: 'NOT_LOGGED_IN' }
    try {
      const client = await this.ensureClient()
      return { ok: true, data: await listInbox(client) }
    } catch (err) {
      const code = mapImapError(err, net.isOnline())
      logger.warn('listInbox failed', { code }, err)
      if (code === 'AUTH_FAILED') {
        // The password changed since it was saved: drop it and ask again.
        await this.logout()
        return { ok: false, code: 'SESSION_EXPIRED' }
      }
      return { ok: false, code }
    }
  }

  private async ensureClient(): Promise<ImapFlow> {
    if (this.client?.usable) return this.client
    if (this.connecting) return this.connecting
    const account = this.account
    if (!account) throw new Error('no account')

    this.connecting = (async () => {
      const client = this.wireClient(
        createImapClient(account.server, account.email, account.password)
      )
      await client.connect()
      this.client = client
      return client
    })()
    try {
      return await this.connecting
    } finally {
      this.connecting = null
    }
  }

  private wireClient(client: ImapFlow): ImapFlow {
    // Without an 'error' listener a dropped socket would crash the main process.
    client.on('error', (err) => logger.warn('imap connection error', err))
    client.on('close', () => {
      if (this.client === client) this.client = null
    })
    return client
  }

  private async disconnect(): Promise<void> {
    const client = this.client
    this.client = null
    if (!client) return
    try {
      await client.logout()
    } catch {
      client.close()
    }
  }

  async shutdown(): Promise<void> {
    await this.disconnect()
  }
}
