import { useEffect, useMemo, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { CleanupInfo, LargeMessage } from '@shared/ipc'
import { formatSize } from '../format'
import { formatMailDate } from '../format-date'
import { t } from '../i18n/pl'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorMessage } from './ErrorMessage'

interface Props {
  /** changed: something was moved or emptied (refresh the lists and the quota) */
  onClose(changed: boolean): void
  onToast(text: string): void
  /** Returns true when the error ended the session (the caller handles it) */
  endsSession(code: ErrorCode): boolean
}

const keyOf = (m: LargeMessage) => `${m.folder}\n${m.uid}`

interface Question {
  message: string
  confirmLabel: string
  cancelLabel?: string
  run(): Promise<void>
}

/**
 * "Posprzątaj największe maile": the largest messages from all folders; the chosen
 * ones go to Trash (still recoverable). Emptying Trash or Spam — the only step that
 * frees space for good — is always asked separately.
 */
export function CleanupDialog({ onClose, onToast, endsSession }: Props) {
  const [info, setInfo] = useState<CleanupInfo | null>(null)
  const [error, setError] = useState<ErrorCode>()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [changed, setChanged] = useState(false)
  const [question, setQuestion] = useState<Question | null>(null)

  useEffect(() => {
    let live = true
    void window.hosther.mail.largest().then((res) => {
      if (!live) return
      if (res.ok) setInfo(res.data)
      else if (!endsSession(res.code)) setError(res.code)
    })
    return () => {
      live = false
    }
  }, [endsSession])

  const chosen = useMemo(
    () => (info?.messages ?? []).filter((m) => selected.has(keyOf(m))),
    [info, selected]
  )
  const chosenSize = chosen.reduce((sum, m) => sum + m.size, 0)

  function toggle(m: LargeMessage) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(keyOf(m))) next.delete(keyOf(m))
      else next.add(keyOf(m))
      return next
    })
  }

  function toggleAll() {
    const all = info?.messages ?? []
    setSelected((prev) => (prev.size === all.length ? new Set() : new Set(all.map(keyOf))))
  }

  async function moveChosen() {
    if (!info || chosen.length === 0) return
    setBusy(true)
    setError(undefined)
    const byFolder = new Map<string, number[]>()
    for (const m of chosen) byFolder.set(m.folder, [...(byFolder.get(m.folder) ?? []), m.uid])
    const done = new Set<string>()
    for (const [folder, uids] of byFolder) {
      const res = await window.hosther.mail.remove({ folder, uids })
      if (!res.ok) {
        if (!endsSession(res.code)) setError(res.code)
        break
      }
      done.add(folder)
    }
    setBusy(false)
    const movedList = chosen.filter((m) => done.has(m.folder))
    if (movedList.length === 0) return
    const moved = movedList.length
    const movedSize = movedList.reduce((sum, m) => sum + m.size, 0)
    const movedKeys = new Set(movedList.map(keyOf))
    setChanged(true)
    const trash = info.trash ? { ...info.trash, size: info.trash.size + movedSize } : null
    setInfo({ ...info, messages: info.messages.filter((m) => !movedKeys.has(keyOf(m))), trash })
    setSelected(new Set())
    onToast(t.cleanupMoved(moved))
    if (trash) {
      setQuestion({
        message: t.cleanupAfterMove(formatSize(trash.size)),
        confirmLabel: t.cleanupEmptyTrash,
        cancelLabel: t.cleanupNotNow,
        run: () => empty('trash')
      })
    }
  }

  async function empty(which: 'trash' | 'junk') {
    const box = info?.[which]
    if (!box) return
    setBusy(true)
    setError(undefined)
    const res = await window.hosther.mail.emptyFolder(box.path)
    setBusy(false)
    if (!res.ok) {
      if (!endsSession(res.code)) setError(res.code)
      return
    }
    setChanged(true)
    setInfo((prev) => (prev ? { ...prev, [which]: { ...box, size: 0 } } : prev))
    onToast(which === 'trash' ? t.cleanupEmptied : t.cleanupJunkEmptied)
  }

  function askEmpty(which: 'trash' | 'junk') {
    const box = info?.[which]
    if (!box) return
    setQuestion({
      message:
        which === 'trash'
          ? t.cleanupEmptyTrashQuestion(formatSize(box.size))
          : t.cleanupEmptyJunkQuestion(formatSize(box.size)),
      confirmLabel: which === 'trash' ? t.cleanupEmptyTrash : t.cleanupEmptyJunk,
      run: () => empty(which)
    })
  }

  const list = info?.messages ?? []

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && !busy && !question && onClose(changed)}
    >
      <div
        className="modal settings cleanup-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cleanup-title"
      >
        <h2 id="cleanup-title">{t.cleanupTitle}</h2>
        <p className="muted">{t.cleanupIntro}</p>

        {!info && !error && (
          <p className="muted" role="status">
            {t.cleanupLoading}
          </p>
        )}
        {info && list.length === 0 && <p className="muted">{t.cleanupNone}</p>}

        {list.length > 0 && (
          <>
            <div className="cleanup-toolbar">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={selected.size === list.length}
                  disabled={busy}
                  onChange={toggleAll}
                />
                {t.cleanupSelectAll}
              </label>
              <span className="muted" role="status">
                {t.cleanupSelected(chosen.length, formatSize(chosenSize))}
              </span>
            </div>
            <ul className="cleanup-list">
              {list.map((m) => (
                <li key={keyOf(m)}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(keyOf(m))}
                      disabled={busy}
                      onChange={() => toggle(m)}
                    />
                    <span className="cleanup-size">{formatSize(m.size)}</span>
                    <span className="cleanup-main">
                      <span className="cleanup-subject">{m.subject || t.noSubject}</span>
                      <span className="cleanup-meta">
                        {m.fromName || m.fromAddress}
                        {m.date && ` · ${formatMailDate(m.date)}`} · {m.folderName}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}

        {info && (info.trash?.size || info.junk?.size) ? (
          <div className="cleanup-bins">
            {!!info.trash?.size && (
              <p>
                <span>{t.cleanupTrash(formatSize(info.trash.size))}</span>
                <button type="button" disabled={busy} onClick={() => askEmpty('trash')}>
                  {t.cleanupEmptyTrash}
                </button>
              </p>
            )}
            {!!info.junk?.size && (
              <p>
                <span>{t.cleanupJunk(formatSize(info.junk.size))}</span>
                <button type="button" disabled={busy} onClick={() => askEmpty('junk')}>
                  {t.cleanupEmptyJunk}
                </button>
              </p>
            )}
          </div>
        ) : null}

        {error && <ErrorMessage code={error} />}
        <div className="modal-actions">
          <button type="button" disabled={busy} onClick={() => onClose(changed)}>
            {t.close}
          </button>
          <button
            type="button"
            className="primary-inline"
            disabled={busy || chosen.length === 0}
            onClick={() => void moveChosen()}
          >
            {t.cleanupMove}
          </button>
        </div>
      </div>
      {question && (
        <ConfirmDialog
          message={question.message}
          confirmLabel={question.confirmLabel}
          cancelLabel={question.cancelLabel}
          danger
          onAnswer={(yes) => {
            const q = question
            setQuestion(null)
            if (yes) void q.run()
          }}
        />
      )}
    </div>
  )
}
