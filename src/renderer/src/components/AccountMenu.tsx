import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { t } from '../i18n/pl'

export type MailboxSection = 'password' | 'autoreply' | null

interface Props {
  email: string
  /** Opens "Moja skrzynka", optionally at one section */
  onOpenMailbox(section: MailboxSection): void
  /** "Jadę na urlop": the one-step automatic reply */
  onVacation(): void
  onLogout(): void
}

/** The account address in the top bar opens the things people look for most. */
export function AccountMenu({ email, onOpenMailbox, onVacation, onLogout }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function pick(action: () => void) {
    setOpen(false)
    action()
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open) return
    const items = Array.from(
      root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    )
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      items[(i + 1) % items.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      items[(i - 1 + items.length) % items.length]?.focus()
    }
  }

  return (
    <div className="account-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={button}
        className="account"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t.accountMenu}
        onClick={() => setOpen((o) => !o)}
      >
        {email} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={t.accountMenu}>
          <button
            type="button"
            role="menuitem"
            onClick={() => pick(() => onOpenMailbox('password'))}
          >
            {t.changePassword}
          </button>
          <button type="button" role="menuitem" onClick={() => pick(onVacation)}>
            {t.vacationMenu}
          </button>
          <button type="button" role="menuitem" onClick={() => pick(() => onOpenMailbox(null))}>
            {t.tabMailbox}
          </button>
          <hr />
          <button type="button" role="menuitem" onClick={() => pick(onLogout)}>
            {t.logout}
          </button>
        </div>
      )}
    </div>
  )
}
