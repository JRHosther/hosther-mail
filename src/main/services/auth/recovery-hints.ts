// Masked recovery addresses remembered on this computer, so "Nie pamiętam hasła" can say
// where the code went ("j***@gmail.com") while the backend answers the same for everyone.
import { readFile, writeFile } from 'node:fs/promises'

/** "jan.kowalski@gmail.com" → "j***@gmail.com" (the domain stays: it tells which inbox). */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@')
  if (at < 1) return '***'
  return `${address.slice(0, 1)}***${address.slice(at)}`
}

export class RecoveryHints {
  constructor(private readonly file: string) {}

  private async read(): Promise<Record<string, string>> {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8')) as unknown
      if (!data || typeof data !== 'object') return {}
      return Object.fromEntries(
        Object.entries(data).filter((e): e is [string, string] => typeof e[1] === 'string')
      )
    } catch {
      return {}
    }
  }

  async get(mailbox: string): Promise<string | null> {
    return (await this.read())[mailbox.toLowerCase()] ?? null
  }

  /** Remembers (masked) or forgets the recovery address of a mailbox. */
  async set(mailbox: string, address: string | null): Promise<void> {
    const data = await this.read()
    const key = mailbox.toLowerCase()
    const next = address ? maskAddress(address) : null
    if ((data[key] ?? null) === next) return
    if (next) data[key] = next
    else delete data[key]
    await writeFile(this.file, JSON.stringify(data), 'utf8')
  }
}
