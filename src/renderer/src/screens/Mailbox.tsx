import { useCallback, useEffect, useRef, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { ConnectionState, FolderInfo, MessageDetail, MessagePage } from '@shared/ipc'
import { FolderList } from '../components/FolderList'
import { MessageList } from '../components/MessageList'
import { MessageView } from '../components/MessageView'
import { SupportButton } from '../components/SupportButton'
import { errorMessages, t } from '../i18n/pl'
import { mergeFirstPage } from '../merge-page'

interface Props {
  email: string
  onLoggedOut(notice?: ErrorCode): void
}

const INBOX = 'INBOX'

export function Mailbox({ email, onLoggedOut }: Props) {
  const [folders, setFolders] = useState<FolderInfo[] | null>(null)
  const [folder, setFolder] = useState(INBOX)
  const [list, setList] = useState<MessagePage | null>(null)
  const [listError, setListError] = useState<ErrorCode>()
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [detail, setDetail] = useState<MessageDetail | null>(null)
  const [opening, setOpening] = useState(false)
  const [detailError, setDetailError] = useState<ErrorCode>()
  const [saveError, setSaveError] = useState<ErrorCode>()
  const [connection, setConnection] = useState<ConnectionState>('online')
  // Bumped whenever the server reports a change or the user clicks "Odśwież".
  const [tick, setTick] = useState(0)
  const openRequest = useRef(0)

  /** Returns true when the error ended the session (the caller should stop). */
  const endsSession = useCallback(
    (code: ErrorCode) => {
      if (code === 'SESSION_EXPIRED' || code === 'NOT_LOGGED_IN') {
        onLoggedOut(code === 'SESSION_EXPIRED' ? code : undefined)
        return true
      }
      return false
    },
    [onLoggedOut]
  )

  useEffect(() => {
    const offChanged = window.hosther.mail.onChanged(() => setTick((n) => n + 1))
    const offConnection = window.hosther.mail.onConnection(setConnection)
    const offExpired = window.hosther.mail.onSessionExpired(() => onLoggedOut('SESSION_EXPIRED'))
    return () => {
      offChanged()
      offConnection()
      offExpired()
    }
  }, [onLoggedOut])

  useEffect(() => {
    let live = true
    void window.hosther.mail.listFolders().then((res) => {
      if (!live) return
      if (res.ok) setFolders(res.data)
      else endsSession(res.code)
    })
    return () => {
      live = false
    }
  }, [tick, endsSession])

  useEffect(() => {
    let live = true
    void window.hosther.mail.listMessages({ folder }).then((res) => {
      if (!live) return
      setRefreshing(false)
      if (!res.ok) {
        if (!endsSession(res.code)) setListError(res.code)
        return
      }
      setListError(undefined)
      setList((prev) => mergeFirstPage(prev, res.data))
    })
    return () => {
      live = false
    }
  }, [folder, tick, endsSession])

  function selectFolder(path: string) {
    if (path === folder) return
    openRequest.current++
    setFolder(path)
    setList(null)
    setListError(undefined)
    setSelected(null)
    setDetail(null)
    setDetailError(undefined)
    setOpening(false)
  }

  function refresh() {
    setRefreshing(true)
    setTick((n) => n + 1)
  }

  async function loadMore() {
    const oldest = list?.messages.at(-1)?.uid
    if (!oldest) return
    setLoadingMore(true)
    const res = await window.hosther.mail.listMessages({ folder, beforeUid: oldest })
    setLoadingMore(false)
    if (!res.ok) {
      if (!endsSession(res.code)) setListError(res.code)
      return
    }
    setList((prev) =>
      prev && prev.folder === res.data.folder
        ? {
            folder: prev.folder,
            messages: [...prev.messages, ...res.data.messages.filter((m) => m.uid < oldest)],
            hasMore: res.data.hasMore
          }
        : prev
    )
  }

  async function openMessage(uid: number) {
    const request = ++openRequest.current
    setSelected(uid)
    setDetail(null)
    setDetailError(undefined)
    setSaveError(undefined)
    setOpening(true)
    const res = await window.hosther.mail.openMessage({ folder, uid })
    if (request !== openRequest.current) return
    setOpening(false)
    if (!res.ok) {
      if (!endsSession(res.code)) setDetailError(res.code)
      return
    }
    setDetail(res.data)
    setList((prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.map((m) => (m.uid === uid ? { ...m, seen: true } : m))
          }
        : prev
    )
  }

  async function showImages() {
    if (!detail) return
    const request = openRequest.current
    const res = await window.hosther.mail.showRemoteImages({
      folder: detail.folder,
      uid: detail.uid
    })
    if (request !== openRequest.current) return
    if (res.ok) setDetail(res.data)
    else if (!endsSession(res.code)) setDetailError(res.code)
  }

  async function saveAttachment(attachmentId: number) {
    if (!detail) return
    setSaveError(undefined)
    const res = await window.hosther.mail.saveAttachment({
      folder: detail.folder,
      uid: detail.uid,
      attachmentId
    })
    if (!res.ok && !endsSession(res.code)) setSaveError(res.code)
  }

  async function logout() {
    await window.hosther.auth.logout()
    onLoggedOut()
  }

  const folderName =
    folders?.find((f) => f.path === folder)?.name ?? (folder === INBOX ? 'Odebrane' : folder)

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{t.appName}</div>
        <div className="account">{email}</div>
        <SupportButton />
        <button type="button" onClick={logout}>
          {t.logout}
        </button>
      </header>

      {connection === 'reconnecting' && (
        <div className="connection-banner" role="status">
          {t.reconnecting}
        </div>
      )}

      <div className="panes">
        <FolderList folders={folders} current={folder} onSelect={selectFolder} />

        <section className="list-pane">
          <div className="list-header">
            <h1>{folderName}</h1>
            <button type="button" onClick={refresh} disabled={refreshing}>
              {refreshing ? t.refreshing : t.refresh}
            </button>
          </div>
          {listError && (
            <p className="error" role="alert">
              {errorMessages[listError]}
            </p>
          )}
          {list === null && !listError && <p className="muted pad">{t.loading}</p>}
          {list?.messages.length === 0 && <p className="muted pad">{t.emptyFolder}</p>}
          {list && list.messages.length > 0 && (
            <MessageList
              messages={list.messages}
              selectedUid={selected}
              hasMore={list.hasMore}
              loadingMore={loadingMore}
              onSelect={(uid) => void openMessage(uid)}
              onLoadMore={() => void loadMore()}
            />
          )}
        </section>

        <MessageView
          detail={detail}
          loading={opening}
          error={detailError}
          saveError={saveError}
          onShowImages={() => void showImages()}
          onSaveAttachment={(id) => void saveAttachment(id)}
        />
      </div>
    </div>
  )
}
