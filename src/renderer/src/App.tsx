import { useEffect, useMemo, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from './i18n/pl'
import { Mailbox } from './screens/Mailbox'
import { Login } from './screens/Login'
import { SupportHost } from './components/SupportHost'

type View =
  { name: 'starting' } | { name: 'login'; notice?: ErrorCode } | { name: 'inbox'; email: string }

export function App() {
  const [view, setView] = useState<View>({ name: 'starting' })
  // Stable identity, so Mailbox does not reload on every App render.
  const handleLoggedOut = useMemo(() => handleLoggedOutFactory(setView), [])

  useEffect(() => {
    void window.hosther.auth.getSession().then((res) => {
      if (res.ok && res.data.loggedIn) setView({ name: 'inbox', email: res.data.email })
      else setView({ name: 'login' })
    })
  }, [])

  return (
    <>
      {view.name === 'starting' ? (
        <div className="center muted">{t.starting}</div>
      ) : view.name === 'login' ? (
        <Login notice={view.notice} onLoggedIn={(email) => setView({ name: 'inbox', email })} />
      ) : (
        <Mailbox email={view.email} onLoggedOut={handleLoggedOut} />
      )}
      <SupportHost />
    </>
  )
}

function handleLoggedOutFactory(setView: (v: View) => void) {
  return (notice?: ErrorCode) => setView({ name: 'login', notice })
}
