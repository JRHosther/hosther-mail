import { useState, type FormEvent } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from '../i18n/pl'
import { ErrorMessage } from './ErrorMessage'
import { meetsPasswordPolicy } from '../password-policy'

/** "Moja skrzynka" settings tab: password change (autoresponder and forwarding come later). */
export function MailboxPanel() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setDone(false)
    if (next !== repeat) return setError('PASSWORD_MISMATCH')
    if (next === current) return setError('PASSWORD_SAME')
    if (!meetsPasswordPolicy(next)) return setError('PASSWORD_TOO_WEAK')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.mailbox.changePassword(current, next)
    setBusy(false)
    if (res.ok) {
      setCurrent('')
      setNext('')
      setRepeat('')
      setDone(true)
    } else {
      setError(res.code)
      if (res.code === 'CURRENT_PASSWORD_WRONG') setCurrent('')
    }
  }

  return (
    <form className="mailbox-panel" onSubmit={submit} noValidate>
      <h3>{t.changePassword}</h3>
      <p className="muted hint">{t.passwordRules}</p>

      <label htmlFor="pw-current">{t.currentPassword}</label>
      <input
        id="pw-current"
        type="password"
        autoComplete="current-password"
        value={current}
        disabled={busy}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <label htmlFor="pw-new">{t.newPassword}</label>
      <input
        id="pw-new"
        type="password"
        autoComplete="new-password"
        value={next}
        disabled={busy}
        onChange={(e) => setNext(e.target.value)}
      />
      <label htmlFor="pw-repeat">{t.repeatPassword}</label>
      <input
        id="pw-repeat"
        type="password"
        autoComplete="new-password"
        value={repeat}
        disabled={busy}
        onChange={(e) => setRepeat(e.target.value)}
      />

      {error && <ErrorMessage code={error} />}
      {done && (
        <p className="success" role="status">
          {t.passwordChanged}
        </p>
      )}
      <button
        type="submit"
        className="primary-inline"
        disabled={busy || !current || !next || !repeat}
      >
        {busy ? t.changingPassword : t.changePassword}
      </button>
    </form>
  )
}
