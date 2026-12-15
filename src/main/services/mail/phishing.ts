// Recognizes mail that may be fake (phishing). Pure functions: the inputs are the
// sender, the links found by the sanitizer and the sender authentication result.
// It never declares a message safe; it only reports signals, in plain Polish.

import { isIP } from 'node:net'
import type { MailWarning, WarningLevel } from '@shared/ipc'
import { editDistance } from '../edit-distance'
import { BRANDS, type Brand } from './brands'
import { assessLink } from './links'

/** DMARC outcome for the From domain ('unknown' when it could not be checked). */
export interface AuthSummary {
  dmarc: 'pass' | 'fail' | 'none' | 'unknown'
  /** The domain's published policy, when it has one */
  policy?: 'reject' | 'quarantine' | 'none'
}

export interface MessageFacts {
  fromName: string
  fromAddress: string
  replyTo?: string
  links: { href: string; text: string }[]
  auth: AuthSummary
  /** The account's own domain: its own colleagues are not impersonators */
  ownDomain?: string
}

interface Signal {
  level: WarningLevel
  reason: string
}

/** Lower case, Polish letters folded, so "ZUS", "Zakład" and "zaklad" compare equal. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const MULTI_PART_SUFFIXES = new Set([
  'com.pl',
  'net.pl',
  'org.pl',
  'info.pl',
  'biz.pl',
  'edu.pl',
  'gov.pl',
  'waw.pl',
  'co.uk',
  'org.uk',
  'com.au',
  'co.nz',
  'com.br',
  'co.jp'
])

/** example.com.pl -> example.com.pl; mail.example.com -> example.com */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, '').split('.')
  if (labels.length <= 2) return labels.join('.')
  const lastTwo = labels.slice(-2).join('.')
  return MULTI_PART_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo
}

function domainOf(address: string): string {
  const at = address.lastIndexOf('@')
  return at < 0
    ? ''
    : address
        .slice(at + 1)
        .toLowerCase()
        .replace(/\.$/, '')
}

function belongsTo(domain: string, brand: Brand): boolean {
  return brand.domains.some((d) => domain === d || domain.endsWith(`.${d}`))
}

function hasWord(haystack: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(haystack)
}

/**
 * The brand a sender's display name claims to be, if any. The part of the address
 * before @ is not used: booking@hotel.pl or allegro@shop.pl are ordinary mailboxes.
 */
export function claimedBrand(fromName: string): Brand | null {
  const name = fold(fromName)
  if (!name) return null
  for (const brand of BRANDS) {
    if (brand.exact?.some((e) => name === fold(e))) return brand
    if (brand.terms?.some((t) => hasWord(name, fold(t)))) return brand
  }
  return null
}

/** A brand domain the sender's domain imitates (allegr0.pl, inpost-paczka.com), if any. */
export function lookalikeOf(domain: string): { brand: Brand; real: string } | null {
  const reg = registrableDomain(domain)
  const label = reg.split('.')[0] ?? ''
  for (const brand of BRANDS) {
    if (belongsTo(domain, brand)) return null
  }
  for (const brand of BRANDS) {
    for (const real of brand.domains) {
      const realLabel = registrableDomain(real).split('.')[0] ?? ''
      // Short names (play, plus) are ordinary words: too many innocent look-alikes.
      if (realLabel.length < 5) continue
      const close = label !== realLabel && editDistance(label, realLabel) <= 1
      const contains = label !== realLabel && label.includes(realLabel) && /[-\d]/.test(label)
      if (close || contains) return { brand, real }
    }
  }
  return null
}

const SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  'cutt.ly',
  'is.gd',
  'ow.ly',
  'rebrand.ly',
  'shorturl.at',
  'tiny.cc',
  'rb.gy',
  'goo.su',
  'v.gd',
  't.ly',
  's.id',
  'shorturl.asia'
])

/**
 * Signals from the sender alone (also used for the marker in the message list).
 * Mail from the user's own domain (colleagues) is never treated as impersonation.
 */
