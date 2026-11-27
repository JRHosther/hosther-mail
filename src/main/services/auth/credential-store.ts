import { app, safeStorage } from 'electron'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { logger } from '../diagnostics/logger'

export interface StoredCredentials {
  email: string
  password: string
}

function filePath(): string {
  return join(app.getPath('userData'), 'credentials.bin')
}

/** True only when the OS provides real encryption (DPAPI, Keychain, a Linux keyring). */
async function encryptionAvailable(): Promise<boolean> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
  // On Linux without a keyring Electron falls back to a hard-coded key: treat as unavailable.
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') {
    return false
  }
  return true
}

/** Saves credentials encrypted by the OS. Never writes plaintext. */
export async function saveCredentials(creds: StoredCredentials): Promise<boolean> {
  if (!(await encryptionAvailable())) {
    logger.warn('OS encryption unavailable: credentials kept in memory only')
    return false
  }
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(creds))
  await writeFile(filePath(), encrypted, { mode: 0o600 })
  return true
}

export async function loadCredentials(): Promise<StoredCredentials | null> {
  if (!(await encryptionAvailable())) return null
  let buf: Buffer
  try {
    buf = await readFile(filePath())
  } catch {
    return null
  }
  let result: string
  let shouldReEncrypt = false
  try {
    ;({ result, shouldReEncrypt } = await safeStorage.decryptStringAsync(buf))
  } catch (err) {
    // Decryption can fail for reasons that pass (OS key store not ready, a different
    // OS session). Keep the file: the next successful login simply overwrites it.
    logger.warn('stored credentials could not be decrypted now; keeping them', err)
    return null
  }
  try {
    const parsed = JSON.parse(result) as Partial<StoredCredentials>
    if (typeof parsed.email === 'string' && typeof parsed.password === 'string') {
      const creds = { email: parsed.email, password: parsed.password }
      if (shouldReEncrypt) await saveCredentials(creds)
      return creds
    }
  } catch {
    // fall through: decrypted but not our format
  }
  logger.warn('stored credentials malformed, discarding')
  await clearCredentials()
  return null
}

export async function clearCredentials(): Promise<void> {
  await rm(filePath(), { force: true })
}
