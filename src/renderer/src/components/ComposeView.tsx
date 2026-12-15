import { ErrorMessage } from './ErrorMessage'
import { showReport } from '../support'
import type { Editor } from '@tiptap/react'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type DragEvent
} from 'react'
import { mentionsAttachment } from '@shared/attachment-hint'
import type { ErrorCode } from '@shared/errors'
import type {
  ComposeAttachment,
  ComposeFields,
  ComposeInit,
  RecipientCheck,
  ReplyTemplate
} from '@shared/ipc'
import { REMIND_CHOICES } from '@shared/ipc'
import { formatSize } from '../format'
import { t } from '../i18n/pl'
import { isValidEmail, replaceAddress } from '../recipients'
import { ConfirmDialog, type ConfirmAnswer, type ConfirmRequest } from './ConfirmDialog'
import { RecipientInput } from './RecipientInput'
import { SendLaterMenu } from './SendLaterMenu'
import { RichEditor } from './RichEditor'

const CHECK_DELAY_MS = 300

function byAddress(list: RecipientCheck[]): Record<string, RecipientCheck> {
  return Object.fromEntries(list.map((c) => [c.email.toLowerCase(), c]))
}

export type ComposeOutcome =
  | { kind: 'sent'; savedToSent: boolean }
  | { kind: 'scheduled'; sendAt: string }
  | { kind: 'saved' }
  | { kind: 'discarded' }

export interface ComposeHandle {
  /** Saves the message to Drafts (if anything was written) and closes the composer. */
  saveAndClose(): Promise<void>
}

interface Props {
  init: ComposeInit
  /** True when the message already exists as a draft (opened from Drafts or recovered). */
  existing: boolean
  onClosed(outcome: ComposeOutcome): void
  /** Returns true when the error ended the session (the composer should stop). */
  endsSession(code: ErrorCode): boolean
  /** Set for a message to Hosther support: the attached diagnostics, viewable by the user */
  supportReport?: string
}

const AUTOSAVE_DELAY_MS = 1500
const DEFAULT_REMIND_DAYS = 3
const UNDO_SECONDS = 5
const savedTime = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' })

type Phase = 'editing' | 'countdown' | 'sending'

