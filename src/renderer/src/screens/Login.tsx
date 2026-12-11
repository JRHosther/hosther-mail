import { useState, type FormEvent } from 'react'
import { Logo } from '../components/Logo'
import type { ErrorCode } from '@shared/errors'
import { SupportButton } from '../components/SupportButton'
import { t } from '../i18n/pl'
import { ErrorMessage } from '../components/ErrorMessage'
import { HostherNoticeBars, useHostherStatus } from '../components/HostherNotices'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Props {
  notice?: ErrorCode
  onLoggedIn(email: string): void
}

export function Login({ notice, onLoggedIn }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode | undefined>(notice)
  const [hostherStatus, setHostherStatus] = useHostherStatus()

  async function submit(e: FormEvent) {
    e.preventDefault()
    const normalized = email.trim().toLowerCase()
    if (!EMAIL_RE.test(normalized)) {
      setError('INVALID_EMAIL')
      return
    }
    setBusy(true)
    setError(undefined)
    const res = await window.hosther.auth.login({ email: normalized, password })
    setBusy(false)
    if (res.ok && res.data.loggedIn) {
      onLoggedIn(res.data.email)
    } else if (!res.ok) {
      setError(res.code)
      if (res.code === 'AUTH_FAILED') setPassword('')
    }
  }

  return (
    <main className="login">
      {(hostherStatus.serverDown || hostherStatus.notices.length > 0) && (
        <div className="login-notices">
          {hostherStatus.serverDown && (
            <div className="connection-banner" role="alert">
              {t.serverDown}
            </div>
          )}
          <HostherNoticeBars status={hostherStatus} onChange={setHostherStatus} />
        </div>
      )}
      <form className="card" onSubmit={submit} noValidate>
        <Logo size={44} />
        <h1>{t.loginTitle}</h1>
        <p className="muted">{t.loginSubtitle}</p>

        <label htmlFor="email">{t.emailLabel}</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />

        <label htmlFor="password">{t.passwordLabel}</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && <ErrorMessage code={error} typedEmail={email} />}

        <button type="submit" className="primary" disabled={busy || !email || !password}>
          {busy ? t.loggingIn : t.loginButton}
        </button>

        <div className="card-footer">
          <SupportButton typedEmail={email} />
        </div>
      </form>
    </main>
  )
}
