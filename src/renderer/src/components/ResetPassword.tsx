import { useState, type FormEvent } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from '../i18n/pl'
import { meetsPasswordPolicy } from '../password-policy'
import { ErrorMessage } from './ErrorMessage'
import { Logo } from './Logo'
import { SupportButton } from './SupportButton'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Props {
  /** Address typed on the login screen, if any */
  initialEmail: string
  onBack(): void
  onLoggedIn(email: string): void
}

/**
 * "Nie pamiętam hasła" (M10): a code goes to the recovery address set earlier in
 * "Moja skrzynka"; the password changes only when that code is typed here.
 */
export function ResetPassword({ initialEmail, onBack, onLoggedIn }: Props) {
  const [email, setEmail] = useState(initialEmail.trim())
  const [sent, setSent] = useState<{ hint: string | null } | null>(null)
  const [code, setCode] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()
  const [resent, setResent] = useState(false)

  async function sendCode(e?: FormEvent) {
    e?.preventDefault()
    const normalized = email.trim().toLowerCase()
    if (!EMAIL_RE.test(normalized)) return setError('INVALID_EMAIL')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.auth.resetStart(normalized)
    setBusy(false)
    if (!res.ok) return setError(res.code)
    setEmail(normalized)
    setResent(sent !== null)
    setSent(res.data)
  }

  async function finish(e: FormEvent) {
    e.preventDefault()
    if (next !== repeat) return setError('PASSWORD_MISMATCH')
    if (!meetsPasswordPolicy(next)) return setError('PASSWORD_TOO_WEAK')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.auth.resetFinish({ email, code, newPassword: next })
    setBusy(false)
    if (!res.ok) {
      setError(res.code)
      if (res.code === 'RESET_CODE_WRONG') setCode('')
      return
    }
    if (res.data.loggedIn) onLoggedIn(res.data.email)
  }

  if (!sent) {
    return (
      <form className="card" onSubmit={sendCode} noValidate>
        <Logo size={44} />
        <h1>{t.resetTitle}</h1>
        <p className="muted">{t.resetIntro}</p>
        <label htmlFor="reset-email">{t.emailLabel}</label>
        <input
          id="reset-email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && <ErrorMessage code={error} typedEmail={email} />}
        <button type="submit" className="primary" disabled={busy || !email.trim()}>
          {busy ? t.resetSending : t.resetSend}
        </button>
        <button type="button" className="link-button" disabled={busy} onClick={onBack}>
          {t.resetBack}
        </button>
        <div className="card-footer">
          <SupportButton typedEmail={email} />
        </div>
      </form>
    )
  }

  return (
    <form className="card" onSubmit={finish} noValidate>
      <Logo size={44} />
      <h1>{t.resetTitle}</h1>
      <p role="status">{sent.hint ? t.resetSentTo(sent.hint) : t.resetSentMaybe}</p>

      <label htmlFor="reset-code">{t.recoveryCodeLabel}</label>
      <input
        id="reset-code"
        className="code-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={9}
        value={code}
        disabled={busy}
        onChange={(e) => setCode(e.target.value)}
      />
      <p className="muted hint">{t.passwordRules}</p>
      <label htmlFor="reset-new">{t.newPassword}</label>
      <input
        id="reset-new"
        type="password"
        autoComplete="new-password"
        value={next}
        disabled={busy}
        onChange={(e) => setNext(e.target.value)}
      />
      <label htmlFor="reset-repeat">{t.repeatPassword}</label>
      <input
        id="reset-repeat"
        type="password"
        autoComplete="new-password"
        value={repeat}
        disabled={busy}
        onChange={(e) => setRepeat(e.target.value)}
      />

      {error && <ErrorMessage code={error} typedEmail={email} />}
      <button type="submit" className="primary" disabled={busy || !code.trim() || !next || !repeat}>
        {busy ? t.resetSubmitting : t.resetSubmit}
      </button>
      <div className="inline-row">
        <button
          type="button"
          className="link-button"
          disabled={busy || resent}
          onClick={() => void sendCode()}
        >
          {t.resetResend}
        </button>
        <button type="button" className="link-button" disabled={busy} onClick={onBack}>
          {t.resetBack}
        </button>
      </div>
      <p className="muted hint">{t.resetNoMail}</p>
      <div className="card-footer">
        <SupportButton typedEmail={email} />
      </div>
    </form>
  )
}
