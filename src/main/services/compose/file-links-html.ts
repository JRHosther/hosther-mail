// How large-file links (M19) look in a message, and how the program finds them again.

/** Ids of the message's links (drafts and scheduled messages need them back). */
export const FILE_LINKS_HEADER = 'X-Hosther-File-Links'

const ID = /^[A-Za-z0-9_-]{32}$/

export function parseFileLinksHeader(value: string): string[] {
  return value
    .split(',')
    .map((x) => x.trim())
    .filter((x) => ID.test(x))
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 * 1024 * 1024) {
    const mb = n / (1024 * 1024)
    return `${mb.toFixed(mb < 10 ? 1 : 0).replace('.', ',')} MB`
  }
  return `${(n / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} GB`
}

/** "22 grudnia 2026" in Polish time. */
export function polishDate(d: Date): string {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(d)
}

/** The box with links put into the message body, above the signature. */
export function fileLinksBlock(
  links: { url: string; filename: string; size: number }[],
  expires: Date
): string {
  const rows = links
    .map(
      (l) =>
        `<p style="margin:4px 0">📎 <a href="${escapeHtml(l.url)}">${escapeHtml(l.filename)}</a> <span style="color:#777777">(${formatBytes(l.size)})</span></p>`
    )
    .join('')
  return (
    `<div class="hm-file-links" style="margin:16px 0;padding:12px 16px;border:1px solid #e3d5db;border-radius:10px;background:#fbf7f9">` +
    `<p style="margin:0 0 6px;font-weight:bold">${links.length > 1 ? 'Pliki do pobrania' : 'Plik do pobrania'}</p>` +
    rows +
    `<p style="margin:8px 0 0;color:#777777;font-size:90%">Link działa do ${polishDate(expires)}. Plik przesłano przez Hosther.</p>` +
    `</div>`
  )
}

/** Ids of Hosther large-file links in a message body (HTML or text). */
export function findFileLinkIds(html: string, prefix: string): string[] {
  const out: string[] = []
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`${escaped}([A-Za-z0-9_-]{32})(?![A-Za-z0-9_-])`, 'g')
  for (const m of html.matchAll(re)) {
    const id = m[1]
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}
