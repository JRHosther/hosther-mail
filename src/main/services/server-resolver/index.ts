import { isIP } from 'node:net'
import { domainToASCII } from 'node:url'

export interface ServerInfo {
  imapHost: string
  imapPort: 993
  /** Same server as IMAP; port 465 = TLS from the first byte */
  smtpHost: string
  smtpPort: 465
}

/**
 * The only mail servers the app ever connects to. The lookup service can only pick
 * one of these, so a wrong or tampered answer cannot point the app elsewhere.
 */
export const HOSTHER_MAIL_SERVERS: readonly string[] = ['serwer.hosther.pl']

export type Lookup =
  /** addresses: the server's public IPs, to check a customer's domain name against */
  | { status: 'hosted'; server: ServerInfo; addresses: string[] }
  | { status: 'notHosted' }
  /** The lookup service did not answer; fallback is the server to try, if there is one */
  | { status: 'unavailable'; fallback: ServerInfo | null }

/** Finds the Hosther server for an e-mail address. */
export interface ServerResolver {
  lookup(email: string): Promise<Lookup>
  /** Server for an account that has logged in before: no network, for a fast start. */
  serverForAccount(email: string): ServerInfo | null
}

const HOSTNAME_RE = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/

export function isValidHostname(value: string): boolean {
  return HOSTNAME_RE.test(value)
}

export function domainOf(email: string): string | null {
  const at = email.lastIndexOf('@')
  if (at < 1 || at === email.length - 1) return null
  return email
    .slice(at + 1)
    .trim()
    .toLowerCase()
}

export function serverInfo(host: string): ServerInfo {
  return { imapHost: host, imapPort: 993, smtpHost: host, smtpPort: 465 }
}

type FetchLike = (
  url: string,
  init: { signal: AbortSignal }
) => Promise<{
  status: number
  json(): Promise<unknown>
}>

const LOOKUP_TIMEOUT_MS = 6000

/** Asks the Hosther API (api.hosther.pl) which server hosts a domain. */
export class ApiServerResolver implements ServerResolver {
  constructor(
    private readonly apiBase: string,
    private readonly fetchFn: FetchLike,
    private readonly allowed: readonly string[] = HOSTHER_MAIL_SERVERS,
    private readonly onProblem: (msg: string, data?: unknown) => void = () => undefined
  ) {}

  private fallback(): ServerInfo | null {
    // With a single Hosther mail server there is nothing to choose: use it.
    return this.allowed.length === 1 && this.allowed[0] ? serverInfo(this.allowed[0]) : null
  }

  serverForAccount(_email: string): ServerInfo | null {
    return this.fallback()
  }

  async lookup(email: string): Promise<Lookup> {
    const raw = domainOf(email)
    const domain = raw ? domainToASCII(raw) : ''
    if (!domain || !isValidHostname(domain)) return { status: 'notHosted' }

    const url = `${this.apiBase}/v1/resolve?domain=${encodeURIComponent(domain)}`
    try {
      const res = await this.fetchFn(url, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) })
      if (res.status === 404) return { status: 'notHosted' }
      if (res.status === 200) {
        const body = (await res.json()) as { server?: unknown; addresses?: unknown }
        const host = typeof body.server === 'string' ? body.server.toLowerCase() : ''
        const addresses = Array.isArray(body.addresses)
          ? body.addresses.filter((a): a is string => typeof a === 'string' && isIP(a) !== 0)
          : []
        if (this.allowed.includes(host)) {
          return { status: 'hosted', server: serverInfo(host), addresses }
        }
        this.onProblem('lookup answered a server outside the allowed list', { host })
      } else {
        this.onProblem('lookup failed', { status: res.status })
      }
    } catch (err) {
      this.onProblem('lookup unreachable', err)
    }
    return { status: 'unavailable', fallback: this.fallback() }
  }
}

type DnsLookup = (host: string) => Promise<string[]>

/**
 * Some company networks let mail through only to names they know, such as the
 * customer's own domain that Outlook uses, and not to serwer.hosther.pl. The
 * customer's domain may stand in for the Hosther server only when it resolves to
 * one of that server's addresses; the TLS certificate is still checked for the name.
 */
export async function customerDomainServer(
  email: string,
  serverAddresses: string[],
  lookupAddresses: DnsLookup
): Promise<ServerInfo | null> {
  const raw = domainOf(email)
  const domain = raw ? domainToASCII(raw) : ''
  if (!domain || !isValidHostname(domain) || serverAddresses.length === 0) return null
  if (HOSTHER_MAIL_SERVERS.includes(domain)) return null
  try {
    const found = await lookupAddresses(domain)
    return found.some((a) => serverAddresses.includes(a)) ? serverInfo(domain) : null
  } catch {
    return null
  }
}
