import { OPENABLE_PROTOCOLS } from '../mail/links'
import { FORBID_ATTR, FORBID_TAGS, getPurifier } from '../mail/sanitize'

export interface InlineImage {
  cid: string
  contentType: string
  content: Buffer
}

export interface OutgoingHtml {
  html: string
  inline: InlineImage[]
}

/** CSS class of the quoted original, so a reopened draft can be split back into text + quote. */
export const QUOTE_CLASS = 'hm-quote'

const MAX_INLINE_IMAGE_BYTES = 5 * 1024 * 1024
const DATA_IMAGE = /^data:(image\/(?:png|jpe?g|gif|webp));base64,([a-z0-9+/=\s]+)$/i

async function parseClean(input: string): Promise<HTMLElement> {
  const purify = await getPurifier()
  return purify.sanitize(input, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false
  }) as HTMLElement
}

function bodyOf(root: HTMLElement): HTMLElement {
  return (root.tagName === 'HTML' ? root.querySelector('body') : root) ?? root
}

/**
 * Cleans HTML that is about to be sent: the user's text and the quoted original.
 * Active content is removed, links keep only http/https/mailto, and embedded
 * data: images become proper inline (cid:) attachments, which mail programs
 * display far more reliably than data: URLs.
 */
export async function sanitizeOutgoingHtml(
  input: string,
  cidDomain: string,
  opts: {
    /** cid: convert data: images to inline attachments (sending); keep: leave data: URLs (stored quote); drop: remove all images */
    images: 'cid' | 'keep' | 'drop'
  } = { images: 'cid' }
): Promise<OutgoingHtml> {
  const root = await parseClean(input)
  const body = bodyOf(root)
  const inline: InlineImage[] = []

  // Keep the original's <style> blocks: move them from <head> into the body.
  if (root.tagName === 'HTML') {
    const styles = Array.from(root.querySelectorAll('head style'))
    for (const s of styles.reverse()) body.insertBefore(s, body.firstChild)
  }

  for (const a of Array.from(body.querySelectorAll('a[href], area[href]'))) {
    const href = (a.getAttribute('href') ?? '').trim()
    a.removeAttribute('target')
    if (href.startsWith('#')) continue
    try {
      if (OPENABLE_PROTOCOLS.has(new URL(href).protocol)) continue
    } catch {
      // not a valid absolute URL
    }
    a.removeAttribute('href')
  }

  for (const img of Array.from(body.querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim()
    if (opts.images === 'drop') {
      img.remove()
      continue
    }
    if (/^https?:\/\//i.test(src)) continue
    const match = DATA_IMAGE.exec(src)
    if (match && opts.images === 'keep') continue
    if (match) {
      const content = Buffer.from(match[2]!.replace(/\s+/g, ''), 'base64')
      if (content.length <= MAX_INLINE_IMAGE_BYTES) {
        const cid = `img${inline.length + 1}.${Date.now().toString(36)}@${cidDomain}`
        inline.push({ cid, contentType: match[1]!.toLowerCase(), content })
        img.setAttribute('src', `cid:${cid}`)
        continue
      }
    }
    img.remove()
  }

  return { html: body.innerHTML, inline }
}

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'BLOCKQUOTE',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'TR',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'PRE',
  'HR'
])

/** Plain-text alternative of an outgoing HTML body. */
export async function htmlToText(html: string): Promise<string> {
  const root = await parseClean(html)
  const body = bodyOf(root)
  const lines: string[] = []
  let current = ''

  // Ends the current line; lines inside <blockquote> get "> " per nesting level.
  const flush = (quoteDepth: number) => {
    const text = current.trim()
    current = ''
    lines.push(quoteDepth > 0 ? `${'> '.repeat(quoteDepth)}${text}`.trimEnd() : text)
  }

  const walk = (node: Node, quoteDepth: number): void => {
    if (node.nodeType === 3) {
      current += (node.textContent ?? '').replace(/\s+/g, ' ')
      return
    }
    if (node.nodeType !== 1) return
    const el = node as HTMLElement
    const tag = el.tagName
    if (tag === 'STYLE' || tag === 'HEAD') return
    if (tag === 'BR') {
      flush(quoteDepth)
      return
    }
    const isBlock = BLOCK_TAGS.has(tag)
    const depth = tag === 'BLOCKQUOTE' ? quoteDepth + 1 : quoteDepth
    if (isBlock && current.trim()) flush(quoteDepth)
    if (tag === 'LI') current += '- '
    for (const child of Array.from(el.childNodes)) walk(child, depth)
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? ''
      const text = (el.textContent ?? '').trim()
      if (href && !href.startsWith('#') && href !== text && `mailto:${text}` !== href) {
        current += ` (${href})`
      }
    }
    if (isBlock && current.trim()) flush(depth)
  }

  walk(body, 0)
  if (current.trim()) flush(0)
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Splits a reopened draft into the editable part and the quoted original (if any). */
export async function splitQuote(html: string): Promise<{ body: string; quote: string | null }> {
  const root = await parseClean(html)
  const body = bodyOf(root)
  const quote = body.querySelector(`.${QUOTE_CLASS}`)
  if (!quote) return { body: body.innerHTML, quote: null }
  quote.remove()
  return { body: body.innerHTML, quote: quote.outerHTML }
}