export function senderSignals(fromName: string, fromAddress: string, ownDomain = ''): Signal[] {
  const out: Signal[] = []
  const domain = domainOf(fromAddress)
  if (!domain) return out
  if (ownDomain && registrableDomain(domain) === registrableDomain(ownDomain)) return out
  const brand = claimedBrand(fromName)
  if (brand && !belongsTo(domain, brand)) {
    out.push({
      level: 'danger',
      reason: `Podaje się za ${brand.name}, ale wysłano go z adresu w domenie ${domain}, która nie należy do ${brand.name}.`
    })
    return out
  }
  const look = lookalikeOf(domain)
  if (look) {
    out.push({
      level: 'warn',
      reason: `Adres nadawcy (${domain}) łudząco przypomina prawdziwy adres ${look.brand.name} (${look.real}).`
    })
  }
  if (domain.split('.').some((l) => l.startsWith('xn--'))) {
    out.push({
      level: 'warn',
      reason: 'Adres nadawcy zawiera znaki, które tylko udają zwykłe litery.'
    })
  }
  return out
}

/** The marker shown next to a message in the list (sender only, no download needed). */
export function listMarker(
  fromName: string,
  fromAddress: string,
  ownDomain = ''
): WarningLevel | null {
  const signals = senderSignals(fromName, fromAddress, ownDomain)
  if (signals.some((s) => s.level === 'danger')) return 'danger'
  return signals.length > 0 ? 'warn' : null
}

/** Links to Hosther itself (e.g. large-file links, the client panel) are never suspicious. */
function isHostherHost(host: string): boolean {
  return host === 'hosther.pl' || host.endsWith('.hosther.pl')
}

function linkSignals(links: MessageFacts['links'], authenticated: boolean): Signal[] {
  const out: Signal[] = []
  const seen = new Set<string>()
  for (const { href, text } of links) {
    const a = assessLink(href, text)
    if (!a.openable || !a.realHost || isHostherHost(a.realHost)) continue
    const key = `${a.realHost}|${a.shownHost ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    if (isIP(a.realHost.replace(/^\[|\]$/g, '')) !== 0) {
      out.push({
        level: 'danger',
        reason: `Link prowadzi pod sam adres liczbowy (${a.realHost}) zamiast pod nazwę strony.`
      })
      continue
    }
    if (a.mismatch && a.shownHost) {
      const shownBrand = BRANDS.find((b) => belongsTo(a.shownHost ?? '', b))
      if (shownBrand && !belongsTo(a.realHost, shownBrand)) {
        out.push({
          level: 'danger',
          reason: `Link podpisany jako ${a.shownHost} prowadzi w rzeczywistości do ${a.realHost}.`
        })
      } else if (!authenticated) {
        out.push({
          level: 'warn',
          reason: `Link podpisany jako ${a.shownHost} prowadzi do innej strony: ${a.realHost}.`
        })
      }
      continue
    }
    if (!authenticated && SHORTENERS.has(a.realHost)) {
      out.push({
        level: 'warn',
        reason: `Link jest ukryty za skracaczem adresów (${a.realHost}) — nie widać, dokąd prowadzi.`
      })
    }
  }
  return out
}

/** The warning shown above an opened message, or null when nothing looks wrong. */
export function assessMessage(facts: MessageFacts): MailWarning | null {
  const signals: Signal[] = [...senderSignals(facts.fromName, facts.fromAddress, facts.ownDomain)]
  const authenticated = facts.auth.dmarc === 'pass'
  const fromDomain = domainOf(facts.fromAddress)

  if (
    facts.auth.dmarc === 'fail' &&
    (facts.auth.policy === 'reject' || facts.auth.policy === 'quarantine')
  ) {
    signals.push({
      level: 'danger',
      reason: `Nadawca nie przeszedł weryfikacji: wiadomość mogła wysłać ktoś, kto podszywa się pod ${fromDomain}.`
    })
  }

  signals.push(...linkSignals(facts.links, authenticated))

  const replyDomain = facts.replyTo ? domainOf(facts.replyTo) : ''
  if (
    !authenticated &&
    replyDomain &&
    fromDomain &&
    registrableDomain(replyDomain) !== registrableDomain(fromDomain)
  ) {
    signals.push({
      level: 'warn',
      reason: `Odpowiedź trafi na inny adres (${facts.replyTo}) niż adres nadawcy.`
    })
  }

  if (signals.length === 0) return null
  const level: WarningLevel = signals.some((s) => s.level === 'danger') ? 'danger' : 'warn'
  // Strongest reasons first, at most three, no repeats.
  const reasons = [
    ...new Set(
      [
        ...signals.filter((s) => s.level === 'danger'),
        ...signals.filter((s) => s.level === 'warn')
      ].map((s) => s.reason)
    )
  ].slice(0, 3)
  return { level, reasons }
}
