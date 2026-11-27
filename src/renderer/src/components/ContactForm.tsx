import { useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { Contact, ContactGroup } from '@shared/ipc'
import { errorMessages, t } from '../i18n/pl'
import { isValidEmail } from '../recipients'

interface Props {
  contact: Contact
  groups: ContactGroup[]
  error?: ErrorCode
  onSave(contact: Contact): void
  onDelete?(): void
  onWrite?(email: string): void
}

/** Edit form for one contact. Only the fields a small business needs. */
export function ContactForm({ contact, groups, error, onSave, onDelete, onWrite }: Props) {
  const [name, setName] = useState(contact.name)
  const [emails, setEmails] = useState(contact.emails.length ? contact.emails : [''])
  const [phone, setPhone] = useState(contact.phone)
  const [company, setCompany] = useState(contact.company)
  const [note, setNote] = useState(contact.note)
  const [groupIds, setGroupIds] = useState(contact.groupIds)
  const [touched, setTouched] = useState(false)

  const cleanEmails = emails.map((e) => e.trim()).filter(Boolean)
  const invalid = cleanEmails.filter((e) => !isValidEmail(e))
  const canSave = cleanEmails.length > 0 && invalid.length === 0

  function submit() {
    setTouched(true)
    if (!canSave) return
    onSave({ ...contact, name: name.trim(), emails: cleanEmails, phone, company, note, groupIds })
  }

  return (
    <form
      className="contact-form"
      // Our own Polish messages instead of the browser's validation bubbles.
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label htmlFor="c-name">{t.name}</label>
      <input
        id="c-name"
        type="text"
        value={name}
        maxLength={200}
        autoFocus={!contact.id}
        onChange={(e) => setName(e.target.value)}
      />

      {emails.map((email, i) => (
        <div key={i}>
          <label htmlFor={`c-email-${i}`}>{t.emailN(i + 1)}</label>
          <div className="email-row">
            <input
              id={`c-email-${i}`}
              type="email"
              value={email}
              maxLength={254}
              className={touched && email.trim() && !isValidEmail(email.trim()) ? 'invalid' : ''}
              onChange={(e) => setEmails(emails.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {onWrite && isValidEmail(email.trim()) && (
              <button type="button" onClick={() => onWrite(email.trim())}>
                {t.writeTo}
              </button>
            )}
          </div>
        </div>
      ))}
      {emails.length < 3 && (
        <button type="button" className="link-button" onClick={() => setEmails([...emails, ''])}>
          {t.addEmail}
        </button>
      )}

      <label htmlFor="c-phone">{t.phone}</label>
      <input
        id="c-phone"
        type="tel"
        value={phone}
        maxLength={50}
        onChange={(e) => setPhone(e.target.value)}
      />

      <label htmlFor="c-company">{t.company}</label>
      <input
        id="c-company"
        type="text"
        value={company}
        maxLength={200}
        onChange={(e) => setCompany(e.target.value)}
      />

      <label htmlFor="c-note">{t.note}</label>
      <textarea
        id="c-note"
        value={note}
        maxLength={2000}
        rows={3}
        onChange={(e) => setNote(e.target.value)}
      />

      {groups.length > 0 && (
        <fieldset className="group-checks">
          <legend>{t.inGroups}</legend>
          {groups.map((g) => (
            <label key={g.id} className="check">
              <input
                type="checkbox"
                checked={groupIds.includes(g.id)}
                onChange={(e) =>
                  setGroupIds(
                    e.target.checked ? [...groupIds, g.id] : groupIds.filter((x) => x !== g.id)
                  )
                }
              />
              {g.name}
            </label>
          ))}
        </fieldset>
      )}

      {touched && !canSave && (
        <p className="error" role="alert">
          {errorMessages.CONTACT_INVALID}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {errorMessages[error]}
        </p>
      )}

      <div className="form-actions">
        <button type="submit" className="primary-inline">
          {t.saveContact}
        </button>
        {onDelete && (
          <button type="button" className="danger-text plain" onClick={onDelete}>
            {t.deleteContact}
          </button>
        )}
      </div>
    </form>
  )
}
