import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'hm-cred-'))
const decrypt = vi.fn<(buf: Buffer) => Promise<{ result: string; shouldReEncrypt: boolean }>>()

vi.mock('electron', () => ({
  app: { getPath: () => dir },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'dpapi',
    decryptStringAsync: (buf: Buffer) => decrypt(buf),
    encryptStringAsync: async (s: string) => Buffer.from(s)
  }
}))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined }
}))

const { loadAccounts, parseStoredAccounts } =
  await import('../../src/main/services/auth/credential-store')
const file = join(dir, 'credentials.bin')

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('loadAccounts', () => {
  beforeEach(() => {
    writeFileSync(file, 'encrypted')
    decrypt.mockReset()
  })

  it('keeps the saved login when decryption fails (it may work next time)', async () => {
    decrypt.mockRejectedValue(new Error('Error while decrypting the ciphertext'))
    expect(await loadAccounts()).toBeNull()
    expect(existsSync(file)).toBe(true)
  })

  it('returns credentials that decrypt correctly', async () => {
    decrypt.mockResolvedValue({
      result: JSON.stringify({ email: 'a@hosther.pl', password: 'x' }),
      shouldReEncrypt: false
    })
    expect(await loadAccounts()).toEqual({
      accounts: [{ email: 'a@hosther.pl', password: 'x' }],
      active: 'a@hosther.pl'
    })
  })

  it('removes a file that decrypts to something that is not ours', async () => {
    decrypt.mockResolvedValue({ result: 'garbage', shouldReEncrypt: false })
    expect(await loadAccounts()).toBeNull()
    expect(existsSync(file)).toBe(false)
  })
})

describe('parseStoredAccounts', () => {
  it('reads the single login saved by older versions', () => {
    expect(parseStoredAccounts(JSON.stringify({ email: 'a@hosther.pl', password: 'x' }))).toEqual({
      accounts: [{ email: 'a@hosther.pl', password: 'x' }],
      active: 'a@hosther.pl'
    })
  })

  it('keeps the order, drops broken and repeated entries, and picks a valid active one', () => {
    const text = JSON.stringify({
      accounts: [
        { email: 'a@hosther.pl', password: 'x' },
        { email: 'b@hosther.pl' },
        { email: 'A@hosther.pl', password: 'y' },
        { email: 'c@hosther.pl', password: 'z' }
      ],
      active: 'C@HOSTHER.PL'
    })
    expect(parseStoredAccounts(text)).toEqual({
      accounts: [
        { email: 'a@hosther.pl', password: 'x' },
        { email: 'c@hosther.pl', password: 'z' }
      ],
      active: 'c@hosther.pl'
    })
    const noActive = JSON.stringify({ accounts: [{ email: 'a@hosther.pl', password: 'x' }] })
    expect(parseStoredAccounts(noActive)?.active).toBe('a@hosther.pl')
  })

  it('returns null for anything else', () => {
    expect(parseStoredAccounts('garbage')).toBeNull()
    expect(parseStoredAccounts(JSON.stringify({ accounts: [] }))).toBeNull()
    expect(parseStoredAccounts('null')).toBeNull()
  })
})
