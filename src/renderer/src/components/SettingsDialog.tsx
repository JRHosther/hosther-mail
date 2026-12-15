import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import {
  FONT_CHOICES,
  FONT_SIZES,
  fontStack,
  THEMES,
  type FontChoice,
  type TextSize
} from '@shared/fonts'
import type { ReplyTemplate, Settings } from '@shared/ipc'
import { t } from '../i18n/pl'
import { RichEditor } from './RichEditor'
import { MailboxPanel } from './MailboxPanel'
import { SignatureWizard } from './SignatureWizard'
import { EMPTY_SIGNATURE_FIELDS, type SignatureFields } from '../signature-wizard'
import { ErrorMessage } from './ErrorMessage'
import { formatSize } from '../format'
import { ConfirmDialog } from './ConfirmDialog'
import type { MailboxSection } from './AccountMenu'
import type { SpaceAction } from './FolderList'

type Tab = 'general' | 'writing' | 'templates' | 'trusted' | 'mailbox'

/** Where the dialog opens (the account menu goes straight to a mailbox section). */
export interface SettingsStart {
  tab: Tab
  section: MailboxSection
}

interface Props {
  start?: SettingsStart
  onClose(): void
  /** "Posprzątaj" / "Dokup miejsce" from "Moja skrzynka": runs after the dialog closes */
  onSpace?(action: SpaceAction): void
}

const TEXT_SIZES: TextSize[] = ['normal', 'large', 'xlarge']

