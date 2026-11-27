import { useSyncExternalStore } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { ComposeInit } from '@shared/ipc'

// "Napisz do supportu Hosther" can be clicked from many places (header, login screen,
// error messages). This small store runs the flow once and SupportHost shows its dialogs.

export type SupportState =
  | { phase: 'idle' }
  | { phase: 'preparing' }
  | { phase: 'offline'; reason: 'notLoggedIn' | 'mailboxUnavailable'; report: string }
  | { phase: 'failed'; code: ErrorCode }

type Composer = (init: ComposeInit, report: string) => Promise<void>

let state: SupportState = { phase: 'idle' }
/** The report shown in the "what we send" window, or null */
let preview: string | null = null
let composer: Composer | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

function set(next: SupportState): void {
  state = next
  emit()
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The mailbox screen opens support messages in its composer. */
export function registerSupportComposer(fn: Composer): () => void {
  composer = fn
  return () => {
    if (composer === fn) composer = null
  }
}

export async function contactSupport(typedEmail?: string): Promise<void> {
  if (state.phase === 'preparing') return
  set({ phase: 'preparing' })
  const res = await window.hosther.support.contact(typedEmail || undefined)
  if (!res.ok) {
    set({ phase: 'failed', code: res.code })
    return
  }
  const data = res.data
  if (data.mode === 'compose' && composer) {
    await composer(data.init, data.report)
    set({ phase: 'idle' })
  } else if (data.mode === 'compose') {
    // No mailbox screen to write in (should not happen): offer the other ways.
    set({ phase: 'offline', reason: 'mailboxUnavailable', report: data.report })
  } else {
    set({ phase: 'offline', reason: data.reason, report: data.report })
  }
}

export function closeSupport(): void {
  set({ phase: 'idle' })
}

export function showReport(report: string | null): void {
  preview = report
  emit()
}

export function useSupportState(): SupportState {
  return useSyncExternalStore(subscribe, () => state)
}

export function useReportPreview(): string | null {
  return useSyncExternalStore(subscribe, () => preview)
}
