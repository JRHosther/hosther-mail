import type { FolderInfo, SpecialFolder } from '@shared/ipc'

/** The subset of imapflow's ListResponse that folder building needs. */
export interface RawFolder {
  path: string
  name: string
  delimiter: string
  flags: Set<string>
  specialUse?: string
  status?: { messages?: number; unseen?: number }
}

const SPECIAL_BY_FLAG: Record<string, SpecialFolder> = {
  '\\Inbox': 'inbox',
  '\\Drafts': 'drafts',
  '\\Sent': 'sent',
  '\\Junk': 'junk',
  '\\Trash': 'trash',
  '\\Archive': 'archive'
}

export const SPECIAL_NAMES: Record<SpecialFolder, string> = {
  inbox: 'Odebrane',
  drafts: 'Robocze',
  sent: 'Wysłane',
  junk: 'Spam',
  trash: 'Kosz',
  archive: 'Archiwum'
}

const SPECIAL_ORDER: SpecialFolder[] = ['inbox', 'drafts', 'sent', 'junk', 'trash', 'archive']

function specialOf(f: RawFolder): SpecialFolder | undefined {
  if (f.path.toUpperCase() === 'INBOX') return 'inbox'
  return f.specialUse ? SPECIAL_BY_FLAG[f.specialUse] : undefined
}

/**
 * Turns an IMAP LIST result into the folder list shown in the sidebar:
 * special folders first (Polish names, fixed order), then user folders sorted by path.
 * `prefix` is the personal namespace prefix (Plesk/Dovecot uses "INBOX.").
 */
export function buildFolderList(raw: RawFolder[], prefix: string): FolderInfo[] {
  const special: FolderInfo[] = []
  const user: FolderInfo[] = []
  const seenSpecial = new Set<SpecialFolder>()
  const collator = new Intl.Collator('pl', { sensitivity: 'base', numeric: true })

  const hasChildren = (f: RawFolder) =>
    Boolean(f.delimiter) && raw.some((o) => o.path.startsWith(f.path + f.delimiter))

  for (const f of raw) {
    if (f.flags.has('\\Noselect') || f.flags.has('\\NonExistent')) continue
    const base = {
      path: f.path,
      unread: f.status?.unseen ?? 0,
      total: f.status?.messages ?? 0,
      hasChildren: hasChildren(f)
    }
    const kind = specialOf(f)
    if (kind && !seenSpecial.has(kind)) {
      seenSpecial.add(kind)
      special.push({ ...base, name: SPECIAL_NAMES[kind], special: kind, depth: 0, editable: false })
      continue
    }
    const relative = prefix && f.path.startsWith(prefix) ? f.path.slice(prefix.length) : f.path
    const depth = f.delimiter ? relative.split(f.delimiter).length - 1 : 0
    user.push({ ...base, name: f.name, depth, editable: true })
  }

  special.sort((a, b) => SPECIAL_ORDER.indexOf(a.special!) - SPECIAL_ORDER.indexOf(b.special!))
  user.sort((a, b) => collator.compare(a.path, b.path))
  return [...special, ...user]
}
