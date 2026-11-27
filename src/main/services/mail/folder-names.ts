import { SPECIAL_NAMES } from './folders'

const RESERVED_NAMES = new Set(
  ['inbox', ...Object.values(SPECIAL_NAMES)].map((n) => n.toLocaleLowerCase('pl'))
)

// Control characters, IMAP list wildcards (% *), quotes and slashes are not allowed.
const FORBIDDEN = /[\p{Cc}%*"\\/]/u

/**
 * Checks a folder name typed by the user. Returns the cleaned name, or null when it
 * cannot be used: empty, too long, containing the hierarchy delimiter or forbidden
 * characters, or clashing with a system folder name.
 */
export function cleanFolderName(raw: string, delimiter: string): string | null {
  const name = raw.replace(/\s+/g, ' ').trim()
  if (!name || name.length > 100) return null
  if (FORBIDDEN.test(name)) return null
  if (delimiter && name.includes(delimiter)) return null
  if (RESERVED_NAMES.has(name.toLocaleLowerCase('pl'))) return null
  return name
}

/** Full IMAP path of a new folder: inside a parent, or at the top of the personal namespace. */
export function childPath(
  parent: string | null,
  name: string,
  prefix: string,
  delimiter: string
): string {
  return parent ? `${parent}${delimiter}${name}` : `${prefix}${name}`
}

/** Full IMAP path of a folder after renaming it in place (same parent). */
export function renamedPath(path: string, name: string, delimiter: string): string {
  const cut = delimiter ? path.lastIndexOf(delimiter) : -1
  return cut >= 0 ? `${path.slice(0, cut + 1)}${name}` : name
}
