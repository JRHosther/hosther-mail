import type { StatsFeature } from '@shared/ipc'

// One place the rest of the app counts feature use through, without passing the
// statistics service around. Does nothing until the service is attached (and the
// service itself counts nothing without the user's consent).

let sink: ((feature: StatsFeature, n: number) => void) | null = null

export function attachUsageCounter(fn: (feature: StatsFeature, n: number) => void): void {
  sink = fn
}

export function countFeature(feature: StatsFeature, n = 1): void {
  sink?.(feature, n)
}
