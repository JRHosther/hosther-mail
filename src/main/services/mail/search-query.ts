import type { SearchObject } from 'imapflow'

export const MIN_QUERY_LENGTH = 2
export const MAX_QUERY_LENGTH = 200

/**
 * Cleans what the user typed: no control characters, single spaces, bounded length.
 * Returns null when there is nothing meaningful to search for.
 */
export function normalizeQuery(raw: string): string | null {
  const q = raw
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
  return q.length >= MIN_QUERY_LENGTH ? q : null
}

/** Server-side search in sender, recipients, subject and body (case-insensitive on the server). */
export function buildSearchCriteria(query: string): SearchObject {
  return { or: [{ from: query }, { to: query }, { subject: query }, { body: query }] }
}
