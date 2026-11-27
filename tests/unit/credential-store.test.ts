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

const { loadCredentials } = await import('../../src/main/services/auth/credential-store')
const file = join(dir, 'credentials.bin')

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('loadCredentials', () => {
  beforeEach(() => {
    writeFileSync(file, 'encrypted')
    decrypt.mockReset()
  })

  it('keeps the saved login when decryption fails (it may work next time)', async () => {
    decrypt.mockRejectedValue(new Error('Error while decrypting the ciphertext'))
    expect(await loadCredentials()).toBeNull()
    expect(existsSync(file)).toBe(true)
  })

  it('returns credentials that decrypt correctly', async () => {
    decrypt.mockResolvedValue({
      result: JSON.stringify({ email: 'a@hosther.pl', password: 'x' }),
      shouldReEncrypt: false
    })
    expect(await loadCredentials()).toEqual({ email: 'a@hosther.pl', password: 'x' })
  })

  it('removes a file that decrypts to something that is not ours', async () => {
    decrypt.mockResolvedValue({ result: 'garbage', shouldReEncrypt: false })
    expect(await loadCredentials()).toBeNull()
    expect(existsSync(file)).toBe(false)
  })
})
