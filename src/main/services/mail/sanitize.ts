import { OPENABLE_PROTOCOLS } from './links'

export interface SanitizeOptions {
  allowRemoteImages: boolean
  /** Builds the internal URL a link is rewritten to, from its index in `links` */
  linkUrl(index: number): string
}

export interface SanitizedHtml {
  html: string
  blockedImages: number
  links: { href: string; text: string }[]
}

// Tags that have no place in a displayed e-mail: active content, forms,
// anything that loads or embeds other documents, and things that change URL resolution.
export const FORBID_TAGS = [
  'script',
  'noscript',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'base',
  'meta',
  'link',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'audio',
  'video',
  'source',
  'track',
  'svg',
  'math',
  'template',
  'portal'
]
export const FORBID_ATTR = ['action', 'formaction', 'ping', 'srcset', 'xmlns', 'http-equiv']

const BASE_STYLE = `
html { color-scheme: light; }
body { margin: 16px; font-family: 'Segoe UI', system-ui, sans-serif; font-size: 14px;
  line-height: 1.45; color: #1d2330; overflow-wrap: anywhere; }
img { max-width: 100%; height: auto; }
img[data-hm-blocked] { display: inline-block; min-width: 16px; min-height: 16px;
  background: #eef0f3; }
pre { white-space: pre-wrap; }
a { color: #1f5fd6; }
`

const REMOTE_URL = /^(?:https?:)?\/\//i
const REMOTE_CSS_URL = /url\(\s*['"]?\s*(?:https?:)?\/\//i

type CreatePurify = typeof import('dompurify').default
export type Purifier = ReturnType<CreatePurify>
let purifier: Promise<Purifier> | null = null

// jsdom takes seconds to load, so it is imported on first use (not at app start) and reused.
export function getPurifier(): Promise<Purifier> {
  purifier ??= (async () => {
    const [{ JSDOM }, { default: createDOMPurify }] = await Promise.all([
      import('jsdom'),
      import('dompurify')
    ])
    const { window } = new JSDOM('<!DOCTYPE html>')
    return createDOMPurify(window as unknown as Parameters<CreatePurify>[0])
  })()
  return purifier
}

/** Starts loading the sanitizer in the background, so the first message opens fast. */
export function warmUpSanitizer(): void {
  void getPurifier()
}

/**
 * Sanitizes untrusted e-mail HTML for display in a sandboxed frame.
 * Scripts, event handlers, forms and embedded documents are removed;
 * remote images are blocked unless allowed; links are rewritten to internal
 * URLs so the app can confirm them before opening a browser.
 */
export async function sanitizeEmailHtml(
  input: string,
  opts: SanitizeOptions
): Promise<SanitizedHtml> {
  const purify = await getPurifier()
  const root = purify.sanitize(input, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false
  }) as HTMLElement

  const doc = root.ownerDocument
  const html = root.tagName === 'HTML' ? root : wrapInHtml(doc, root)
  let blockedImages = 0
  const links: SanitizedHtml['links'] = []

  for (const img of Array.from(html.querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim()
    if (/^data:image\//i.test(src)) continue
    if (REMOTE_URL.test(src)) {
      if (opts.allowRemoteImages) continue
      blockedImages++
      img.removeAttribute('src')
      img.setAttribute('data-hm-blocked', '')
      continue
    }
    // cid: references mailparser could not resolve, relative paths, anything else.
    img.removeAttribute('src')
  }

  for (const el of Array.from(html.querySelectorAll('[background]'))) {
    const bg = el.getAttribute('background') ?? ''
    if (REMOTE_URL.test(bg) && !opts.allowRemoteImages) {
      blockedImages++
      el.removeAttribute('background')
    } else if (!REMOTE_URL.test(bg) && !/^data:image\//i.test(bg)) {
      el.removeAttribute('background')
    }
  }

  // Remote images in CSS are blocked by the frame's CSP; count them for the banner.
  if (!opts.allowRemoteImages) {
    for (const el of Array.from(html.querySelectorAll('[style]'))) {
      if (REMOTE_CSS_URL.test(el.getAttribute('style') ?? '')) blockedImages++
    }
    for (const style of Array.from(html.querySelectorAll('style'))) {
      if (REMOTE_CSS_URL.test(style.textContent ?? '')) blockedImages++
    }
  }

  for (const a of Array.from(html.querySelectorAll('a[href], area[href]'))) {
    const href = (a.getAttribute('href') ?? '').trim()
    a.removeAttribute('target')
    if (href.startsWith('#')) continue
    let url: URL | null = null
    try {
      url = new URL(href)
    } catch {
      url = null
    }
    if (url && OPENABLE_PROTOCOLS.has(url.protocol)) {
      links.push({ href: url.href, text: (a.textContent ?? '').trim().slice(0, 500) })
      a.setAttribute('href', opts.linkUrl(links.length - 1))
      a.setAttribute('title', url.href.slice(0, 300))
    } else {
      a.removeAttribute('href')
    }
  }

  let head = html.querySelector('head')
  if (!head) {
    head = doc.createElement('head')
    html.insertBefore(head, html.firstChild)
  }
  const base = doc.createElement('style')
  base.textContent = BASE_STYLE
  head.insertBefore(base, head.firstChild)
  const charset = doc.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  head.insertBefore(charset, head.firstChild)

  return { html: `<!DOCTYPE html>\n${html.outerHTML}`, blockedImages, links }
}

function wrapInHtml(doc: Document, body: HTMLElement): HTMLElement {
  const html = doc.createElement('html')
  html.appendChild(doc.createElement('head'))
  const b = doc.createElement('body')
  while (body.firstChild) b.appendChild(body.firstChild)
  html.appendChild(b)
  return html
}
