export const OPENABLE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

export interface LinkAssessment {
  /** True when the link may be opened at all (http, https, mailto) */
  openable: boolean
  /** True when the visible text names a different site than the real target */
  mismatch: boolean
  /** True when the target host uses punycode (look-alike letters) */
  punycode: boolean
  /** Host the link really goes to ('' for mailto) */
  realHost: string
  /** Host named in the visible text, if the text looks like an address */
  shownHost: string | null
}

// Something that looks like a web address or a bare domain inside link text.
const HOST_IN_TEXT = /(?:https?:\/\/)?((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})(?=[/:?#\s]|$)/iu

function normalizeHost(host: string): string {
  return host
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '')
}

function toAsciiHost(host: string): string {
  try {
    return new URL(`http://${host}`).hostname
  } catch {
    return host
  }
}

/** Compares a link's visible text with its real target, to warn about deceptive links. */
export function assessLink(href: string, text: string): LinkAssessment {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return { openable: false, mismatch: false, punycode: false, realHost: '', shownHost: null }
  }
  const openable = OPENABLE_PROTOCOLS.has(url.protocol)
  if (url.protocol === 'mailto:') {
    return { openable, mismatch: false, punycode: false, realHost: '', shownHost: null }
  }

  const realHost = normalizeHost(url.hostname)
  const match = HOST_IN_TEXT.exec(text.trim())
  const shownHost = match?.[1] ? normalizeHost(toAsciiHost(match[1])) : null
  const mismatch =
    shownHost !== null && realHost !== shownHost && !realHost.endsWith(`.${shownHost}`)
  const punycode = realHost.split('.').some((label) => label.startsWith('xn--'))
  return { openable, mismatch, punycode, realHost, shownHost }
}
