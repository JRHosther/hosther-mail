import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { t } from '../i18n/pl'
import { isValidEmail, splitRecipients } from '../recipients'

interface Props {
  id: string
  label: string
  value: string[]
  disabled?: boolean
  autoFocus?: boolean
  onChange(next: string[]): void
}

/** Address field: each address becomes a "chip"; invalid ones are marked red. */
export function RecipientInput({ id, label, value, disabled, autoFocus, onChange }: Props) {
  const [draft, setDraft] = useState('')

  function commit(text: string) {
    const added = splitRecipients(text)
    if (added.length === 0) return
    const known = new Set(value.map((v) => v.toLowerCase()))
    const next = [...value]
    for (const a of added) {
      if (!known.has(a.toLowerCase())) {
        known.add(a.toLowerCase())
        next.push(a)
      }
    }
    onChange(next)
    setDraft('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') {
      if (draft.trim()) {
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

  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="chips">
        {value.map((addr) => {
          const valid = isValidEmail(addr)
          return (
            <span key={addr} className={valid ? 'chip' : 'chip invalid'} title={addr}>
              {addr}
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
        <input
          id={id}
          type="text"
          autoComplete="off"
          autoFocus={autoFocus}
          spellCheck={false}
          value={draft}
          disabled={disabled}
          placeholder={value.length === 0 ? t.recipientsHint : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => draft.trim() && commit(draft)}
        />
      </div>
    </div>
  )
}
