import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { Settings } from '@shared/ipc'
import { errorMessages, t } from '../i18n/pl'
import { RichEditor } from './RichEditor'

interface Props {
  onClose(): void
}

/** The only settings in the app: sender name and signature. */
export function SettingsDialog({ onClose }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<ErrorCode>()
  const [saving, setSaving] = useState(false)
  const editorRef = useRef<Editor | null>(null)

  useEffect(() => {
    let live = true
    void window.hosther.settings.get().then((res) => {
      if (!live) return
      if (res.ok) {
        setSettings(res.data)
        setName(res.data.senderName)
      } else setError(res.code)
    })
    return () => {
      live = false
    }
  }, [])

  function signatureHtml(): string {
    const e = editorRef.current
    if (!e || e.isDestroyed) return settings?.signatureHtml ?? ''
    return e.isEmpty ? '' : e.getHTML()
  }

  async function save() {
    setSaving(true)
    const res = await window.hosther.settings.set({
      senderName: name,
      signatureHtml: signatureHtml()
    })
    setSaving(false)
    if (res.ok) onClose()
    else setError(res.code)
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        className="modal settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <h2 id="settings-title">{t.settings}</h2>
        {settings && (
          <>
            <label htmlFor="sender-name">{t.senderName}</label>
            <input
              id="sender-name"
              type="text"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
            <label>{t.signature}</label>
            <RichEditor
              className="signature-editor"
              initialHtml={settings.signatureHtml}
              onReady={(e) => (editorRef.current = e)}
            />
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {errorMessages[error]}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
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
        </div>
      </div>
    </div>
  )
}
