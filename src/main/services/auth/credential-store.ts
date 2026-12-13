import { app, safeStorage } from 'electron'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { logger } from '../diagnostics/logger'

export interface StoredCredentials {
  email: string
  password: string
}

/** Every mailbox added to the program, and the one shown last. */
export interface StoredAccounts {
  accounts: StoredCredentials[]
  active: string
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

/** Saves the logins encrypted by the OS. Never writes plaintext. */
export async function saveAccounts(stored: StoredAccounts): Promise<boolean> {
  if (!(await encryptionAvailable())) {
    logger.warn('OS encryption unavailable: credentials kept in memory only')
    return false
  }
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(stored))
  await writeFile(filePath(), encrypted, { mode: 0o600 })
  return true
}

function isCredentials(v: unknown): v is StoredCredentials {
  const c = v as Partial<StoredCredentials> | null
  return !!c && typeof c.email === 'string' && typeof c.password === 'string'
}

/**
 * Reads both the current format and the single login saved before M16
 * ({ email, password }), so an update keeps people logged in.
 */
export function parseStoredAccounts(text: string): StoredAccounts | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (isCredentials(parsed)) {
    const one = { email: parsed.email, password: parsed.password }
    return { accounts: [one], active: one.email }
  }
  const raw = parsed as { accounts?: unknown; active?: unknown } | null
  if (!raw || !Array.isArray(raw.accounts)) return null
  const accounts: StoredCredentials[] = []
  for (const a of raw.accounts) {
    if (!isCredentials(a)) continue
    if (accounts.some((x) => x.email.toLowerCase() === a.email.toLowerCase())) continue
    accounts.push({ email: a.email, password: a.password })
  }
  if (accounts.length === 0) return null
  const wanted = typeof raw.active === 'string' ? raw.active.toLowerCase() : ''
  const active = accounts.find((a) => a.email.toLowerCase() === wanted) ?? accounts[0]!
  return { accounts, active: active.email }
}

export async function loadAccounts(): Promise<StoredAccounts | null> {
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
  const stored = parseStoredAccounts(result)
  if (!stored) {
    logger.warn('stored credentials malformed, discarding')
    await clearAccounts()
    return null
  }
  if (shouldReEncrypt) await saveAccounts(stored)
  return stored
}

export async function clearAccounts(): Promise<void> {
  await rm(filePath(), { force: true })
}
