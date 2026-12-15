import { useEffect, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { FileLinkInfo } from '@shared/ipc'
import { formatLongDay } from '../format'
import { t } from '../i18n/pl'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorMessage } from './ErrorMessage'

/**
 * In a message this mailbox sent with large-file links (M19): until when each link works,
 * and "Usuń plik z serwera". Files already gone are not mentioned.
 */
export function FileLinksBar({ ids }: { ids: string[] }) {
  const [files, setFiles] = useState<FileLinkInfo[]>([])
  const [asking, setAsking] = useState<FileLinkInfo | null>(null)
  const [removed, setRemoved] = useState(false)
  const [error, setError] = useState<ErrorCode>()

  useEffect(() => {
    let live = true
    void window.hosther.files.list().then((res) => {
      // Quietly nothing when offline: the message itself is still readable.
      if (live && res.ok) setFiles(res.data.filter((f) => ids.includes(f.id)))
    })
    return () => {
      live = false
    }
  }, [ids])

  async function remove(file: FileLinkInfo) {
    setError(undefined)
    const res = await window.hosther.files.remove(file.id)
    if (!res.ok) {
      setError(res.code)
      return
    }
    setFiles((list) => list.filter((f) => f.id !== file.id))
    setRemoved(true)
  }

  if (files.length === 0 && !removed && !error) return null
  return (
    <>
      {files.map((f) => (
        <div key={f.id} className="info-bar file-link-bar" role="status">
          <span>{t.fileLinkBanner(f.filename, formatLongDay(f.expiresAt))}</span>
          <button type="button" onClick={() => setAsking(f)}>
            {t.fileLinkRemove}
          </button>
        </div>
      ))}
      {removed && (
        <div className="info-bar" role="status">
          <span>{t.fileLinkRemoved}</span>
        </div>
      )}
      {error && <ErrorMessage code={error} />}
      {asking && (
        <ConfirmDialog
          message={t.fileLinkRemoveQ(asking.filename)}
          confirmLabel={t.fileLinkRemove}
          danger
          onAnswer={(yes) => {
            const file = asking
            setAsking(null)
            if (yes === true) void remove(file)
          }}
        />
      )}
    </>
  )
}
