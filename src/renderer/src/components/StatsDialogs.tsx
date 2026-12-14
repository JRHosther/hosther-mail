import { useEffect, useRef, useState } from 'react'
import type { SurveyInput } from '@shared/ipc'
import { t } from '../i18n/pl'

/** Asked once: may the app send anonymous weekly statistics? */
export function StatsConsentDialog({ onAnswer }: { onAnswer(yes: boolean | null): void }) {
  const yesRef = useRef<HTMLButtonElement>(null)
  useEffect(() => yesRef.current?.focus(), [])
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      // Escape: no decision now, asked again at the next start.
      onKeyDown={(e) => e.key === 'Escape' && onAnswer(null)}
    >
      <div
        className="modal settings stats-consent"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stats-consent-title"
        aria-describedby="stats-consent-text"
      >
        <h2 id="stats-consent-title">{t.statsConsentTitle}</h2>
        <p id="stats-consent-text">{t.statsConsentText}</p>
        <ul className="stats-list">
          <li>{t.statsConsentSent}</li>
          <li>{t.statsConsentNever}</li>
        </ul>
        <p className="muted hint">{t.statsConsentPrivacy}</p>
        <div className="modal-actions">
          <button type="button" onClick={() => onAnswer(false)}>
            {t.statsConsentNo}
          </button>
          <button
            type="button"
            ref={yesRef}
            className="primary-inline"
            onClick={() => onAnswer(true)}
          >
            {t.statsConsentYes}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The gentle invitation above the mailbox; the survey opens only on click. */
export function SurveyBanner(props: { onOpen(): void; onLater(): void; onClose(): void }) {
  return (
    <div className="notice-banner survey-banner" role="status">
      <span className="notice-text">{t.surveyInvite}</span>
      <button type="button" className="primary-inline" onClick={props.onOpen}>
        {t.surveyOpen}
      </button>
      <button type="button" onClick={props.onLater}>
        {t.surveyLater}
      </button>
      <button
        type="button"
        className="notice-close"
        aria-label={t.surveyNever}
        title={t.surveyNever}
        onClick={props.onClose}
      >
        ×
      </button>
    </div>
  )
}

const SCORES = Array.from({ length: 11 }, (_, i) => i)

export function SurveyDialog(props: {
  email: string
  onSend(input: SurveyInput): Promise<void>
  onLater(): void
  onCancel(): void
}) {
  const [score, setScore] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [contact, setContact] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (score === null || busy) return
    setBusy(true)
    await props.onSend({ score, comment, contact })
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && !busy && props.onCancel()}
    >
      <form
        className="modal settings survey-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="survey-title"
        onSubmit={(e) => void submit(e)}
      >
        <h2 id="survey-title">{t.surveyQuestion}</h2>
        <fieldset className="survey-scale">
          <legend className="sr-only">{t.surveyQuestion}</legend>
          <div className="survey-scores">
            {SCORES.map((s) => (
              <label key={s} className={score === s ? 'chosen' : undefined}>
                <input
                  type="radio"
                  name="survey-score"
                  value={s}
                  checked={score === s}
                  autoFocus={s === 0}
                  onChange={() => setScore(s)}
                />
                <span>{s}</span>
              </label>
            ))}
          </div>
          <div className="survey-ends muted" aria-hidden="true">
            <span>{t.surveyLow}</span>
            <span>{t.surveyHigh}</span>
          </div>
        </fieldset>

        <label htmlFor="survey-comment">{t.surveyComment}</label>
        <textarea
          id="survey-comment"
          rows={4}
          maxLength={1000}
          value={comment}
          disabled={busy}
          onChange={(e) => setComment(e.target.value)}
        />

        <label className="check">
          <input
            type="checkbox"
            checked={contact}
            disabled={busy}
            onChange={(e) => setContact(e.target.checked)}
          />
          {t.surveyContact(props.email)}
        </label>
        <p className="muted hint">{t.surveyPrivacy}</p>

        <div className="modal-actions">
          <button type="button" onClick={props.onLater} disabled={busy}>
            {t.surveyLater}
          </button>
          <button type="submit" className="primary-inline" disabled={busy || score === null}>
            {busy ? t.surveySending : t.surveySend}
          </button>
        </div>
      </form>
    </div>
  )
}
