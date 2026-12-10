import { isIP } from 'node:net'
import type { AuthSummary } from './phishing'

const UNKNOWN: AuthSummary = { dmarc: 'unknown' }
const TIMEOUT_MS = 4000

function isPublicIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split('.').map(Number)
    return !(
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    )
  }
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase()
    return !(v === '::1' || v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd'))
  }
  return false
}

/**
 * The address that handed the message to the mail server: the first public address in
 * the Received headers, newest first. Local hops (spam filters on the server itself)
 * are skipped, so SPF is checked against the real sending server.
 */
export function deliveringIp(source: Buffer | string): string | undefined {
  const text = typeof source === 'string' ? source : source.toString('latin1')
  const end = text.search(/\r?\n\r?\n/)
  const header = (end < 0 ? text : text.slice(0, end)).replace(/\r?\n[ \t]+/g, ' ')
  for (const line of header.split(/\r?\n/)) {
    if (!/^received:/i.test(line)) continue
    const fromPart = /^received:\s*from\s+(.*?)(?:\s+by\s|;|$)/i.exec(line)?.[1] ?? ''
    for (const m of fromPart.matchAll(/\[(?:ipv6:)?([0-9a-f.:]+)\]/gi)) {
      const ip = m[1] ?? ''
      if (isPublicIp(ip)) return ip
    }
  }
  return undefined
}

/**
 * Checks the sender with DKIM, SPF and DMARC (mailauth), independent of the server's
 * own configuration. Any problem (no DNS, timeout) gives "unknown": never a warning.
 */
export async function authenticateSender(source: Buffer): Promise<AuthSummary> {
  try {
    const { authenticate } = await import('mailauth')
    const ip = deliveringIp(source)
    const run = authenticate(source, {
      ...(ip ? { ip } : {}),
      disableArc: true,
      disableBimi: true
    })
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))
    const result = await Promise.race([run, timeout])
    if (!result || !result.dmarc) return UNKNOWN
    const status = String(result.dmarc.status?.result ?? '')
    const policy = result.dmarc.policy as AuthSummary['policy']
    if (status === 'pass') return { dmarc: 'pass', policy }
    if (status === 'fail') return { dmarc: 'fail', policy }
    if (status === 'none') return { dmarc: 'none' }
    return UNKNOWN
  } catch {
    return UNKNOWN
  }
}
