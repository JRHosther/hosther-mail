import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { AccountSummary } from '@shared/ipc'
import { t } from '../i18n/pl'

export type MailboxSection = 'password' | 'autoreply' | null

interface Props {
  email: string
  /** Every mailbox in the program (the switcher shows when there is more than one) */
  accounts: AccountSummary[]
  onSwitch(email: string): void
  onAddMailbox(): void
  /** Opens "Moja skrzynka", optionally at one section */
  onOpenMailbox(section: MailboxSection): void
  /** "Jadę na urlop": the one-step automatic reply */
  onVacation(): void
  onMigrate(): void
  onLogout(): void
}

/**
 * The account address in the top bar opens the things people look for most, and
 * switches between mailboxes (one is shown at a time — owner's decision, M16).
 */
export function AccountMenu({
  email,
  accounts,
  onSwitch,
  onAddMailbox,
  onOpenMailbox,
  onVacation,
  onMigrate,
  onLogout
}: Props) {
  const several = accounts.length > 1
  const key = email.toLowerCase()
  const otherUnread = accounts
    .filter((a) => a.email.toLowerCase() !== key)
    .reduce((n, a) => n + (a.unread ?? 0), 0)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    root.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]')?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function pick(action: () => void) {
    setOpen(false)
    action()
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open) return
    const items = Array.from(
      root.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []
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
        title={otherUnread > 0 ? `${t.accountMenu} — ${t.otherUnread(otherUnread)}` : t.accountMenu}
        onClick={() => setOpen((o) => !o)}
      >
        {email}
        {otherUnread > 0 && (
          <span className="badge account-badge" aria-label={t.otherUnread(otherUnread)}>
            {otherUnread}
          </span>
        )}{' '}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={t.accountMenu}>
          {several && (
            <>
              <div className="menu-heading" aria-hidden="true">
                {t.mailboxes}
              </div>
              {accounts.map((a) => {
                const current = a.email.toLowerCase() === key
                return (
                  <button
                    key={a.email}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    className={current ? 'mailbox-item current' : 'mailbox-item'}
                    onClick={() => pick(() => !current && onSwitch(a.email))}
                  >
                    <span className="mailbox-check" aria-hidden="true">
                      {current ? '✓' : ''}
                    </span>
                    <span className="mailbox-address">{a.email}</span>
                    {!!a.unread && (
                      <span className="badge" aria-label={t.unreadCount(a.unread)}>
                        {a.unread}
                      </span>
                    )}
                  </button>
                )
              })}
            </>
          )}
          <button type="button" role="menuitem" onClick={() => pick(onAddMailbox)}>
            {t.addMailbox}
          </button>
          <hr />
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
          <button type="button" role="menuitem" onClick={() => pick(onMigrate)}>
            {t.migrateMail}
          </button>
          <hr />
          <button type="button" role="menuitem" onClick={() => pick(onLogout)}>
            {several ? t.logoutThis : t.logout}
          </button>
        </div>
      )}
    </div>
  )
}