/** Settings: a few well-chosen options in five tabs (sender, writing, templates, trusted senders, my mailbox). */
export function SettingsDialog({ start, onClose, onSpace }: Props) {
  const [tab, setTab] = useState<Tab>(start?.tab ?? 'general')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [trusted, setTrusted] = useState<string[]>([])
  const [error, setError] = useState<ErrorCode>()
  const [saving, setSaving] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  // The mailbox tab loads from the server, so it mounts on first visit and then stays
  // mounted (hidden) to keep what was typed when switching tabs.
  const [mailboxOpened, setMailboxOpened] = useState(start?.tab === 'mailbox')
  const [mailboxDirty, setMailboxDirty] = useState(false)
  const [afterClose, setAfterClose] = useState<SpaceAction | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const signatureEditor = useRef<Editor | null>(null)
  const [wizard, setWizard] = useState<SignatureFields | null>(null)
  /** Remembered while the dialog is open, so the wizard reopens with the same answers */
  const [wizardFields, setWizardFields] = useState<SignatureFields | null>(null)
  /** Bumped when the wizard replaces the signature, so the editor starts again with it */
  const [signatureVersion, setSignatureVersion] = useState(0)
  const templateEditors = useRef(new Map<string, Editor>())

  /** The statistics consent as saved, and as ticked in the dialog (saved with "Zapisz") */
  const [savedConsent, setSavedConsent] = useState<boolean | null>(null)
  const [statsConsent, setStatsConsent] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    void window.hosther.stats.state().then((res) => {
      if (!live || !res.ok) return
      setSavedConsent(res.data.consent)
      setStatsConsent(res.data.consent)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    void window.hosther.settings.get().then((res) => {
      if (!live) return
      if (res.ok) setSettings(res.data)
      else setError(res.code)
    })
    void window.hosther.settings.trustedSenders().then((res) => {
      if (live && res.ok) setTrusted(res.data)
    })
    return () => {
      live = false
    }
  }, [])

  // Live, sanitized preview of a pasted HTML signature (rendered by the main process).
  const htmlSignature = settings?.signatureMode === 'html' ? settings.signatureHtml : null
  const previewFont = settings?.fontFamily
  const previewSize = settings?.fontSize
  useEffect(() => {
    if (htmlSignature === null || !previewFont || !previewSize) return
    let live = true
    const timer = setTimeout(() => {
      void window.hosther.settings
        .previewHtml(htmlSignature, previewFont, previewSize)
        .then((res) => {
          if (live && res.ok) setPreviewUrl(res.data)
        })
    }, 400)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [htmlSignature, previewFont, previewSize])

  function update(change: Partial<Settings>) {
    setSettings((s) => (s ? { ...s, ...change } : s))
  }

  /** Current signature HTML, read from the editor in simple mode. */
  function currentSignature(s: Settings): string {
    if (s.signatureMode === 'html') return s.signatureHtml
    const e = signatureEditor.current
    if (!e || e.isDestroyed) return s.signatureHtml
    return e.isEmpty ? '' : e.getHTML()
  }

  function currentTemplates(s: Settings): ReplyTemplate[] {
    return s.templates.map((tpl) => {
      const e = templateEditors.current.get(tpl.id)
      return e && !e.isDestroyed ? { ...tpl, html: e.getHTML() } : tpl
    })
  }

  function switchSignatureMode(mode: 'simple' | 'html') {
    if (!settings || settings.signatureMode === mode) return
    update({ signatureMode: mode, signatureHtml: currentSignature(settings) })
  }

  async function addTemplateFiles(id: string) {
    setError(undefined)
    const res = await window.hosther.settings.addTemplateFiles()
    if (!res.ok) {
      setError(res.code)
      return
    }
    if (res.data.length === 0) return
    setSettings((s) =>
      s
        ? {
            ...s,
            templates: currentTemplates(s).map((x) =>
              x.id === id ? { ...x, files: [...x.files, ...res.data] } : x
            )
          }
        : s
    )
  }

  async function pickImage(): Promise<string | null> {
    setError(undefined)
    const res = await window.hosther.settings.pickImage()
    if (res.ok) return res.data
    setError(res.code)
    return null
  }

  async function save() {
    if (!settings) return
    setSaving(true)
    setError(undefined)
    const res = await window.hosther.settings.set({
      ...settings,
      signatureHtml: currentSignature(settings),
      templates: currentTemplates(settings)
    })
    setSaving(false)
    if (!res.ok) {
      setError(res.code)
      return
    }
    await window.hosther.settings.applyTextSize(res.data.textSize)
    await window.hosther.settings.applyTheme(res.data.theme)
    if (statsConsent !== null && statsConsent !== savedConsent) {
      await window.hosther.stats.setConsent(statsConsent)
    }
    requestClose()
  }

  /** Closes, but first asks when the mailbox tab has unsaved changes. */
  function requestClose() {
    if (mailboxDirty) setConfirmClose(true)
    else onClose()
  }

  /** Leaves the settings for cleanup or buying space (asking first about unsaved changes). */
  function closeFor(action: SpaceAction) {
    if (mailboxDirty) {
      setAfterClose(action)
      setConfirmClose(true)
      return
    }
    onClose()
    onSpace?.(action)
  }

  async function removeTrusted(email: string) {
    const res = await window.hosther.settings.untrustSender(email)
    if (res.ok) setTrusted(res.data)
  }

  const tabButton = (id: Tab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={tab === id ? 'tab active' : 'tab'}
      onClick={() => {
        // Keep what was typed in editors before their tab unmounts.
        if (settings) {
          setSettings({
            ...settings,
            signatureHtml: currentSignature(settings),
            templates: currentTemplates(settings)
          })
        }
        if (id === 'mailbox') setMailboxOpened(true)
        setTab(id)
      }}
    >
      {label}
    </button>
  )

  return (
    <>
      <div
        className="modal-backdrop"
        role="presentation"
        onKeyDown={(e) => e.key === 'Escape' && !confirmClose && requestClose()}
      >
        <div
          className="modal settings wide"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
        >
          <h2 id="settings-title">{t.settings}</h2>
          <div className="tabs" role="tablist">
            {tabButton('general', t.tabGeneral)}
            {tabButton('writing', t.tabWriting)}
            {tabButton('templates', t.tabTemplates)}
            {tabButton('trusted', t.tabTrusted)}
            {tabButton('mailbox', t.tabMailbox)}
          </div>

          {settings && (
            <div className="tab-panel" role="tabpanel">
              {tab === 'general' && (
                <>
                  <label htmlFor="sender-name">{t.senderName}</label>
                  <input
                    id="sender-name"
                    type="text"
                    value={settings.senderName}
                    maxLength={100}
                    autoFocus
                    onChange={(e) => update({ senderName: e.target.value })}
                  />
                  <fieldset className="radio-row">
                    <legend>{t.textSize}</legend>
                    {TEXT_SIZES.map((size) => (
                      <label key={size} className="check">
                        <input
                          type="radio"
                          name="text-size"
                          checked={settings.textSize === size}
                          onChange={() => update({ textSize: size })}
                        />
                        {t.textSizes[size]}
                      </label>
                    ))}
                  </fieldset>
                  <fieldset className="radio-row">
                    <legend>{t.theme}</legend>
                    {THEMES.map((theme) => (
                      <label key={theme} className="check">
                        <input
                          type="radio"
                          name="theme"
                          checked={settings.theme === theme}
                          onChange={() => update({ theme })}
                        />
                        {t.themes[theme]}
                      </label>
                    ))}
                  </fieldset>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={settings.sortInvoices}
                      onChange={(e) => update({ sortInvoices: e.target.checked })}
                    />
                    {t.sortInvoicesSetting}
                  </label>
                  <p className="muted hint">{t.sortInvoicesHint}</p>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={statsConsent === true}
                      onChange={(e) => setStatsConsent(e.target.checked)}
                    />
                    {t.statsSetting}
                  </label>
                  <p className="muted hint">{t.statsSettingHint}</p>
                </>
              )}

              {tab === 'writing' && (
                <>
                  <div className="two-cols">
                    <div>
                      <label htmlFor="font-family">{t.writingFont}</label>
                      <select
                        id="font-family"
                        value={settings.fontFamily}
                        onChange={(e) => update({ fontFamily: e.target.value as FontChoice })}
                      >
                        {FONT_CHOICES.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="font-size">{t.writingSize}</label>
                      <select
                        id="font-size"
                        value={settings.fontSize}
                        onChange={(e) => update({ fontSize: Number(e.target.value) })}
                      >
                        {FONT_SIZES.map((n) => (
                          <option key={n} value={n}>
                            {n} px
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p
                    className="font-preview"
                    style={{
                      fontFamily: fontStack(settings.fontFamily),
                      fontSize: `${settings.fontSize}px`
                    }}
                  >
                    {t.fontPreview}
                  </p>

                  <fieldset className="radio-row">
                    <legend>{t.signatureLabel}</legend>
                    <label className="check">
                      <input
                        type="radio"
                        name="sig-mode"
                        checked={settings.signatureMode === 'simple'}
                        onChange={() => switchSignatureMode('simple')}
                      />
                      {t.signatureSimple}
                    </label>
                    <label className="check">
                      <input
                        type="radio"
                        name="sig-mode"
                        checked={settings.signatureMode === 'html'}
                        onChange={() => switchSignatureMode('html')}
                      />
                      {t.signatureHtml}
                    </label>
                  </fieldset>

                  {wizard ? (
                    <SignatureWizard
                      initial={wizard}
                      onPickImage={pickImage}
                      onCancel={() => setWizard(null)}
                      onInsert={(html, fields) => {
                        setWizardFields(fields)
                        void window.hosther.stats.track('signatureWizard')
                        setWizard(null)
                        update({ signatureMode: 'simple', signatureHtml: html })
                        setSignatureVersion((v) => v + 1)
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="sig-wizard-open"
                      onClick={() =>
                        setWizard(
                          wizardFields ?? { ...EMPTY_SIGNATURE_FIELDS, name: settings.senderName }
                        )
                      }
                    >
                      {t.sigWizardOpen}
                    </button>
                  )}

                  {wizard ? null : settings.signatureMode === 'simple' ? (
                    <RichEditor
                      key={`sig-simple-${signatureVersion}`}
                      className="signature-editor"
                      initialHtml={settings.signatureHtml}
                      fontFamily={fontStack(settings.fontFamily)}
                      fontSize={settings.fontSize}
                      onPickImage={pickImage}
                      onReady={(e) => (signatureEditor.current = e)}
                    />
                  ) : (
                    <>
                      <p className="muted hint">{t.signatureHtmlHint}</p>
                      <textarea
                        aria-label={t.signatureHtml}
                        className="code-input"
                        value={settings.signatureHtml}
                        spellCheck={false}
                        rows={7}
                        onChange={(e) => update({ signatureHtml: e.target.value })}
                      />
                      {previewUrl && settings.signatureHtml.trim() && (
                        <>
                          <div className="muted hint">{t.signaturePreview}</div>
                          <iframe
                            className="signature-preview"
                            title={t.signaturePreview}
                            sandbox=""
                            referrerPolicy="no-referrer"
                            src={previewUrl}
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              )}

              {tab === 'templates' && (
                <>
                  <p className="muted hint">{t.templatesHint}</p>
                  {settings.templates.length === 0 && <p className="muted">{t.noTemplates}</p>}
                  {settings.templates.map((tpl, i) => (
                    <div key={tpl.id} className="template-item">
                      <div className="template-head">
                        <input
                          type="text"
                          aria-label={t.templateName}
                          placeholder={t.templateName}
                          value={tpl.name}
                          maxLength={100}
                          onChange={(e) =>
                            update({
                              templates: settings.templates.map((x, j) =>
                                j === i ? { ...x, name: e.target.value } : x
                              )
                            })
                          }
                        />
                        <button
                          type="button"
                          className="danger-text plain"
                          onClick={() => {
                            templateEditors.current.delete(tpl.id)
                            update({
                              templates: currentTemplates(settings).filter((x) => x.id !== tpl.id)
                            })
                          }}
                        >
                          {t.deleteTemplate}
                        </button>
                      </div>
                      <input
                        type="text"
                        className="template-subject"
                        aria-label={t.templateSubject}
                        placeholder={t.templateSubject}
                        value={tpl.subject}
                        maxLength={200}
                        onChange={(e) =>
                          update({
                            templates: settings.templates.map((x, j) =>
                              j === i ? { ...x, subject: e.target.value } : x
                            )
                          })
                        }
                      />
                      <RichEditor
                        className="template-editor"
                        initialHtml={tpl.html}
                        placeholder={t.templateText}
                        onReady={(e) => templateEditors.current.set(tpl.id, e)}
                      />
                      {tpl.files.length > 0 && (
                        <div className="template-files" aria-label={t.templateFilesLabel}>
                          {tpl.files.map((f) => (
                            <div key={f.id} className="attachment">
                              <span className="attachment-name" title={f.filename}>
                                {f.filename}
                              </span>
                              <span className="muted">{formatSize(f.size)}</span>
                              <button
                                type="button"
                                aria-label={t.removeTemplateFile(f.filename)}
                                onClick={() =>
                                  update({
                                    templates: currentTemplates(settings).map((x) =>
                                      x.id === tpl.id
                                        ? { ...x, files: x.files.filter((y) => y.id !== f.id) }
                                        : x
                                    )
                                  })
                                }
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="template-files-row">
                        <button type="button" onClick={() => void addTemplateFiles(tpl.id)}>
                          {t.templateAddFile}
                        </button>
                        {tpl.files.length > 0 && (
                          <span className="muted hint">{t.templateFilesHint}</span>
                        )}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      update({
                        templates: [
                          ...currentTemplates(settings),
                          {
                            id: `new-${Date.now()}`,
                            name: '',
                            html: '<p></p>',
                            subject: '',
                            files: []
                          }
                        ]
                      })
                    }
                  >
                    + {t.newTemplate}
                  </button>
                </>
              )}

              {tab === 'trusted' && (
                <>
                  <p className="muted hint">{t.trustedHint}</p>
                  {trusted.length === 0 && <p className="muted">{t.noTrusted}</p>}
                  <ul className="trusted-list">
                    {trusted.map((email) => (
                      <li key={email}>
                        <span>{email}</span>
                        <button type="button" onClick={() => void removeTrusted(email)}>
                          {t.removeTrusted}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {mailboxOpened && (
                <div hidden={tab !== 'mailbox'}>
                  <MailboxPanel
                    focusSection={start?.tab === 'mailbox' ? start.section : null}
                    onDirtyChange={setMailboxDirty}
                    onSpace={onSpace ? closeFor : undefined}
                  />
                </div>
              )}
            </div>
          )}

          {error && <ErrorMessage code={error} />}
          <div className="modal-actions">
            {tab === 'mailbox' ? (
              // This tab saves each section with its own button.
              <button type="button" onClick={requestClose}>
                {t.close}
              </button>
            ) : (
              <>
                <button type="button" onClick={requestClose}>
                  {t.cancel}
                </button>
                <button
                  type="button"
                  className="primary-inline"
                  disabled={!settings || saving}
                  onClick={() => void save()}
                >
                  {t.saveSettings}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {confirmClose && (
        <ConfirmDialog
          message={t.mailboxUnsaved}
          confirmLabel={t.closeWithoutSaving}
          danger
          onAnswer={(yes) => {
            setConfirmClose(false)
            const action = afterClose
            setAfterClose(null)
            if (yes) {
              onClose()
              if (action) onSpace?.(action)
            }
          }}
        />
      )}
    </>
  )
}
