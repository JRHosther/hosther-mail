import { useEffect, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import type { RecipientCheck, RecipientSuggestion } from '@shared/ipc'
import { t } from '../i18n/pl'
import { isValidEmail, splitRecipients } from '../recipients'

interface Props {
  id: string
  label: string
  value: string[]
  disabled?: boolean
  autoFocus?: boolean
  /** Typo / new-address status by lowercase address */
  checks?: Record<string, RecipientCheck>
  onChange(next: string[]): void
}

const SUGGEST_DELAY_MS = 120

/** The addresses a suggestion adds: one for a contact, all members for a group. */
function addressesOf(s: RecipientSuggestion): string[] {
  return s.kind === 'group' ? s.emails : [s.email]
}

/**
 * Address field: each address becomes a "chip" (invalid ones are red), and while
 * typing it suggests contacts, groups and collected addresses.
 */
export function RecipientInput(props: Props) {
  const { id, label, value, disabled, autoFocus, checks, onChange } = props
  const [draft, setDraft] = useState('')
  const [suggestions, setSuggestions] = useState<RecipientSuggestion[]>([])
  const [active, setActive] = useState(-1)
  const listId = `${id}-suggestions`

  // Ask for suggestions shortly after typing stops.
  useEffect(() => {
    const q = draft.trim()
    if (!q) return
    let live = true
    const timer = setTimeout(() => {
      void window.hosther.contacts.suggest(q).then((res) => {
        if (!live) return
        const list = res.ok ? res.data : []
        setSuggestions(list)
        // A complete address is kept as typed on Enter unless the user picks a suggestion.
        setActive(list.length > 0 && !isValidEmail(q) ? 0 : -1)
      })
    }, SUGGEST_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [draft])

  function add(addresses: string[]) {
    if (addresses.length === 0) return
    const known = new Set(value.map((v) => v.toLowerCase()))
    const next = [...value]
    for (const a of addresses) {
      if (!known.has(a.toLowerCase())) {
        known.add(a.toLowerCase())
        next.push(a)
      }
    }
    onChange(next)
    setDraft('')
    setSuggestions([])
    setActive(-1)
  }

  function commit(text: string) {
    add(splitRecipients(text))
  }

  function choose(s: RecipientSuggestion) {
    add(addressesOf(s))
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const open = suggestions.length > 0
    if (open && e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % suggestions.length)
      return
    }
    if (open && e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
      return
    }
    if (open && e.key === 'Escape') {
      e.preventDefault()
      setSuggestions([])
      setActive(-1)
      return
    }
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') {
      const picked = active >= 0 ? suggestions[active] : undefined
      if (picked && (e.key === 'Enter' || e.key === 'Tab')) {
        e.preventDefault()
        choose(picked)
      } else if (draft.trim()) {
        if (e.key !== 'Tab') e.preventDefault()
        commit(draft)
      }
    } else if (e.key === 'Backspace' && !draft && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text')
    if (/[,;\n<]/.test(text) || splitRecipients(text).length > 1) {
      e.preventDefault()
      commit(`${draft} ${text}`)
    }
  }

  const open = suggestions.length > 0 && draft.trim() !== ''

  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="chips">
        {value.map((addr) => {
          const valid = isValidEmail(addr)
          const check = valid ? checks?.[addr.toLowerCase()] : undefined
          const typo = check?.status === 'typo' ? check.suggestion : null
          const isNew = check?.status === 'new'
          const className = !valid ? 'chip invalid' : typo ? 'chip typo' : 'chip'
          const title = typo ? t.typoHint(typo) : isNew ? t.newAddressHint : addr
          return (
            <span key={addr} className={className} title={title}>
              {typo && <span aria-hidden="true">⚠ </span>}
              {addr}
              {typo && <span className="sr-only">{t.typoHint(typo)}</span>}
              {isNew && <span className="chip-tag">{t.newAddress}</span>}
              <button
                type="button"
                aria-label={t.removeRecipient(addr)}
                disabled={disabled}
                onClick={() => onChange(value.filter((v) => v !== addr))}
              >
                ×
              </button>
            </span>
          )
        })}
        <div className="recipient-entry">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            autoFocus={autoFocus}
            spellCheck={false}
            value={draft}
            disabled={disabled}
            placeholder={value.length === 0 ? t.recipientsHint : undefined}
            onChange={(e) => {
              setDraft(e.target.value)
              if (!e.target.value.trim()) {
                setSuggestions([])
                setActive(-1)
              }
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onBlur={() => {
              if (draft.trim()) commit(draft)
              setSuggestions([])
            }}
          />
          {open && (
            <ul className="suggestions" id={listId} role="listbox" aria-label={t.suggestions}>
              {suggestions.map((s, i) => (
                <li
                  key={`${s.kind}-${'id' in s ? s.id : ''}-${'email' in s ? s.email : ''}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'suggestion active' : 'suggestion'}
                  // mousedown, not click: keeps focus in the field so blur does not commit the draft
                  onMouseDown={(e) => {
                    e.preventDefault()
                    choose(s)
                  }}
                  onMouseEnter={() => setActive(i)}
                >
                  {s.kind === 'contact' && (
                    <>
                      <span className="suggestion-name">{s.name || s.email}</span>
                      {s.name && <span className="muted">{s.email}</span>}
                    </>
                  )}
                  {s.kind === 'group' && (
                    <>
                      <span className="suggestion-name">👥 {s.name}</span>
                      <span className="muted">{t.groupMembers(s.emails.length)}</span>
                    </>
                  )}
                  {s.kind === 'collected' && <span className="suggestion-name">{s.email}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