export const ComposeView = forwardRef<ComposeHandle, Props>(function ComposeView(
  { init, existing, onClosed, endsSession, supportReport },
  ref
) {
  const { composeId } = init
  const [from, setFrom] = useState(init.from)
  const [signatureUrl, setSignatureUrl] = useState(init.signatureUrl)
  const [to, setTo] = useState(init.fields.to)
  const [cc, setCc] = useState(init.fields.cc)
  const [bcc, setBcc] = useState(init.fields.bcc)
  const [showCcBcc, setShowCcBcc] = useState(init.fields.cc.length + init.fields.bcc.length > 0)
  const [subject, setSubject] = useState(init.fields.subject)
  const [attachments, setAttachments] = useState<ComposeAttachment[]>(init.attachments)
  const [quoteOpen, setQuoteOpen] = useState(init.mode === 'forward')
  const [includeSignature, setIncludeSignature] = useState(init.fields.includeSignature)
  const [remindDays, setRemindDays] = useState(init.fields.remindDays)
  /** The day count shown next to the box, kept while the box is unticked */
  const [remindChoice, setRemindChoice] = useState(init.fields.remindDays || DEFAULT_REMIND_DAYS)
  const [templates, setTemplates] = useState<ReplyTemplate[]>([])

  useEffect(() => {
    let live = true
    void window.hosther.settings.get().then((res) => {
      if (live && res.ok) setTemplates(res.data.templates)
    })
    return () => {
      live = false
    }
  }, [])
  const [status, setStatus] = useState<string>('')
  const [error, setError] = useState<ErrorCode>()
  const [phase, setPhase] = useState<Phase>('editing')
  const [countdown, setCountdown] = useState(UNDO_SECONDS)
  const [confirm, setConfirm] = useState<
    (ConfirmRequest & { resolve(v: ConfirmAnswer): void }) | null
  >(null)
  /** Typo / new-address status of each recipient, by lowercase address */
  const [checks, setChecks] = useState<Record<string, RecipientCheck>>({})

  useEffect(() => {
    const all = [...to, ...cc, ...bcc].filter(isValidEmail)
    if (all.length === 0) return
    let live = true
    const timer = setTimeout(() => {
      void window.hosther.contacts.checkRecipients(all).then((res) => {
        if (live && res.ok) setChecks(byAddress(res.data))
      })
    }, CHECK_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [to, cc, bcc])
  const [dragOver, setDragOver] = useState(false)

  const editorRef = useRef<Editor | null>(null)
  /** The editor if it is still alive (React's dev mode destroys and recreates it). */
  const liveEditor = () => {
    const e = editorRef.current
    return e && !e.isDestroyed ? e : null
  }
  /**
   * Puts the cursor at the top of the text. TipTap's focus command waits for the next
   * animation frame, so keys typed right after Tab would still land in the previous
   * field: move the DOM focus at once, then let TipTap place the cursor.
   */
  const focusEditorStart = () => {
    const ed = liveEditor()
    if (!ed) return
    ed.commands.setTextSelection(1)
    ed.view.focus()
    ed.commands.focus('start')
  }
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  /** Content when the composer became ready; "changed" means different from this. */
  const initialSnapshot = useRef<string | null>(null)
  /** Once something was saved, keep saving even if the text is changed back. */
  const everSaved = useRef(false)
  const closed = useRef(false)
  /** A send or schedule on its way to the main process: the composer closes itself after it. */
  const inFlight = useRef<Promise<unknown> | null>(null)
  const track = <T,>(p: Promise<T>): Promise<T> => {
    inFlight.current = p.finally(() => {
      inFlight.current = null
    })
    return p
  }
  const mounted = useRef(false)
  // Latest values for timers and imperative calls.
  const latest = useRef({ to, cc, bcc, subject, attachments, includeSignature, remindDays })
  latest.current = { to, cc, bcc, subject, attachments, includeSignature, remindDays }

  const busy = phase !== 'editing'

  const collectFields = useCallback((): ComposeFields => {
    const { to: t1, cc: c1, bcc: b1, subject: s1 } = latest.current
    // Drafts may be saved with half-typed addresses: keep only valid ones there.
    return {
      to: t1.filter(isValidEmail),
      cc: c1.filter(isValidEmail),
      bcc: b1.filter(isValidEmail),
      subject: s1,
      html: liveEditor()?.getHTML() ?? init.fields.html,
      includeSignature: latest.current.includeSignature,
      remindDays: latest.current.remindDays
    }
  }, [init.fields.html])

  const snapshot = useCallback(() => {
    const l = latest.current
    return JSON.stringify({
      to: l.to,
      cc: l.cc,
      bcc: l.bcc,
      subject: l.subject,
      html: liveEditor()?.getHTML() ?? null,
      attachments: l.attachments.map((a) => a.id),
      includeSignature: l.includeSignature,
      remindDays: l.remindDays
    })
  }, [])

  /** True when the user changed anything since the composer opened (or anything was saved). */
  const hasChanges = useCallback(
    () =>
      everSaved.current ||
      (initialSnapshot.current !== null && snapshot() !== initialSnapshot.current),
    [snapshot]
  )

  const save = useCallback(
    async (force: boolean) => {
      if (closed.current) return
      everSaved.current = true
      const res = await window.hosther.compose.saveDraft({
        composeId,
        fields: collectFields(),
        force
      })
      if (res.ok) {
        setStatus(
          res.data.onServer
            ? t.savedAt(savedTime.format(new Date(res.data.savedAt)))
            : t.savedLocally
        )
      } else {
        endsSession(res.code)
      }
    },
    [composeId, collectFields, endsSession]
  )

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      // Untouched messages are not saved: no empty drafts on the server.
      if (hasChanges()) void save(false)
    }, AUTOSAVE_DELAY_MS)
  }, [save, hasChanges])

  // Header fields changed → autosave (not on the first render).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    scheduleSave()
  }, [to, cc, bcc, subject, includeSignature, remindDays, scheduleSave])

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      if (countdownTimer.current) clearInterval(countdownTimer.current)
    },
    []
  )

  const saveAndClose = useCallback(async () => {
    if (closed.current) return
    if (inFlight.current) {
      // Being sent right now: never save it as a draft as well.
      await inFlight.current.catch(() => undefined)
      return
    }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (countdownTimer.current) clearInterval(countdownTimer.current)
    const changed = hasChanges()
    if (!changed && !existing) {
      // Nothing was written: leave no empty draft behind.
      closed.current = true
      await window.hosther.compose.discard(composeId)
      onClosed({ kind: 'discarded' })
      return
    }
    if (changed) await save(true)
    closed.current = true
    onClosed({ kind: 'saved' })
  }, [composeId, existing, onClosed, save, hasChanges])

  useImperativeHandle(ref, () => ({ saveAndClose }), [saveAndClose])

  function ask(req: ConfirmRequest): Promise<boolean> {
    return new Promise((resolve) => setConfirm({ ...req, resolve: (v) => resolve(v === true) }))
  }

  function askThree(req: ConfirmRequest): Promise<ConfirmAnswer> {
    return new Promise((resolve) => setConfirm({ ...req, resolve }))
  }

  /**
   * Asks about each probable typo in the recipients. "Popraw" replaces the address
   * and goes back to the message, so the user sees the change before sending.
   */
  async function typosConfirmed(all: string[]): Promise<boolean> {
    const res = await window.hosther.contacts.checkRecipients(all)
    if (!res.ok) return true
    setChecks(byAddress(res.data))
    for (const c of res.data) {
      if (c.status !== 'typo') continue
      const answer = await askThree({
        message: t.confirmTypo(c.email, c.suggestion),
        confirmLabel: t.fixAddress,
        altLabel: t.sendAnyway,
        cancelLabel: t.back
      })
      if (answer === 'alt') continue
      if (answer === true) {
        const fix = (list: string[]) => replaceAddress(list, c.email, c.suggestion)
        setTo(fix)
        setCc(fix)
        setBcc(fix)
        setStatus(t.addressFixed)
      }
      return false
    }
    return true
  }

  async function discard() {
    if (hasChanges() || existing) {
      const yes = await ask({ message: t.confirmDiscard, confirmLabel: t.discard, danger: true })
      if (!yes) return
    }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    closed.current = true
    await window.hosther.compose.discard(composeId)
    onClosed({ kind: 'discarded' })
  }

  async function addFiles() {
    setError(undefined)
    const res = await window.hosther.compose.addFiles(composeId)
    applyAttachments(res)
  }

  async function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragOver(false)
    if (busy) return
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    setError(undefined)
    applyAttachments(await window.hosther.compose.addDroppedFiles(composeId, files))
  }

  /** Text at the cursor; the subject only into an empty field; the template's files attached. */
  async function insertTemplate(tpl: ReplyTemplate) {
    const ed = liveEditor()
    if (!ed) return
    setError(undefined)
    ed.chain().focus().insertContent(tpl.html).run()
    if (tpl.subject && !subject.trim()) setSubject(tpl.subject)
    void window.hosther.stats.track('template')
    if (tpl.files.length > 0) {
      applyAttachments(await window.hosther.compose.addTemplateFiles(composeId, tpl.id))
    }
  }

  async function removeAttachment(id: number) {
    applyAttachments(await window.hosther.compose.removeAttachment(composeId, id))
  }

  function applyAttachments(
    res: Awaited<ReturnType<typeof window.hosther.compose.removeAttachment>>
  ) {
    if (res.ok) {
      setAttachments(res.data)
      scheduleSave()
      void askAboutLinks(res.data)
    } else if (!endsSession(res.code)) {
      setError(res.code)
    }
  }

  /** Files too large to attach: one question each, "Wyślij jako link" or leave it out (M19). */
  const askedLinks = useRef(new Set<number>())
  async function askAboutLinks(list: ComposeAttachment[]) {
    for (const a of list) {
      if (a.link?.status !== 'ask' || askedLinks.current.has(a.id)) continue
      askedLinks.current.add(a.id)
      const yes = await ask({
        message: t.linkAsk(a.filename, formatSize(a.size)),
        confirmLabel: t.linkAskYes,
        cancelLabel: t.linkAskNo
      })
      const res =
        yes === true
          ? await window.hosther.compose.confirmLink(composeId, a.id)
          : await window.hosther.compose.removeAttachment(composeId, a.id)
      if (res.ok) {
        setAttachments(res.data)
        scheduleSave()
      } else if (!endsSession(res.code)) setError(res.code)
    }
  }

  async function retryLink(id: number) {
    setError(undefined)
    const res = await window.hosther.compose.confirmLink(composeId, id)
    if (res.ok) setAttachments(res.data)
    else if (!endsSession(res.code)) setError(res.code)
  }

  // Upload progress and results arrive from the main process.
  useEffect(
    () =>
      window.hosther.compose.onAttachments((change) => {
        if (change.composeId !== composeId) return
        setAttachments(change.attachments)
        const failed = change.attachments.find((a) => a.link?.status === 'failed')
        if (failed?.link?.code) setError(failed.link.code)
      }),
    [composeId]
  )
  const uploading = attachments.some((a) => a.link?.status === 'uploading')

  /** The checks before anything leaves: recipients, typos, subject, attachment. */
  async function readyToSend(): Promise<boolean> {
    setError(undefined)
    const all = [...to, ...cc, ...bcc]
    if (all.length === 0) {
      setError('NO_RECIPIENTS')
      return false
    }
    if (all.some((a) => !isValidEmail(a))) {
      setError('INVALID_RECIPIENT')
      return false
    }
    if (!(await typosConfirmed(all))) return false
    const failedLink = attachments.find((a) => a.link?.status === 'failed')
    if (failedLink) {
      setError(failedLink.link?.code ?? 'LINK_UPLOAD_FAILED')
      return false
    }
    if (!subject.trim()) {
      const yes = await ask({ message: t.confirmNoSubject, confirmLabel: t.send })
      if (!yes) return false
    }
    const text = liveEditor()?.getText() ?? ''
    if (attachments.length === 0 && mentionsAttachment(`${subject}\n${text}`)) {
      const yes = await ask({
        message: t.confirmForgotAttachment,
        confirmLabel: t.sendAnyway,
        cancelLabel: t.addAttachment
      })
      if (!yes) return false
    }

    return true
  }

  async function startSend() {
    if (!(await readyToSend())) return

    // "Cofnij" window: nothing leaves the computer until the countdown ends.
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setPhase('countdown')
    setCountdown(UNDO_SECONDS)
    let left = UNDO_SECONDS
    countdownTimer.current = setInterval(() => {
      left -= 1
      setCountdown(left)
      if (left <= 0) {
        if (countdownTimer.current) clearInterval(countdownTimer.current)
        countdownTimer.current = null
        void doSend()
      }
    }, 1000)
  }

  async function scheduleSend(at: Date) {
    if (!(await readyToSend())) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setPhase('sending')
    const fields = { ...collectFields(), to, cc, bcc }
    const res = await track(
      window.hosther.compose.schedule({ composeId, fields, sendAt: at.toISOString() })
    )
    if (res.ok) {
      closed.current = true
      onClosed({ kind: 'scheduled', sendAt: res.data.sendAt })
      return
    }
    setPhase('editing')
    if (!endsSession(res.code)) setError(res.code)
  }

  function undoSend() {
    if (countdownTimer.current) clearInterval(countdownTimer.current)
    countdownTimer.current = null
    setPhase('editing')
    scheduleSave()
  }

  async function doSend() {
    setPhase('sending')
    const fields = { ...collectFields(), to, cc, bcc }
    const res = await track(window.hosther.compose.send({ composeId, fields }))
    if (res.ok) {
      closed.current = true
      onClosed({ kind: 'sent', savedToSent: res.data.savedToSent })
      return
    }
    setPhase('editing')
    if (!endsSession(res.code)) setError(res.code)
  }

  /** "Od:" — another mailbox of the program; its signature comes along. */
  async function changeFrom(email: string) {
    const before = from
    setFrom(email)
    setError(undefined)
    const res = await window.hosther.compose.setFrom(composeId, email)
    if (res.ok) {
      setFrom(res.data.from)
      setSignatureUrl(res.data.signatureUrl)
    } else {
      setFrom(before)
      if (!endsSession(res.code)) setError(res.code)
    }
  }

  const title =
    subject.trim() ||
    (init.mode === 'forward' ? t.forward : init.mode === 'new' ? t.newMessage : t.reply)

  return (
    <section
      className="composer"
      aria-label={t.newMessage}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={(e) => void onDrop(e)}
    >
      <div className="composer-body">
        <h2 className="composer-title">{title}</h2>

        <div className="composer-fields">
          {init.fromChoices.length > 1 && (
            <div className="field-row">
              <label htmlFor="compose-from">{t.from}</label>
              <select
                id="compose-from"
                className="compose-from"
                value={from}
                disabled={busy}
                onChange={(e) => void changeFrom(e.target.value)}
              >
                {init.fromChoices.map((address) => (
                  <option key={address} value={address}>
                    {address}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field-with-toggle">
            <RecipientInput
              id="compose-to"
              checks={checks}
              label={t.to}
              value={to}
              disabled={busy}
              autoFocus={to.length === 0}
              onChange={setTo}
            />
            {!showCcBcc && (
              <button type="button" className="link-button" onClick={() => setShowCcBcc(true)}>
                {t.showCcBcc}
              </button>
            )}
          </div>
          {showCcBcc && (
            <>
              <RecipientInput
                id="compose-cc"
                checks={checks}
                label={t.cc}
                value={cc}
                disabled={busy}
                onChange={setCc}
              />
              <RecipientInput
                id="compose-bcc"
                checks={checks}
                label={t.bcc}
                value={bcc}
                disabled={busy}
                onChange={setBcc}
              />
            </>
          )}
          <div className="field-row">
            <label htmlFor="compose-subject">{t.subject}</label>
            <input
              id="compose-subject"
              type="text"
              value={subject}
              disabled={busy}
              maxLength={998}
              autoFocus={to.length > 0 && !subject}
              onChange={(e) => setSubject(e.target.value)}
              onKeyDown={(e) => {
                // Tab / Enter from the subject: start typing at the top, above the signature.
                if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter') {
                  e.preventDefault()
                  focusEditorStart()
                }
              }}
            />
          </div>
        </div>

        {supportReport && (
          <p className="support-note">
            {t.supportComposeNote}{' '}
            <button type="button" className="link-button" onClick={() => showReport(supportReport)}>
              {t.supportShowReport}
            </button>
          </p>
        )}

        {attachments.length > 0 && (
          <div className="attachments" aria-label={t.attachments}>
            {attachments.map((a) => (
              <div key={a.id} className={a.link ? 'attachment attachment-link' : 'attachment'}>
                <span className="attachment-name" title={a.filename}>
                  {a.filename}
                </span>
                <span className="muted">{formatSize(a.size)}</span>
                {a.link?.status === 'uploading' && (
                  <>
                    <progress
                      className="link-progress"
                      value={a.link.progress}
                      max={1}
                      aria-label={t.linkProgress(a.filename)}
                    />
                    <span className="muted">
                      {t.linkUploading(Math.floor(a.link.progress * 100))}
                    </span>
                  </>
                )}
                {a.link?.status === 'ready' && <span className="link-badge">{t.linkReady}</span>}
                {a.link?.status === 'ask' && <span className="muted">{t.linkWaiting}</span>}
                {a.link?.status === 'failed' && (
                  <>
                    <span className="link-badge link-failed">{t.linkFailed}</span>
                    <button type="button" disabled={busy} onClick={() => void retryLink(a.id)}>
                      {t.linkRetry}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label={t.removeAttachment(a.filename)}
                  disabled={busy}
                  onClick={() => void removeAttachment(a.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <RichEditor
          className="composer-editor"
          initialHtml={init.fields.html}
          placeholder={t.bodyPlaceholder}
          disabled={busy}
          fontFamily={init.fontFamily}
          fontSize={init.fontSize}
          onReady={(e) => {
            editorRef.current = e
            if (initialSnapshot.current === null) initialSnapshot.current = snapshot()
            // Cursor at the start, above the signature and the quote (once the view is mounted).
            if (init.mode !== 'new' || to.length > 0) {
              setTimeout(focusEditorStart, 0)
            }
          }}
          onChange={scheduleSave}
        />

        {signatureUrl && (
          <div className="signature-block">
            <label className="check">
              <input
                type="checkbox"
                checked={includeSignature}
                disabled={busy}
                onChange={(e) => setIncludeSignature(e.target.checked)}
              />
              {t.includeSignature}
            </label>
            {includeSignature && (
              <iframe
                className="signature-frame"
                title={t.signaturePreview}
                sandbox=""
                referrerPolicy="no-referrer"
                src={signatureUrl}
              />
            )}
          </div>
        )}

        {init.quoteUrl && (
          <div className="quote">
            <button type="button" className="link-button" onClick={() => setQuoteOpen((v) => !v)}>
              {quoteOpen ? t.hideQuote : t.showQuote}
            </button>
            {quoteOpen && (
              <iframe
                className="quote-frame"
                title={t.quotedMessage}
                sandbox=""
                referrerPolicy="no-referrer"
                src={init.quoteUrl}
              />
            )}
          </div>
        )}
      </div>

      <div className="remind-row">
        <label className="check">
          <input
            type="checkbox"
            checked={remindDays > 0}
            disabled={busy}
            onChange={(e) => setRemindDays(e.target.checked ? remindChoice : 0)}
          />
          {t.remindIfNoReply}
        </label>
        <select
          aria-label={t.remindAfter}
          value={remindChoice}
          disabled={busy}
          onChange={(e) => {
            const days = Number(e.target.value)
            setRemindChoice(days)
            setRemindDays(days)
          }}
        >
          {REMIND_CHOICES.map((d) => (
            <option key={d} value={d}>
              {t.remindDaysOption(d)}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorMessage code={error} className="composer-error" />}

      {phase === 'countdown' ? (
        <footer className="composer-actions sending-bar" role="status">
          <span>{t.sendingIn(countdown)}</span>
          <button type="button" className="primary-inline" onClick={undoSend}>
            {t.undo}
          </button>
        </footer>
      ) : (
        <footer className="composer-actions">
          <button
            type="button"
            className="primary-inline"
            disabled={busy}
            onClick={() => void startSend()}
          >
            {phase === 'sending' ? (uploading ? t.sendingWaitUpload : t.sending) : t.send}
          </button>
          <SendLaterMenu disabled={busy} onPick={(at) => void scheduleSend(at)} />
          <button type="button" disabled={busy} onClick={() => void addFiles()}>
            {t.attachFile}
          </button>
          {templates.length > 0 && (
            <select
              aria-label={t.insertTemplate}
              value=""
              disabled={busy}
              onChange={(e) => {
                const tpl = templates.find((x) => x.id === e.target.value)
                if (tpl) void insertTemplate(tpl)
              }}
            >
              <option value="">{t.insertTemplate}</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          )}
          <span className="muted save-status">{status}</span>
          <button type="button" disabled={busy} onClick={() => void discard()}>
            {t.discard}
          </button>
          <button
            type="button"
            disabled={busy}
            title={t.closeHint}
            onClick={() => void saveAndClose()}
          >
            {t.close}
          </button>
        </footer>
      )}

      {dragOver && <div className="drop-overlay">{t.dropFiles}</div>}

      {confirm && (
        <ConfirmDialog
          {...confirm}
          onAnswer={(yes) => {
            confirm.resolve(yes)
            setConfirm(null)
          }}
          onAlt={() => {
            confirm.resolve('alt')
            setConfirm(null)
          }}
        />
      )}
    </section>
  )
})
