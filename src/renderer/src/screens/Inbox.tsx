import { useCallback, useEffect, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { MessageSummary } from '@shared/ipc'
import { SupportButton } from '../components/SupportButton'
import { formatMailDate } from '../format-date'
import { errorMessages, t } from '../i18n/pl'

interface Props {
  email: string
  onLoggedOut(notice?: ErrorCode): void
}

export function Inbox({ email, onLoggedOut }: Props) {
  const [messages, setMessages] = useState<MessageSummary[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()

  const load = useCallback(async () => {
    setBusy(true)
    const res = await window.hosther.mail.listInbox()
    setBusy(false)
    if (res.ok) {
      setMessages(res.data)
      setError(undefined)
    } else if (res.code === 'SESSION_EXPIRED' || res.code === 'NOT_LOGGED_IN') {
      onLoggedOut(res.code === 'SESSION_EXPIRED' ? res.code : undefined)
    } else {
      setError(res.code)
    }
  }, [onLoggedOut])

  useEffect(() => {
    void load()
  }, [load])

  async function logout() {
    await window.hosther.auth.logout()
    onLoggedOut()
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{t.appName}</div>
        <div className="account">{email}</div>
        <SupportButton />
        <button type="button" onClick={logout}>
          {t.logout}
        </button>
      </header>

      <section className="inbox">
        <div className="inbox-header">
          <h1>{t.inbox}</h1>
          <button type="button" onClick={() => void load()} disabled={busy}>
            {busy ? t.refreshing : t.refresh}
          </button>
        </div>

        {error && (
          <p className="error" role="alert">
            {errorMessages[error]}
          </p>
        )}

        {messages === null && !error && <p className="muted">{t.loading}</p>}
        {messages?.length === 0 && <p className="muted">{t.emptyInbox}</p>}

        {messages && messages.length > 0 && (
          <ul className="message-list">
            {messages.map((m) => (
              <li key={m.uid} className={m.seen ? 'message' : 'message unread'}>
                <span className="from" title={m.fromAddress}>
                  {!m.seen && <span className="sr-only">{t.unread}: </span>}
                  {m.fromName || m.fromAddress || t.unknownSender}
                </span>
                <span className="subject">{m.subject || t.noSubject}</span>
                <time className="date" dateTime={m.date}>
                  {formatMailDate(m.date)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
