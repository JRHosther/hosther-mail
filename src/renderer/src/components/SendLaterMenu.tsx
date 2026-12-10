import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/pl'
import { nextMondayMorning, schedulable, toLocalInput, tomorrowMorning } from '../schedule-times'

interface Props {
  disabled: boolean
  onPick(at: Date): void
}

/** "Wyślij później ▾": two ready-made times or a chosen day and hour. */
export function SendLaterMenu({ disabled, onPick }: Props) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState<string | null>(null)
  const [earliest, setEarliest] = useState('')
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function pick(at: Date) {
    setOpen(false)
    setCustom(null)
    onPick(at)
  }

  const chosen = custom ? new Date(custom) : null
  const valid = chosen !== null && schedulable(chosen)

  return (
    <div
      className="send-later"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          setCustom(null)
        }}
      >
        {t.sendLater} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu send-later-menu" role="menu" aria-label={t.sendLater}>
          <button type="button" role="menuitem" onClick={() => pick(tomorrowMorning())}>
            {t.sendLaterTomorrow}
          </button>
          <button type="button" role="menuitem" onClick={() => pick(nextMondayMorning())}>
            {t.sendLaterMonday}
          </button>
          {custom === null ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setEarliest(toLocalInput(new Date()))
                setCustom(toLocalInput(tomorrowMorning()))
              }}
            >
              {t.sendLaterPick}
            </button>
          ) : (
            <div className="send-later-custom">
              <label htmlFor="send-later-at">{t.sendLaterPick}</label>
              <input
                id="send-later-at"
                type="datetime-local"
                value={custom}
                min={earliest}
                onChange={(e) => setCustom(e.target.value)}
              />
              <button
                type="button"
                className="primary-inline"
                disabled={!valid}
                onClick={() => chosen && pick(chosen)}
              >
                {t.schedule}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
