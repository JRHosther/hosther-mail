import { useEffect, useState } from 'react'
import type { HostherStatus } from '@shared/ipc'
import { t } from '../i18n/pl'

const EMPTY: HostherStatus = { notices: [], serverDown: false }

/** Messages from Hosther and the "server does not answer" signal, kept up to date. */
export function useHostherStatus(): [HostherStatus, (status: HostherStatus) => void] {
  const [status, setStatus] = useState<HostherStatus>(EMPTY)
  useEffect(() => {
    let live = true
    void window.hosther.notices.get().then((res) => {
      if (live && res.ok) setStatus(res.data)
    })
    const off = window.hosther.notices.onChange((s) => {
      if (live) setStatus(s)
    })
    return () => {
      live = false
      off()
    }
  }, [])
  return [status, setStatus]
}

interface Props {
  status: HostherStatus
  onChange(status: HostherStatus): void
}

/** One bar per notice; each can be closed for good. */
export function HostherNoticeBars({ status, onChange }: Props) {
  async function close(id: string) {
    const res = await window.hosther.notices.dismiss(id)
    if (res.ok) onChange(res.data)
  }

  return (
    <>
      {status.notices.map((n) => (
        <div
          key={n.id}
          className={`notice-banner notice-${n.kind}`}
          role={n.kind === 'outage' ? 'alert' : 'status'}
        >
          <strong className="notice-label">{t.noticeLabel[n.kind]}</strong>
          <span className="notice-text">{n.text}</span>
          {n.hasLink && (
            <button
              type="button"
              className="primary-inline"
              onClick={() => void window.hosther.notices.openLink(n.id)}
            >
              {t.noticeMore}
            </button>
          )}
          <button
            type="button"
            className="notice-close"
            aria-label={t.noticeClose}
            title={t.noticeClose}
            onClick={() => void close(n.id)}
          >
            ×
          </button>
        </div>
      ))}
    </>
  )
}
