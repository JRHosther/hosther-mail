import { useEffect, useRef, useState, type ReactNode } from 'react'
import { errorMessages, t } from '../i18n/pl'
import { closeSupport, showReport, useReportPreview, useSupportState } from '../support'

/** The dialogs of the support flow; mounted once in App. */
export function SupportHost() {
  const state = useSupportState()
  const preview = useReportPreview()

  return (
    <>
      {state.phase === 'preparing' && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-label={t.support}>
            <p role="status">{t.supportPreparing}</p>
          </div>
        </div>
      )}
      {state.phase === 'failed' && (
        <SimpleDialog onClose={closeSupport}>
          <p role="alert">{errorMessages[state.code]}</p>
        </SimpleDialog>
      )}
      {state.phase === 'offline' && <OfflineDialog reason={state.reason} report={state.report} />}
      {preview !== null && <ReportPreview report={preview} />}
    </>
  )
}

function SimpleDialog({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => closeRef.current?.focus(), [])
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={t.support}>
        {children}
        <div className="modal-actions">
          <button type="button" ref={closeRef} onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  )
}

function OfflineDialog({
  reason,
  report
}: {
  reason: 'notLoggedIn' | 'mailboxUnavailable'
  report: string
}) {
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mailtoRef = useRef<HTMLButtonElement>(null)
  useEffect(() => mailtoRef.current?.focus(), [])

  async function save() {
    setError(null)
    const res = await window.hosther.support.saveReport()
    if (res.ok) setSaved(res.data.saved)
    else setError(errorMessages[res.code])
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && closeSupport()}
    >
      <div className="modal support-dialog" role="dialog" aria-modal="true" aria-label={t.support}>
        <h2>{t.support}</h2>
        <p>{reason === 'notLoggedIn' ? t.supportNotLoggedIn : t.supportMailboxDown}</p>
        <p className="muted">{t.supportFileHint}</p>
        {saved && <p role="status">{t.supportSaved}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="support-actions">
          <button
            type="button"
            className="primary-inline"
            ref={mailtoRef}
            onClick={() => void window.hosther.support.openMailto()}
          >
            {t.supportMailto}
          </button>
          <button type="button" onClick={() => void save()}>
            {t.supportSave}
          </button>
          <button type="button" className="link-button" onClick={() => showReport(report)}>
            {t.supportShowReport}
          </button>
        </div>
        <div className="modal-actions">
          <button type="button" onClick={closeSupport}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  )
}

function ReportPreview({ report }: { report: string }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => closeRef.current?.focus(), [])
  return (
    <div
      className="modal-backdrop report-backdrop"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && showReport(null)}
    >
      <div
        className="modal report-preview"
        role="dialog"
        aria-modal="true"
        aria-label={t.supportReportTitle}
      >
        <h2>{t.supportReportTitle}</h2>
        <pre tabIndex={0}>{report}</pre>
        <div className="modal-actions">
          <button type="button" ref={closeRef} onClick={() => showReport(null)}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  )
}
