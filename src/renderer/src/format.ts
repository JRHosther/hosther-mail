import type { Address } from '@shared/ipc'

const fullDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'long', timeStyle: 'short' })
const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })

/** "15 listopada 2026 14:05" */
export function formatFullDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) || d.getTime() === 0 ? '' : fullDate.format(d)
}

const longDay = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long' })

/** "8 grudnia" */
export function formatLongDay(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : longDay.format(d)
}

/** "512 B", "34 KB", "1,2 MB" */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  if (bytes < 1024 ** 3) return `${number.format(bytes / (1024 * 1024))} MB`
  return `${number.format(bytes / 1024 ** 3)} GB`
}

/** "Jan Kowalski <jan@firma.pl>" or just the address */
export function formatAddress(a: Address): string {
  if (a.name && a.address) return `${a.name} <${a.address}>`
  return a.name || a.address
}
