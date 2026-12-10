// Ready-made times for "Wyślij później" (local time).

/** Tomorrow at 8:00. */
export function tomorrowMorning(now: Date = new Date()): Date {
  const d = new Date(now)
  d.setDate(d.getDate() + 1)
  d.setHours(8, 0, 0, 0)
  return d
}

/** The next Monday at 8:00 (a week ahead when today is Monday). */
export function nextMondayMorning(now: Date = new Date()): Date {
  const d = new Date(now)
  const days = (8 - d.getDay()) % 7 || 7
  d.setDate(d.getDate() + days)
  d.setHours(8, 0, 0, 0)
  return d
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Value for <input type="datetime-local">: "2026-12-11T08:00". */
export function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** The chosen time can be scheduled: at least a minute ahead, at most a year. */
export function schedulable(d: Date, now: Date = new Date()): boolean {
  const t = d.getTime()
  return !Number.isNaN(t) && t >= now.getTime() + 60_000 && t <= now.getTime() + 365 * 24 * 3600_000
}
