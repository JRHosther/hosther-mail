import { useState } from 'react'
import { t } from '../i18n/pl'

interface Props {
  title: string
  label: string
  initial?: string
  confirmLabel: string
  error?: string
  onSubmit(value: string): void
  onCancel(): void
}

/** Small dialog with one text field (window.prompt does not exist in Electron). */
export function PromptDialog({
  title,
  label,
  initial,
  confirmLabel,
  error,
  onSubmit,
  onCancel
}: Props) {
  const [value, setValue] = useState(initial ?? '')
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <form
        className="modal settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prompt-title"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) onSubmit(value)
        }}
      >
        <h2 id="prompt-title">{title}</h2>
        <label htmlFor="prompt-input">{label}</label>
        <input
          id="prompt-input"
          type="text"
          value={value}
          maxLength={100}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setValue(e.target.value)}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className="primary-inline" disabled={!value.trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
