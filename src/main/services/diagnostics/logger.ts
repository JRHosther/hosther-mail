import log from 'electron-log/main'

// Secrets registered here are scrubbed from every log line, as a second line of
// defence: code must never log passwords in the first place.
const secrets = new Set<string>()

export function registerSecret(value: string): void {
  if (value.length >= 4) secrets.add(value)
}

export function forgetSecrets(): void {
  secrets.clear()
}

export function scrub(text: string): string {
  let out = text
  for (const s of secrets) out = out.split(s).join('***')
  return out
}

function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return scrub(value)
  if (value instanceof Error) {
    const e = value as Error & { code?: unknown }
    return scrub(`${e.name}: ${e.message}${e.code ? ` [code=${String(e.code)}]` : ''}`)
  }
  if (value && typeof value === 'object') {
    try {
      return scrub(
        JSON.stringify(value, (key, v) => (/pass(word)?|auth/i.test(key) ? '***' : v))
      )
    } catch {
      return '[unserializable]'
    }
  }
  return value
}

log.initialize()
log.transports.file.level = 'info'
log.transports.file.maxSize = 2 * 1024 * 1024
log.hooks.push((message) => {
  message.data = message.data.map(scrubValue)
  return message
})

export const logger = log
