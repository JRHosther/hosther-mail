const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i
const MAX_LENGTH = 150
export const FALLBACK_NAME = 'zalacznik'

/**
 * Makes an attachment filename safe to save on Windows/macOS/Linux:
 * no path parts, no control or reserved characters, no reserved device names.
 */
export function safeFilename(raw: string | undefined | null): string {
  let name = (raw ?? '').normalize('NFC')
  // Keep only the last path segment, whichever separator the sender used.
  name = name.split(/[\\/]/).pop() ?? ''
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
  name = name.replace(/[. ]+$/, '').replace(/^[. ]+/, '')
  if (!name) return FALLBACK_NAME
  if (RESERVED.test(name)) name = `_${name}`

  if (name.length > MAX_LENGTH) {
    const dot = name.lastIndexOf('.')
    const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : ''
    name = name.slice(0, MAX_LENGTH - ext.length) + ext
  }
  return name
}
