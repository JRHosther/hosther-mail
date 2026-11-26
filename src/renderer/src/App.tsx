import { useEffect, useMemo, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from './i18n/pl'
import { Inbox } from './screens/Inbox'
import { Login } from './screens/Login'

type View =
  | { name: 'starting' }
  | { name: 'login'; notice?: ErrorCode }
  | { name: 'inbox'; email: string }

export function App() {
  const [view, setView] = useState<View>({ name: 'starting' })
  // Stable identity, so Inbox does not reload on every App render.
  const handleLoggedOut = useMemo(() => handleLoggedOutFactory(setView), [])

  useEffect(() => {
    void window.hosther.auth.getSession().then((res) => {
      if (res.ok && res.data.loggedIn) setView({ name: 'inbox', email: res.data.email })
      else setView({ name: 'login' })
    })
  }, [])

  if (view.name === 'starting') {
    return <div className="center muted">{t.starting}</div>
  }
  if (view.name === 'login') {
    return (
      <Login
        notice={view.notice}
        onLoggedIn={(email) => setView({ name: 'inbox', email })}
      />
    )
  }
  return <Inbox email={view.email} onLoggedOut={handleLoggedOut} />
}

function handleLoggedOutFactory(setView: (v: View) => void) {
  return (notice?: ErrorCode) => setView({ name: 'login', notice })
}
