import type { ErrorCode } from '@shared/errors'
import { MAX_FORWARDS, type Autoreply } from '@shared/ipc'
import { isValidEmail } from './recipients'

/** Today on this computer as YYYY-MM-DD (the value format of <input type="date">). */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 2026-12-31 -> 31.12.2026 */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

/** Is the automatic reply answering mail now? (Plesk stops after the last day.) */
export function autoreplyActive(a: Autoreply, now: Date = new Date()): boolean {
  return a.enabled && (!a.lastDay || a.lastDay >= todayIso(now))
}

/** Ready-made out-of-office text; the user can still edit it. */
export function vacationText(from: string, to: string): string {
  return [
    'Dzień dobry,',
    '',
    `z powodu urlopu nie będzie mnie w pracy od ${formatDay(from)} do ${formatDay(to)}.`,
    'Odpowiem na wiadomość po powrocie.',
    '',
    'Pozdrawiam'
  ].join('\n')
}

/** Why an address cannot be added to the forwarding list, or null when it can. */
export function forwardProblem(
  address: string,
  list: string[],
  ownEmail: string
): ErrorCode | 'DUPLICATE' | 'TOO_MANY' | null {
  const a = address.trim().toLowerCase()
  if (!isValidEmail(a)) return 'INVALID_RECIPIENT'
  if (a === ownEmail.toLowerCase()) return 'FORWARD_TO_SELF'
  if (list.includes(a)) return 'DUPLICATE'
  if (list.length >= MAX_FORWARDS) return 'TOO_MANY'
  return null
}

/** True when some forwarding address is outside the mailbox's own domain. */
export function forwardsOutsideDomain(list: string[], ownEmail: string): boolean {
  const own = ownEmail.slice(ownEmail.lastIndexOf('@') + 1).toLowerCase()
  return list.some((a) => a.slice(a.lastIndexOf('@') + 1).toLowerCase() !== own)
}

export function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}
