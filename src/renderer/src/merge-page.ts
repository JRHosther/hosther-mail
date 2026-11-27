import type { MessagePage } from '@shared/ipc'

/** Puts a freshly loaded first page on top of older messages the user already loaded. */
export function mergeFirstPage(prev: MessagePage | null, page: MessagePage): MessagePage {
  if (
    !prev ||
    prev.folder !== page.folder ||
    (prev.query ?? '') !== (page.query ?? '') ||
    page.messages.length === 0
  ) {
    return page
  }
  const oldestNew = Math.min(...page.messages.map((m) => m.uid))
  const older = prev.messages.filter((m) => m.uid < oldestNew)
  if (older.length === 0) return page
  return { ...page, messages: [...page.messages, ...older], hasMore: prev.hasMore }
}
