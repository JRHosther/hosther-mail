import { useEffect, useMemo, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import { t } from './i18n/pl'
import { Mailbox } from './screens/Mailbox'
import { Login } from './screens/Login'
import { SupportHost } from './components/SupportHost'

type View =
  | { name: 'starting' }
  | { name: 'login'; notice?: ErrorCode }
  | { name: 'inbox'; email: string; expired?: string; welcome?: string }

export function App() {
  const [view, setView] = useState<View>({ name: 'starting' })
  // Stable identities, so Mailbox does not reload on every App render.
  const handlers = useMemo(() => sessionHandlers(setView), [])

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
        <Login
          notice={view.notice}
          onLoggedIn={(email, welcome) => setView({ name: 'inbox', email, welcome })}
        />
      ) : (
        // A different mailbox is a fresh screen: nothing of the previous one stays.
        <Mailbox
          key={view.email}
          email={view.email}
          expired={view.expired}
          welcome={view.welcome}
          onLoggedOut={handlers.loggedOut}
          onSwitched={handlers.switched}
        />
      )}
      <SupportHost />
    </>
  )
}

function sessionHandlers(setView: (v: View) => void) {
  return {
    loggedOut: (notice?: ErrorCode) => setView({ name: 'login', notice }),
    switched: (email: string, expired?: string) => setView({ name: 'inbox', email, expired })
  }
}
