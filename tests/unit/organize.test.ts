import type { ImapFlow } from 'imapflow'
import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/main/errors/app-error'
import { childPath, cleanFolderName, renamedPath } from '../../src/main/services/mail/folder-names'
import {
  createFolder,
  deleteFolder,
  deleteMessages,
  emptyFolder,
  getQuota,
  moveMessages,
  renameFolder
} from '../../src/main/services/mail/organize'

type Raw = {
  path: string
  name: string
  delimiter: string
  flags: Set<string>
  specialUse?: string
}
const f = (path: string, specialUse?: string): Raw => ({
  path,
  name: path.split('.').pop() ?? path,
  delimiter: '.',
  flags: new Set(),
  specialUse
})

const FOLDERS: Raw[] = [
  f('INBOX'),
  f('INBOX.Trash', '\\Trash'),
  f('INBOX.Spam', '\\Junk'),
  f('INBOX.Sent', '\\Sent'),
  f('INBOX.Klienci'),
  f('INBOX.Klienci.Archiwum'),
  f('INBOX.Faktury')
]

function fakeClient(opts: { caps?: string[]; exists?: number } = {}) {
  const calls: { op: string; args: unknown[] }[] = []
  const rec =
    (op: string, ret: unknown = true) =>
    async (...args: unknown[]) => {
      calls.push({ op, args })
      return ret
    }
  const client = {
    capabilities: new Map((opts.caps ?? ['MOVE', 'UIDPLUS', 'QUOTA']).map((c) => [c, true])),
    namespace: { prefix: 'INBOX.', delimiter: '.' },
    mailbox: { exists: opts.exists ?? 0 },
    list: vi.fn<() => Promise<Raw[]>>(async () => FOLDERS),
    getMailboxLock: vi.fn<() => Promise<{ release(): void }>>(async () => ({
      release: () => undefined
    })),
    messageMove: rec('move', { destination: 'x' }),
    messageDelete: rec('delete'),
    messageFlagsAdd: rec('flagsAdd'),
    messageFlagsRemove: rec('flagsRemove'),
    mailboxCreate: rec('create', { path: 'x', created: true }),
    mailboxSubscribe: rec('subscribe'),
    mailboxRename: rec('rename', {}),
    mailboxDelete: rec('mailboxDelete', {}),
    getQuota: rec('quota', { path: 'INBOX', storage: { usage: 1024 * 1024, limit: 5 * 1024 ** 3 } })
  }
  return { client: client as unknown as ImapFlow, calls }
}

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p
    return 'ok'
  } catch (e) {
    return e instanceof AppError ? e.appCode : 'other'
  }
}

describe('deleteMessages', () => {
  it('moves to Trash from normal folders (nothing is removed for good)', async () => {
    const { client, calls } = fakeClient()
    expect(await deleteMessages(client, 'INBOX', [5])).toEqual({ permanent: false })
    expect(calls).toEqual([{ op: 'move', args: ['5', 'INBOX.Trash', { uid: true }] }])
  })

  it('removes permanently only inside Trash or Spam, by UID', async () => {
    const { client, calls } = fakeClient()
    expect(await deleteMessages(client, 'INBOX.Trash', [5, 6])).toEqual({ permanent: true })
    expect(calls).toEqual([{ op: 'delete', args: ['5,6', { uid: true }] }])
  })

  it('refuses permanent removal without UIDPLUS (EXPUNGE would remove other messages)', async () => {
    const { client, calls } = fakeClient({ caps: ['MOVE'] })
    expect(await codeOf(deleteMessages(client, 'INBOX.Spam', [5]))).toBe('MOVE_NOT_SUPPORTED')
    expect(calls).toHaveLength(0)
  })
})

describe('moveMessages', () => {
  it('refuses when the server has neither MOVE nor UIDPLUS', async () => {
    const { client, calls } = fakeClient({ caps: [] })
    expect(await codeOf(moveMessages(client, 'INBOX', [1], 'INBOX.Faktury'))).toBe(
      'MOVE_NOT_SUPPORTED'
    )
    expect(calls).toHaveLength(0)
  })

  it('refuses unknown destination folders', async () => {
    const { client } = fakeClient()
    expect(await codeOf(moveMessages(client, 'INBOX', [1], 'INBOX.Nope'))).toBe('FOLDER_NOT_FOUND')
  })
})

