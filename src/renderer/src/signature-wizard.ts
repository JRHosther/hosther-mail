/**
 * "Kreator stopki": a few optional fields -> signature HTML the simple editor can hold
 * (paragraphs, bold, line breaks, a link and an image; no tables, so it survives
 * editing and every mail program).
 */

export interface SignatureFields {
  name: string
  role: string
  company: string
  phone: string
  website: string
  email: string
  address: string
  /** data: URL of the logo, or '' */
  logo: string
}

export const EMPTY_SIGNATURE_FIELDS: SignatureFields = {
  name: '',
  role: '',
  company: '',
  phone: '',
  website: '',
  email: '',
  address: '',
  logo: ''
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * "roza.pl", "www.roza.pl/", "https://roza.pl" -> link and the text to show,
 * or null when it does not look like a web address.
 */
export function websiteLink(input: string): { href: string; text: string } | null {
  const raw = clean(input)
  if (!raw || /\s/.test(raw)) return null
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return null
  const text = raw.replace(/^https?:\/\//i, '').replace(/\/$/, '')
  return { href: url.href, text }
}

/** True when at least one field (or the logo) is filled. */
export function hasSignatureContent(f: SignatureFields): boolean {
  return Object.values(f).some((v) => clean(v) !== '')
}

/** The signature as HTML; '' when nothing was filled in. */
export function buildSignatureHtml(f: SignatureFields): string {
  const paragraphs: string[] = []
  const logo = /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(f.logo) ? f.logo : ''
  if (logo) paragraphs.push(`<p><img src="${escapeHtml(logo)}" alt="Logo"></p>`)

  const who: string[] = []
  if (clean(f.name)) who.push(`<strong>${escapeHtml(clean(f.name))}</strong>`)
  const roleLine = [clean(f.role), clean(f.company)].filter(Boolean).map(escapeHtml).join(', ')
  if (roleLine) who.push(roleLine)
  if (who.length) paragraphs.push(`<p>${who.join('<br>')}</p>`)

  const contact: string[] = []
  if (clean(f.phone)) contact.push(`tel. ${escapeHtml(clean(f.phone))}`)
  const site = websiteLink(f.website)
  if (site) {
    contact.push(`<a href="${escapeHtml(site.href)}">${escapeHtml(site.text)}</a>`)
  } else if (clean(f.website)) {
    contact.push(escapeHtml(clean(f.website)))
  }
  if (clean(f.email)) contact.push(escapeHtml(clean(f.email)))
  if (clean(f.address)) contact.push(escapeHtml(clean(f.address)))
  if (contact.length) paragraphs.push(`<p>${contact.join('<br>')}</p>`)

  return paragraphs.join('')
}
