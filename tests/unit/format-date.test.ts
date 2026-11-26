import { describe, expect, it } from 'vitest'
import { formatMailDate } from '../../src/renderer/src/format-date'

describe('formatMailDate', () => {
  const now = new Date(2026, 10, 26, 15, 0)

  it('shows time for today', () => {
    expect(formatMailDate(new Date(2026, 10, 26, 9, 5).toISOString(), now)).toBe('09:05')
  })

  it('shows day and short month for this year', () => {
    expect(formatMailDate(new Date(2026, 2, 3).toISOString(), now)).toMatch(/^3 mar/)
  })

  it('shows full date for older messages', () => {
    expect(formatMailDate(new Date(2024, 0, 15).toISOString(), now)).toBe('15.01.2024')
  })

  it('returns empty string for missing dates', () => {
    expect(formatMailDate(new Date(0).toISOString(), now)).toBe('')
    expect(formatMailDate('nonsense', now)).toBe('')
  })
})