describe('emptyFolder', () => {
  it('empties Trash', async () => {
    const { client, calls } = fakeClient({ exists: 3 })
    await emptyFolder(client, 'INBOX.Trash')
    expect(calls).toEqual([{ op: 'delete', args: ['1:*'] }])
  })

  it('refuses any other folder', async () => {
    const { client, calls } = fakeClient({ exists: 3 })
    expect(await codeOf(emptyFolder(client, 'INBOX'))).toBe('FOLDER_NOT_EDITABLE')
    expect(await codeOf(emptyFolder(client, 'INBOX.Faktury'))).toBe('FOLDER_NOT_EDITABLE')
    expect(calls).toHaveLength(0)
  })
})

describe('folders', () => {
  it('creates at the top of the namespace and subscribes', async () => {
    const { client, calls } = fakeClient()
    expect(await createFolder(client, null, '  Umowy  ')).toBe('INBOX.Umowy')
    expect(calls.map((c) => c.op)).toEqual(['create', 'subscribe'])
  })

  it('creates subfolders only inside user folders', async () => {
    const { client } = fakeClient()
    expect(await createFolder(client, 'INBOX.Klienci', 'Nowi')).toBe('INBOX.Klienci.Nowi')
    expect(await codeOf(createFolder(client, 'INBOX.Sent', 'X'))).toBe('FOLDER_NOT_EDITABLE')
  })

  it('rejects duplicates and bad names', async () => {
    const { client } = fakeClient()
    expect(await codeOf(createFolder(client, null, 'faktury'))).toBe('FOLDER_EXISTS')
    expect(await codeOf(createFolder(client, null, 'a.b'))).toBe('INVALID_FOLDER_NAME')
    expect(await codeOf(createFolder(client, null, 'Kosz'))).toBe('INVALID_FOLDER_NAME')
  })

  it('never renames or deletes system folders', async () => {
    const { client, calls } = fakeClient()
    expect(await codeOf(renameFolder(client, 'INBOX.Sent', 'X'))).toBe('FOLDER_NOT_EDITABLE')
    expect(await codeOf(deleteFolder(client, 'INBOX.Trash'))).toBe('FOLDER_NOT_EDITABLE')
    expect(await codeOf(deleteFolder(client, 'INBOX'))).toBe('FOLDER_NOT_EDITABLE')
    expect(calls).toHaveLength(0)
  })

  it('refuses to delete a folder with subfolders', async () => {
    const { client } = fakeClient()
    expect(await codeOf(deleteFolder(client, 'INBOX.Klienci'))).toBe('FOLDER_HAS_SUBFOLDERS')
  })

  it('deleting a folder first moves its messages to Trash', async () => {
    const { client, calls } = fakeClient({ exists: 4 })
    await deleteFolder(client, 'INBOX.Faktury')
    expect(calls).toEqual([
      { op: 'move', args: ['1:*', 'INBOX.Trash'] },
      { op: 'mailboxDelete', args: ['INBOX.Faktury'] }
    ])
  })

  it('renames in place', async () => {
    const { client, calls } = fakeClient()
    expect(await renameFolder(client, 'INBOX.Klienci.Archiwum', 'Stare')).toBe(
      'INBOX.Klienci.Stare'
    )
    expect(calls[0]).toEqual({
      op: 'rename',
      args: ['INBOX.Klienci.Archiwum', 'INBOX.Klienci.Stare']
    })
  })
})

describe('folder name helpers', () => {
  it('cleans names', () => {
    expect(cleanFolderName('  Ważne   sprawy ', '.')).toBe('Ważne sprawy')
    expect(cleanFolderName('a/b', '.')).toBeNull()
    expect(cleanFolderName('x%', '.')).toBeNull()
    expect(cleanFolderName('INBOX', '.')).toBeNull()
    expect(cleanFolderName('', '.')).toBeNull()
  })

  it('builds paths', () => {
    expect(childPath(null, 'A', 'INBOX.', '.')).toBe('INBOX.A')
    expect(childPath('INBOX.A', 'B', 'INBOX.', '.')).toBe('INBOX.A.B')
    expect(renamedPath('INBOX.A.B', 'C', '.')).toBe('INBOX.A.C')
  })
})

describe('getQuota', () => {
  it('reports bytes used and limit', async () => {
    const { client } = fakeClient()
    expect(await getQuota(client)).toEqual({ used: 1024 * 1024, limit: 5 * 1024 ** 3 })
  })

  it('is null when the server has no QUOTA', async () => {
    const { client } = fakeClient({ caps: ['MOVE'] })
    expect(await getQuota(client)).toBeNull()
  })
})
