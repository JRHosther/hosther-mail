import { useState, type FormEvent } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from '../i18n/pl'
import { ErrorMessage } from './ErrorMessage'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Props {
  /** Filled in when logging in again to a mailbox whose password stopped working */
  initialEmail?: string
  onAdded(email: string): void
  onCancel(): void
}

/** "Dodaj skrzynkę": e-mail and password, nothing else — like the login screen. */
export function AddMailboxDialog({ initialEmail, onAdded, onCancel }: Props) {
  const [email, setEmail] = useState(initialEmail ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()

  async function submit(e: FormEvent) {
    e.preventDefault()
    const normalized = email.trim().toLowerCase()
    if (!EMAIL_RE.test(normalized)) {
      setError('INVALID_EMAIL')
      return
    }
    setBusy(true)
    setError(undefined)
    const res = await window.hosther.auth.addAccount({ email: normalized, password })
    setBusy(false)
    if (res.ok && res.data.loggedIn) {
      onAdded(res.data.email)
    } else if (!res.ok) {
      setError(res.code)
      if (res.code === 'AUTH_FAILED') setPassword('')
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && !busy && onCancel()}
    >
      <form
        className="modal settings add-mailbox"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-mailbox-title"
        onSubmit={submit}
        noValidate
      >
        <h2 id="add-mailbox-title">{t.addMailbox}</h2>
        <p className="muted">{t.addMailboxIntro}</p>

        <label htmlFor="add-mailbox-email">{t.emailLabel}</label>
        <input
          id="add-mailbox-email"
          type="email"
          autoComplete="off"
          autoFocus={!initialEmail}
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />

        <label htmlFor="add-mailbox-password">{t.passwordLabel}</label>
        <input
          id="add-mailbox-password"
          type="password"
          autoComplete="off"
          autoFocus={!!initialEmail}
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && <ErrorMessage code={error} typedEmail={email} />}

        <div className="modal-actions">
          <button type="button" onClick={onCancel} disabled={busy}>
            {t.cancel}
          </button>
          <button type="submit" className="primary-inline" disabled={busy || !email || !password}>
            {busy ? t.addingMailbox : t.addMailboxButton}
          </button>
        </div>
      </form>
    </div>
  )
}
