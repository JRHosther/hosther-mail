import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ErrorCode } from '@shared/errors'
import {
  MAX_AUTOREPLY,
  MAX_FORWARDS,
  type Autoreply,
  type MailboxSettings,
  type Quota
} from '@shared/ipc'
import { t } from '../i18n/pl'
import {
  formatDay,
  forwardProblem,
  forwardsOutsideDomain,
  sameList,
  todayIso,
  vacationText
} from '../mailbox-helpers'
import { meetsPasswordPolicy } from '../password-policy'
import { ErrorMessage } from './ErrorMessage'
import type { MailboxSection } from './AccountMenu'
import { QuotaBar, type SpaceAction } from './FolderList'

interface Props {
  /** Reports unsaved autoreply/forwarding changes, so closing can ask first. */
  onDirtyChange(dirty: boolean): void
  /** Section to scroll to and focus when the panel opens */
  focusSection?: MailboxSection
  onSpace?(action: SpaceAction): void
}

/** "Moja skrzynka": quota, automatic reply, forwarding and password (through the Hosther API). */
export function MailboxPanel({ focusSection = null, onDirtyChange, onSpace }: Props) {
  const [email, setEmail] = useState('')
  const [quota, setQuota] = useState<Quota | null>(null)
  const [settings, setSettings] = useState<MailboxSettings | null>(null)
  const [loadError, setLoadError] = useState<ErrorCode>()
  const [autoDirty, setAutoDirty] = useState(false)
  const [fwdDirty, setFwdDirty] = useState(false)

  async function load() {
    setLoadError(undefined)
    const res = await window.hosther.mailbox.getSettings()
    if (res.ok) setSettings(res.data)
    else setLoadError(res.code)
  }

  useEffect(() => {
    let live = true
    void window.hosther.auth.getSession().then((res) => {
      if (live && res.ok && res.data.loggedIn) setEmail(res.data.email)
    })
    void window.hosther.mail.quota().then((res) => {
      if (live && res.ok) setQuota(res.data)
    })
    void window.hosther.mailbox.getSettings().then((res) => {
      if (!live) return
      if (res.ok) setSettings(res.data)
      else setLoadError(res.code)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => onDirtyChange(autoDirty || fwdDirty), [autoDirty, fwdDirty, onDirtyChange])

  return (
    <div className="mailbox-panel">
      <section>
        <h3>{t.quotaTitle}</h3>
        {quota ? (
          <QuotaBar quota={quota} onSpace={onSpace} alwaysActions />
        ) : (
          <p className="muted">{t.quotaUnknown}</p>
        )}
      </section>

      {!settings && !loadError && (
        <p className="muted" role="status">
          {t.mailboxLoading}
        </p>
      )}
      {loadError && (
        <section>
          <ErrorMessage code={loadError} />
          <button type="button" onClick={() => void load()}>
            {t.tryAgain}
          </button>
        </section>
      )}
      {settings && (
        <>
          <AutoreplySection
            focus={focusSection === 'autoreply'}
            saved={settings.autoreply}
            onSaved={setSettings}
            onDirty={setAutoDirty}
          />
          <ForwardingSection
            saved={settings.forwarding}
            ownEmail={email}
            onSaved={setSettings}
            onDirty={setFwdDirty}
          />
        </>
      )}

      <PasswordSection focus={focusSection === 'password'} />
    </div>
  )
}

/** Scrolls a section into view and focuses its first field, once, when asked to. */
function useFocusOnOpen(focus: boolean) {
  const ref = useRef<HTMLFormElement>(null)
  const done = useRef(false)
  useEffect(() => {
    if (!focus || done.current || !ref.current) return
    done.current = true
    ref.current.scrollIntoView({ block: 'start' })
    ref.current.querySelector<HTMLElement>('input, textarea, button')?.focus()
  }, [focus])
  return ref
}

// ---- automatic reply ------------------------------------------------------------------

function AutoreplySection({
  focus,
  saved,
  onSaved,
  onDirty
}: {
  focus: boolean
  saved: Autoreply
  onSaved(s: MailboxSettings): void
  onDirty(dirty: boolean): void
}) {
  const [enabled, setEnabled] = useState(saved.enabled)
  const [text, setText] = useState(saved.text)
  const [lastDay, setLastDay] = useState(saved.lastDay ?? '')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()
  const [done, setDone] = useState<string | null>(null)
  const today = todayIso()
  const form = useFocusOnOpen(focus)

  const dirty =
    enabled !== saved.enabled ||
    text.trim() !== saved.text.trim() ||
    lastDay !== (saved.lastDay ?? '')
  useEffect(() => onDirty(dirty), [dirty, onDirty])

  function insertVacation() {
    setDone(null)
    if (!from || !to || to < from) return setError('DATE_RANGE_INVALID')
    setError(undefined)
    setText(vacationText(from, to))
    setLastDay(to)
    setEnabled(true)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setDone(null)
    if (enabled && !text.trim()) return setError('AUTOREPLY_EMPTY')
    if (lastDay && lastDay < today) return setError('DATE_IN_PAST')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.mailbox.setAutoreply({
      enabled,
      text: text.trim(),
      lastDay: lastDay || null
    })
    setBusy(false)
    if (!res.ok) return setError(res.code)
    onSaved(res.data)
    const a = res.data.autoreply
    setDone(
      !a.enabled
        ? t.autoreplyOff
        : a.lastDay
          ? t.autoreplyOnUntil(formatDay(a.lastDay))
          : t.autoreplyOn
    )
  }

  return (
    <form className="mailbox-section" ref={form} onSubmit={save} noValidate>
      <h3>{t.autoreplyTitle}</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {t.autoreplyEnable}
      </label>

      <fieldset className="vacation" disabled={busy}>
        <legend>{t.vacationTitle}</legend>
        <label htmlFor="vac-from">{t.vacationFrom}</label>
        <input
          id="vac-from"
          type="date"
          min={today}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <label htmlFor="vac-to">{t.vacationTo}</label>
        <input
          id="vac-to"
          type="date"
          min={from || today}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <button type="button" disabled={!from || !to} onClick={insertVacation}>
          {t.vacationInsert}
        </button>
      </fieldset>
      {from > today && <p className="muted hint">{t.autoreplyStartsNow}</p>}

      <label htmlFor="autoreply-text">{t.autoreplyText}</label>
      <textarea
        id="autoreply-text"
        rows={6}
        maxLength={MAX_AUTOREPLY}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
      />

      <label htmlFor="autoreply-last">{t.autoreplyLastDay}</label>
      <div className="inline-row">
        <input
          id="autoreply-last"
          type="date"
          min={today}
          value={lastDay}
          disabled={busy}
          onChange={(e) => setLastDay(e.target.value)}
        />
        {lastDay && (
          <button type="button" className="link-button" onClick={() => setLastDay('')}>
            {t.autoreplyNoEnd}
          </button>
        )}
      </div>

      {error && <ErrorMessage code={error} />}
      {done && (
        <p className="success" role="status">
          {done}
        </p>
      )}
      <button type="submit" className="primary-inline" disabled={busy || !dirty}>
        {busy ? t.saving : t.autoreplySave}
      </button>
    </form>
  )
}

// ---- forwarding -----------------------------------------------------------------------

function ForwardingSection({
  saved,
  ownEmail,
  onSaved,
  onDirty
}: {
  saved: string[]
  ownEmail: string
  onSaved(s: MailboxSettings): void
  onDirty(dirty: boolean): void
}) {
  const [list, setList] = useState(saved)
  const [draft, setDraft] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()
  const [note, setNote] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const dirty = !sameList(list, saved)
  useEffect(() => onDirty(dirty), [dirty, onDirty])

  function add() {
    setDone(null)
    const problem = forwardProblem(draft, list, ownEmail)
    if (problem === 'DUPLICATE') return setNote(t.forwardDuplicate)
    if (problem === 'TOO_MANY') return setNote(t.forwardTooMany(MAX_FORWARDS))
    setNote(null)
    if (problem) return setError(problem)
    setError(undefined)
    setList([...list, draft.trim().toLowerCase()])
    setDraft('')
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setDone(null)
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.mailbox.setForwarding(list, password)
    setBusy(false)
    if (!res.ok) {
      setError(res.code)
      if (res.code === 'CURRENT_PASSWORD_WRONG') setPassword('')
      return
    }
    setPassword('')
    setList(res.data.forwarding)
    onSaved(res.data)
    setDone(res.data.forwarding.length ? t.forwardSaved : t.forwardOff)
  }

  return (
    <form className="mailbox-section" onSubmit={save} noValidate>
      <h3>{t.forwardTitle}</h3>
      <p className="muted hint">{t.forwardHint}</p>
      {list.length === 0 ? (
        <p className="muted">{t.forwardNone}</p>
      ) : (
        <ul className="forward-list">
          {list.map((a) => (
            <li key={a}>
              <span>{a}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={t.forwardRemove(a)}
                onClick={() => {
                  setDone(null)
                  setList(list.filter((x) => x !== a))
                }}
              >
                {t.removeTrusted}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor="forward-add">{t.forwardAddLabel}</label>
      <div className="inline-row">
        <input
          id="forward-add"
          type="email"
          value={draft}
          disabled={busy}
          placeholder="np. jan@firma.pl"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (draft.trim()) add()
            }
          }}
        />
        <button type="button" disabled={busy || !draft.trim()} onClick={add}>
          {t.forwardAdd}
        </button>
      </div>
      {note && <p className="muted hint">{note}</p>}
      {forwardsOutsideDomain(list, ownEmail) && <p className="muted hint">{t.forwardExternal}</p>}

      {dirty && (
        <>
          <label htmlFor="forward-password">{t.forwardPassword}</label>
          <input
            id="forward-password"
            type="password"
            autoComplete="current-password"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
        </>
      )}
      {error && <ErrorMessage code={error} />}
      {done && (
        <p className="success" role="status">
          {done}
        </p>
      )}
      <button type="submit" className="primary-inline" disabled={busy || !dirty || !password}>
        {busy ? t.saving : t.forwardSave}
      </button>
    </form>
  )
}

// ---- password -------------------------------------------------------------------------

function PasswordSection({ focus }: { focus: boolean }) {
  const form = useFocusOnOpen(focus)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode>()
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setDone(false)
    if (next !== repeat) return setError('PASSWORD_MISMATCH')
    if (next === current) return setError('PASSWORD_SAME')
    if (!meetsPasswordPolicy(next)) return setError('PASSWORD_TOO_WEAK')
    setError(undefined)
    setBusy(true)
    const res = await window.hosther.mailbox.changePassword(current, next)
    setBusy(false)
    if (res.ok) {
      setCurrent('')
      setNext('')
      setRepeat('')
      setDone(true)
    } else {
      setError(res.code)
      if (res.code === 'CURRENT_PASSWORD_WRONG') setCurrent('')
    }
  }

  return (
    <form className="mailbox-section" ref={form} onSubmit={submit} noValidate>
      <h3>{t.changePassword}</h3>
      <p className="muted hint">{t.passwordRules}</p>

      <label htmlFor="pw-current">{t.currentPassword}</label>
      <input
        id="pw-current"
        type="password"
        autoComplete="current-password"
        value={current}
        disabled={busy}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <label htmlFor="pw-new">{t.newPassword}</label>
      <input
        id="pw-new"
        type="password"
        autoComplete="new-password"
        value={next}
        disabled={busy}
        onChange={(e) => setNext(e.target.value)}
      />
      <label htmlFor="pw-repeat">{t.repeatPassword}</label>
      <input
        id="pw-repeat"
        type="password"
        autoComplete="new-password"
        value={repeat}
        disabled={busy}
        onChange={(e) => setRepeat(e.target.value)}
      />

      {error && <ErrorMessage code={error} />}
      {done && (
        <p className="success" role="status">
          {t.passwordChanged}
        </p>
      )}
      <button
        type="submit"
        className="primary-inline"
        disabled={busy || !current || !next || !repeat}
      >
        {busy ? t.changingPassword : t.changePassword}
      </button>
    </form>
  )
}
