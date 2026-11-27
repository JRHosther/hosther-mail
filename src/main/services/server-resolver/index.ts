export interface ServerInfo {
  imapHost: string
  imapPort: 993
  /** Same server as IMAP; port 465 = TLS from the first byte */
  smtpHost: string
  smtpPort: 465
}

/** Finds the Hosther server for an e-mail address; null when the domain is not hosted by Hosther. */
export interface ServerResolver {
  resolve(email: string): Promise<ServerInfo | null>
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

/**
 * Parses "domain=host,domain2=host2". Invalid entries are skipped and reported,
 * so a typo in configuration cannot point the app at an arbitrary string.
 */
export function parseServerMap(raw: string | undefined): {
  map: Map<string, string>
  invalid: string[]
} {
  const map = new Map<string, string>()
  const invalid: string[] = []
  for (const entry of (raw ?? '').split(',')) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    const [domain, host, ...rest] = trimmed.split('=').map((p) => p.trim().toLowerCase())
    if (!domain || !host || rest.length > 0 || !isValidHostname(domain) || !isValidHostname(host)) {
      invalid.push(trimmed)
      continue
    }
    map.set(domain, host)
  }
  return { map, invalid }
}

/** M1 implementation: a static domain → host map built into the app. */
export class StaticServerResolver implements ServerResolver {
  constructor(private readonly map: Map<string, string>) {}

  async resolve(email: string): Promise<ServerInfo | null> {
    const domain = domainOf(email)
    if (!domain) return null
    const host = this.map.get(domain)
    return host ? { imapHost: host, imapPort: 993, smtpHost: host, smtpPort: 465 } : null
  }
}
