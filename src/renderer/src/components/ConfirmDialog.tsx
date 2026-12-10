import { useEffect, useRef } from 'react'
import { t } from '../i18n/pl'

export interface ConfirmRequest {
  message: string
  confirmLabel: string
  cancelLabel?: string
  /** Optional third choice between cancel and confirm (answered as 'alt') */
  altLabel?: string
  danger?: boolean
}

export type ConfirmAnswer = boolean | 'alt'

interface Props extends ConfirmRequest {
  onAnswer(yes: boolean): void
  onAlt?(): void
}

/** Simple in-app question with two or three buttons (window.confirm has English buttons). */
export function ConfirmDialog(props: Props) {
  const { message, confirmLabel, cancelLabel, altLabel, danger, onAnswer, onAlt } = props
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => cancelRef.current?.focus(), [])

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && onAnswer(false)}
    >
      <div className="modal" role="alertdialog" aria-modal="true" aria-describedby="confirm-text">
        <p id="confirm-text">{message}</p>
        <div className="modal-actions">
          <button type="button" ref={cancelRef} onClick={() => onAnswer(false)}>
            {cancelLabel ?? t.cancel}
          </button>
          {altLabel && onAlt && (
            <button type="button" onClick={onAlt}>
              {altLabel}
            </button>
          )}
          <button
            type="button"
            className={danger ? 'danger' : 'primary-inline'}
            onClick={() => onAnswer(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
