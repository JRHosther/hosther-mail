const EMAIL = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]{2,}$/

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL.test(value)
}

/**
 * Splits what the user typed or pasted into addresses:
 * "a@x.pl, b@y.pl", "Jan Kowalski <jan@x.pl>; anna@y.pl", one per line...
 */
export function splitRecipients(input: string): string[] {
  const out: string[] = []
  // Pull out "Name <address>" forms first, then split the rest on separators.
  const rest = input.replace(/<([^<>\s]+@[^<>\s]+)>/g, (_m, addr: string) => {
    out.push(addr)
    return ' '
  })
  for (const token of rest.split(/[\s,;]+/)) {
    const t = token.trim().replace(/^mailto:/i, '')
    // Leftover display-name words without "@" are dropped.
    if (t && t.includes('@')) out.push(t)
  }
  return out.map((a) => a.trim())
}

/** Replaces one address in a recipient list, without creating a duplicate. */
export function replaceAddress(list: string[], from: string, to: string): string[] {
  const key = from.toLowerCase()
  if (!list.some((a) => a.toLowerCase() === key)) return list
  const out: string[] = []
  for (const a of list) {
    const next = a.toLowerCase() === key ? to : a
    if (!out.some((o) => o.toLowerCase() === next.toLowerCase())) out.push(next)
  }
  return out
}
