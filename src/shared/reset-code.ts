/** Six digits, forgiving spaces and dashes typed or pasted with them; null otherwise. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.replace(/[\s-]/g, '')
  return /^\d{6}$/.test(code) ? code : null
}
