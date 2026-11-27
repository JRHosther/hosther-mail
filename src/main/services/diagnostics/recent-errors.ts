// The last few error codes, kept in memory for the support report (no details,
// no message content: only which operation failed and its error code).

const MAX = 10
const recent: { at: Date; op: string; code: string }[] = []

export function noteError(op: string, code: string): void {
  recent.push({ at: new Date(), op, code })
  if (recent.length > MAX) recent.shift()
}

export function recentErrors(): { at: Date; op: string; code: string }[] {
  return [...recent]
}
