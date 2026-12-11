import { useState, type FormEvent } from 'react'
import type { ErrorCode } from '@shared/errors'
import { MAX_AUTOREPLY, type MailboxSettings } from '@shared/ipc'
import { t } from '../i18n/pl'
import { todayIso, vacationText } from '../mailbox-helpers'
import { ErrorMessage } from './ErrorMessage'

interface Props {
  onDone(settings: MailboxSettings): void
  onCancel(): void
  /** The session ended: the caller logs out */
  endsSession(code: ErrorCode): boolean
}

/** "Jadę na urlop": two dates, a ready text, one button. */
export function VacationDialog({ onDone, onCancel, endsSession }: Props) {
  const today = todayIso()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState('')
  const [text, setText] = useState('')
  /** The user changed the ready text: dates no longer rewrite it */
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()

  const preview = edited ? text : from && to && to >= from ? vacationText(from, to) : ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!from || !to || to < from) return setError('DATE_RANGE_INVALID')
    if (to < today) return setError('DATE_IN_PAST')
    if (!preview.trim()) return setError('AUTOREPLY_EMPTY')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.mailbox.setAutoreply({
      enabled: true,
      text: preview.trim(),
      lastDay: to
    })
    setBusy(false)
    if (res.ok) onDone(res.data)
    else if (!endsSession(res.code)) setError(res.code)
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && !busy && onCancel()}
    >
      <form
        className="modal settings vacation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vacation-title"
        onSubmit={submit}
        noValidate
      >
        <h2 id="vacation-title">{t.vacationDialogTitle}</h2>
        <fieldset className="vacation-dates" disabled={busy}>
          <label htmlFor="vacation-from">{t.vacationFrom}</label>
          <input
            id="vacation-from"
            type="date"
            min={today}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <label htmlFor="vacation-to">{t.vacationTo}</label>
          <input
            id="vacation-to"
            type="date"
            min={from || today}
            value={to}
            autoFocus
            onChange={(e) => setTo(e.target.value)}
          />
        </fieldset>
        {from > today && <p className="muted hint">{t.autoreplyStartsNow}</p>}

        <label htmlFor="vacation-text">{t.vacationPreview}</label>
        <textarea
          id="vacation-text"
          rows={7}
          maxLength={MAX_AUTOREPLY}
          value={preview}
          placeholder={t.vacationPickDates}
          disabled={busy || !preview}
          onChange={(e) => {
            setEdited(true)
            setText(e.target.value)
          }}
        />

        {error && <ErrorMessage code={error} />}
        <div className="modal-actions">
          <button type="button" disabled={busy} onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className="primary-inline" disabled={busy || !preview}>
            {busy ? t.saving : t.vacationTurnOn}
          </button>
        </div>
      </form>
    </div>
  )
}
