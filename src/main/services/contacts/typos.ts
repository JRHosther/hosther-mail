// Catches typos in recipient addresses before sending: an address that is not known
// but is one or two letters away from a known address or a popular mail domain.
// Pure functions; the known addresses come from the address book and from senders.

import type { RecipientCheck } from '@shared/ipc'
import { editDistance } from '../edit-distance'

/** Mail domains people often write to (a typo in these is the most common mistake). */
export const POPULAR_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'wp.pl',
  'o2.pl',
  'op.pl',
  'onet.pl',
  'onet.eu',
  'poczta.onet.pl',
  'vp.pl',
  'interia.pl',
  'interia.eu',
  'interia.com',
  'poczta.fm',
  'gazeta.pl',
  'tlen.pl',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'protonmail.com',
  'proton.me',
  'hosther.pl'
]

/** Misspelled endings: "gmail.con", "wp.ppl". */
const TLD_FIXES: Record<string, string> = {
  con: 'com',
  cmo: 'com',
  cm: 'com',
  om: 'com',
  comm: 'com',
  xom: 'com',
  vom: 'com',
  ppl: 'pl',
  pll: 'pl',
  lp: 'pl',
  pk: 'pl',
  ol: 'pl'
}

function split(email: string): { local: string; domain: string } {
  const at = email.lastIndexOf('@')
  return { local: email.slice(0, at), domain: email.slice(at + 1) }
}

/** How many letters may differ in a name of this length (short names: none). */
function tolerance(length: number): number {
  if (length < 4) return 0
  return length >= 8 ? 2 : 1
}

/** The domain the user probably meant, if this one looks like a typo of a known one. */
function fixDomain(domain: string, knownDomains: Set<string>): string | null {
  if (knownDomains.has(domain)) return null
  const dot = domain.lastIndexOf('.')
  if (dot < 0) return null
  const name = domain.slice(0, dot)
  const tld = domain.slice(dot + 1)

  const fixedTld = TLD_FIXES[tld]
  if (fixedTld && knownDomains.has(`${name}.${fixedTld}`)) return `${name}.${fixedTld}`

  // Same ending, the name differs by a letter or two ("gmial.com", "hotelmaratn.pl").
  // Different endings are different domains (interia.eu, interia.pl).
  let best: { domain: string; d: number } | null = null
  for (const known of knownDomains) {
    const kd = known.lastIndexOf('.')
    if (known.slice(kd + 1) !== (fixedTld ?? tld)) continue
    const knownName = known.slice(0, kd)
    const d = editDistance(name, knownName)
    if (d === 0 && !fixedTld) continue
    if (d > tolerance(knownName.length)) continue
    if (!best || d < best.d) best = { domain: known, d }
  }
  return best?.domain ?? null
}

/** A known address on the same domain whose name differs by a letter or two. */
function closeAddress(local: string, domain: string, known: Set<string>): string | null {
  let best: { email: string; d: number } | null = null
  for (const k of known) {
    const p = split(k)
    if (p.domain !== domain) continue
    const d = editDistance(local, p.local)
    if (d === 0 || d > tolerance(p.local.length)) continue
    if (!best || d < best.d) best = { email: k, d }
  }
  return best?.email ?? null
}

/**
 * Checks each recipient: known (written to or heard from before), a probable typo
 * (with the address the user probably meant), or simply new.
 */
export function checkRecipients(recipients: string[], knownAddresses: string[]): RecipientCheck[] {
  const known = new Set(
    knownAddresses.map((a) => a.trim().toLowerCase()).filter((a) => a.includes('@'))
  )
  const knownDomains = new Set(POPULAR_DOMAINS)
  for (const k of known) knownDomains.add(split(k).domain)

  return recipients.map((email) => {
    const key = email.trim().toLowerCase()
    if (known.has(key) || !key.includes('@')) return { email, status: 'known' as const }
    const { local, domain } = split(key)
    const fixedDomain = fixDomain(domain, knownDomains)
    const suggestion = fixedDomain ? `${local}@${fixedDomain}` : closeAddress(local, domain, known)
    if (suggestion) return { email, status: 'typo' as const, suggestion }
    return { email, status: 'new' as const }
  })
}
