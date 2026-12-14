import { app, net } from 'electron'
import { readFile } from 'node:fs/promises'
import { arch, homedir, release, version as osVersion } from 'node:os'
import { connect as tlsConnect } from 'node:tls'
import { SUPPORT_EMAIL } from '@shared/ipc'
import { mapImapError } from '../../errors/map-error'
import { mapSmtpError } from '../../errors/map-smtp-error'
import { verifySmtp } from '../compose/smtp'
import { createImapClient } from '../mail/imap-client'
import type { ActiveAccount } from '../mail/mail-session'
import { getQuota } from '../mail/organize'
import { domainOf, HOSTHER_MAIL_SERVERS, type ServerResolver } from '../server-resolver'
import { getSettings } from '../settings'
import { logFilePath, logger, scrub } from './logger'
import { recentErrors } from './recent-errors'
import {
  buildReport,
  buildSummary,
  LOG_TAIL_LINES,
  tailLines,
  type CheckResult,
  type ReportInput
} from './report'

const CHECK_TIMEOUT_MS = 10_000

export interface CollectedReport {
  text: string
  summary: string
  /** Both live checks passed, so a message can be sent from the app */
  mailboxWorks: boolean
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout()
      reject(Object.assign(new Error('check timed out'), { code: 'ETIMEDOUT' }))
    }, ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      }
    )
  })
}

async function timed(name: string, fn: () => Promise<string>, mapErr: (e: unknown) => string) {
  const start = Date.now()
  try {
    const detail = await fn()
    return { name, ok: true, detail, ms: Date.now() - start } satisfies CheckResult
  } catch (err) {
    const code = mapErr(err)
    logger.warn(`support check failed: ${name}`, { code }, err)
    return { name, ok: false, detail: code, ms: Date.now() - start } satisfies CheckResult
  }
}

/** Fresh IMAP login (separate from the app's connection, so a failure cannot end the session). */
async function checkImap(account: ActiveAccount) {
  let capabilities: string[] | null = null
  let quota: ReportInput['quota'] = null
  const result = await timed(
    'Odbiór poczty (IMAP)',
    async () => {
      const client = createImapClient(account.server, account.email, account.password)
      client.on('error', () => undefined)
      await withTimeout(client.connect(), CHECK_TIMEOUT_MS, () => client.close())
      try {
        capabilities = [...client.capabilities.keys()]
        quota = await getQuota(client).catch(() => null)
      } finally {
        await client.logout().catch(() => client.close())
      }
      return 'logowanie OK'
    },
    (e) => mapImapError(e, net.isOnline())
  )
  return { result, capabilities, quota }
}

function checkSmtp(account: ActiveAccount) {
  return timed(
    'Wysyłka poczty (SMTP)',
    async () => {
      await verifySmtp(
        account.server,
        { user: account.email, pass: account.password },
        CHECK_TIMEOUT_MS
      )
      return 'logowanie OK'
    },
    (e) => mapSmtpError(e, net.isOnline())
  )
}

/** Without a password: is the server reachable, with a valid certificate? */
function checkReachable(host: string, port: number) {
  return timed(
    `Połączenie ${host}:${port}`,
    () =>
      new Promise<string>((resolve, reject) => {
        const socket = tlsConnect({
          host,
          port,
          servername: host,
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true,
          timeout: CHECK_TIMEOUT_MS
        })
        socket.once('secureConnect', () => {
          socket.destroy()
          resolve('odpowiada, certyfikat ważny')
        })
        socket.once('timeout', () => {
          socket.destroy()
          reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
        })
        socket.once('error', reject)
      }),
    (e) => mapImapError(e, net.isOnline())
  )
}

/**
 * Which names and ports this computer can reach (no login): the Hosther server and the
 * customer's own domain, for reading (993) and sending (465). Shows a network that
 * blocks a name or a port at a glance.
 */
function reachability(host: string, email: string): Promise<CheckResult[]> {
  const domain = domainOf(email)
  const hosts = [...new Set([host, ...HOSTHER_MAIL_SERVERS, ...(domain ? [domain] : [])])]
  return Promise.all(hosts.flatMap((h) => [993, 465].map((port) => checkReachable(h, port))))
}

async function settingsSummary(email: string): Promise<string[]> {
  const s = await getSettings(email)
  return [
    `podpis: ${s.signatureHtml ? (s.signatureMode === 'html' ? 'tak, kod HTML' : 'tak, prosty') : 'nie'}`,
    `czcionka: ${s.fontFamily} ${s.fontSize} px`,
    `wielkość tekstu w programie: ${s.textSize}`,
    `szablony odpowiedzi: ${s.templates.length}`
  ]
}

async function readLogTail(): Promise<string> {
  try {
    return tailLines(await readFile(logFilePath(), 'utf8'), LOG_TAIL_LINES)
  } catch {
    return ''
  }
}

/** Gathers everything for the support report, including live connection checks. */
export async function collectReport(
  account: ActiveAccount | null,
  typedEmail: string | null,
  resolver: ServerResolver,
  mailboxes: ReportInput['mailboxes'] = []
): Promise<CollectedReport> {
  const checks: CheckResult[] = []
  let capabilities: string[] | null = null
  let quota: ReportInput['quota'] = null
  let typedDomain: ReportInput['typedDomain'] = null
  let mailboxOk = false

  if (account) {
    const [imap, smtp] = await Promise.all([checkImap(account), checkSmtp(account)])
    checks.push(imap.result, smtp)
    mailboxOk = imap.result.ok && smtp.ok
    capabilities = imap.capabilities
    quota = imap.quota
  } else if (typedEmail) {
    const found = await resolver.lookup(typedEmail)
    typedDomain = found.status
    const server =
      found.status === 'hosted'
        ? found.server
        : found.status === 'unavailable'
          ? found.fallback
          : null
    if (server) checks.push(...(await reachability(server.imapHost, typedEmail)))
  }
  if (account) checks.push(...(await reachability(account.server.imapHost, account.email)))

  const input: ReportInput = {
    generatedAt: new Date(),
    app: {
      version: app.getVersion(),
      electron: process.versions.electron,
      os: `${osVersion()} ${release()}`,
      arch: arch(),
      locale: app.getLocale()
    },
    online: net.isOnline(),
    account: account
      ? {
          email: account.email,
          imapHost: account.server.imapHost,
          smtpHost: account.server.smtpHost
        }
      : null,
    typedEmail: account ? null : typedEmail,
    typedDomain,
    mailboxes,
    checks,
    capabilities,
    quota,
    settings: account ? await settingsSummary(account.email).catch(() => null) : null,
    recentErrors: recentErrors(),
    logTail: await readLogTail(),
    homeDir: homedir(),
    secrets: account ? [account.password] : []
  }
  logger.info('support report generated', { checksOk: checks.every((c) => c.ok) })
  return {
    // scrub() is a second line of defence: it removes every password the app has seen.
    text: scrub(buildReport(input, SUPPORT_EMAIL)),
    summary: scrub(buildSummary(input, SUPPORT_EMAIL)),
    mailboxWorks: account !== null && mailboxOk
  }
}
