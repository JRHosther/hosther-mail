import { describe, expect, it } from 'vitest'
import { buildFolderList, type RawFolder } from '../../src/main/services/mail/folders'

function f(path: string, extra: Partial<RawFolder> = {}): RawFolder {
  return {
    path,
    name: path.split('.').pop() ?? path,
    delimiter: '.',
    flags: new Set(),
    status: { messages: 10, unseen: 2 },
    ...extra
  }
}

describe('buildFolderList (Plesk / Dovecot layout with INBOX. prefix)', () => {
  const raw = [
    f('INBOX.Trash', { specialUse: '\\Trash' }),
    f('INBOX.Klienci.Archiwalni'),
    f('INBOX'),
    f('INBOX.Sent', { specialUse: '\\Sent' }),
    f('INBOX.Klienci'),
    f('INBOX.Drafts', { specialUse: '\\Drafts' }),
    f('INBOX.Spam', { specialUse: '\\Junk' }),
    f('INBOX.Ukryty', { flags: new Set(['\\Noselect']) })
  ]
  const list = buildFolderList(raw, 'INBOX.')

  it('puts special folders first, in fixed order, with Polish names', () => {
    expect(list.slice(0, 5).map((x) => x.name)).toEqual([
      'Odebrane',
      'Robocze',
      'Wysłane',
      'Spam',
      'Kosz'
    ])
    expect(list[0]?.special).toBe('inbox')
  })

  it('lists user folders after, nested by depth below the namespace', () => {
    expect(list.slice(5).map((x) => [x.name, x.depth])).toEqual([
      ['Klienci', 0],
      ['Archiwalni', 1]
    ])
  })

  it('skips non-selectable folders and keeps counts', () => {
    expect(list.find((x) => x.name === 'Ukryty')).toBeUndefined()
    expect(list[0]).toMatchObject({ unread: 2, total: 10 })
  })

  it('shows only the first folder of each special kind as special', () => {
    const dup = buildFolderList(
      [f('INBOX.Trash', { specialUse: '\\Trash' }), f('INBOX.Kosz', { specialUse: '\\Trash' })],
      'INBOX.'
    )
    expect(dup.filter((x) => x.special === 'trash')).toHaveLength(1)
    expect(dup.map((x) => x.name)).toContain('Kosz')
  })
})
