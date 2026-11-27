import { useCallback, useEffect, useRef, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type {
  ComposeInit,
  ComposeStartRequest,
  ConnectionState,
  FolderInfo,
  MessageDetail,
  MessagePage,
  RecoveredDraft
} from '@shared/ipc'
import { ComposeView, type ComposeHandle, type ComposeOutcome } from '../components/ComposeView'
import { FolderList } from '../components/FolderList'
import { MessageList } from '../components/MessageList'
import { MessageView } from '../components/MessageView'
import { SettingsDialog } from '../components/SettingsDialog'
import { SupportButton } from '../components/SupportButton'
import { errorMessages, t } from '../i18n/pl'
import { mergeFirstPage } from '../merge-page'

interface Props {
  email: string
  onLoggedOut(notice?: ErrorCode): void
}

const INBOX = 'INBOX'
const SEARCH_DELAY_MS = 800

/** The phrase to search for, or '' when too short (at least 2 characters). */
function normalizeSearch(text: string): string {
  const q = text.replace(/\s+/g, ' ').trim()
  return q.length >= 2 ? q : ''
}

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
  // What is typed in the search box, and the phrase actually searched (after a short pause).
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const openRequest = useRef(0)
  const [compose, setCompose] = useState<{ init: ComposeInit; existing: boolean } | null>(null)
  const [composeError, setComposeError] = useState<ErrorCode>()
  const [recovered, setRecovered] = useState<RecoveredDraft[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const composeRef = useRef<ComposeHandle>(null)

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
    void window.hosther.mail.listMessages({ folder, query: query || undefined }).then((res) => {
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
  }, [folder, query, tick, endsSession])

  // Search automatically once the user pauses typing.
  useEffect(() => {
    const phrase = normalizeSearch(searchText)
    if (phrase === query) return
    const timer = setTimeout(() => {
      setQuery(phrase)
      setList(null)
      setListError(undefined)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [searchText, query])

  function clearSearch() {
    setSearchText('')
    if (query) {
      setQuery('')
      setList(null)
      setListError(undefined)
    }
  }

  // Messages left unsaved after a crash or while offline.
  useEffect(() => {
    let live = true
    void window.hosther.compose.listRecovered().then((res) => {
      if (live && res.ok) setRecovered(res.data)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  /** Saves and closes an open composer before the right pane shows something else. */
  async function leaveComposer() {
    await composeRef.current?.saveAndClose()
  }

  async function startCompose(req: ComposeStartRequest) {
    await leaveComposer()
    setComposeError(undefined)
    const res = await window.hosther.compose.start(req)
    if (res.ok) setCompose({ init: res.data, existing: false })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  async function openDraft(uid: number) {
    await leaveComposer()
    openRequest.current++
    setSelected(uid)
    setComposeError(undefined)
    const res = await window.hosther.compose.openDraft({ folder, uid })
    if (res.ok) setCompose({ init: res.data, existing: true })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  async function restoreRecovered(backupId: string) {
    await leaveComposer()
    const res = await window.hosther.compose.restore(backupId)
    setRecovered((list) => list.filter((r) => r.backupId !== backupId))
    if (res.ok) setCompose({ init: res.data, existing: true })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  async function dropRecovered(backupId: string) {
    await window.hosther.compose.dropRecovered(backupId)
    setRecovered((list) => list.filter((r) => r.backupId !== backupId))
  }

  const onComposeClosed = useCallback((outcome: ComposeOutcome) => {
    setCompose(null)
    if (outcome.kind === 'sent') setToast(outcome.savedToSent ? t.sent : t.sentNoCopy)
  }, [])

  async function selectFolder(path: string) {
    if (path === folder) return
    await leaveComposer()
    setComposeError(undefined)
    openRequest.current++
    setFolder(path)
    // A search belongs to one folder.
    setSearchText('')
    setQuery('')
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
    const res = await window.hosther.mail.listMessages({
      folder,
      beforeUid: oldest,
      query: query || undefined
    })
    setLoadingMore(false)
    if (!res.ok) {
      if (!endsSession(res.code)) setListError(res.code)
      return
    }
    setList((prev) =>
      prev && prev.folder === res.data.folder && (prev.query ?? '') === (res.data.query ?? '')
        ? {
            ...prev,
            messages: [...prev.messages, ...res.data.messages.filter((m) => m.uid < oldest)],
            hasMore: res.data.hasMore
          }
        : prev
    )
  }

  async function openMessage(uid: number) {
    if (currentFolder?.special === 'drafts') {
      await openDraft(uid)
      return
    }
    await leaveComposer()
    setComposeError(undefined)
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
    await leaveComposer()
    await window.hosther.auth.logout()
    onLoggedOut()
  }

  const currentFolder = folders?.find((f) => f.path === folder)
  const folderName = currentFolder?.name ?? (folder === INBOX ? 'Odebrane' : folder)

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{t.appName}</div>
        <button
          type="button"
          className="primary-inline"
          onClick={() => void startCompose({ mode: 'new' })}
        >
          {t.compose}
        </button>
        <div className="account">{email}</div>
        <SupportButton />
        <button type="button" onClick={() => setShowSettings(true)}>
          {t.settings}
        </button>
        <button type="button" onClick={logout}>
          {t.logout}
        </button>
      </header>

      {connection === 'reconnecting' && (
        <div className="connection-banner" role="status">
          {t.reconnecting}
        </div>
      )}

      {recovered[0] && !compose && (
        <div className="recovered-banner" role="status">
          <span>{t.recovered(recovered[0].subject)}</span>
          <button
            type="button"
            className="primary-inline"
            onClick={() => void restoreRecovered(recovered[0]!.backupId)}
          >
            {t.openRecovered}
          </button>
          <button type="button" onClick={() => void dropRecovered(recovered[0]!.backupId)}>
            {t.discard}
          </button>
        </div>
      )}

      <div className="panes">
        <FolderList folders={folders} current={folder} onSelect={(p) => void selectFolder(p)} />

        <section className="list-pane">
          <div className="list-header">
            <h1>{folderName}</h1>
            <button type="button" onClick={refresh} disabled={refreshing}>
              {refreshing ? t.refreshing : t.refresh}
            </button>
          </div>
          <div className="search-row">
            <input
              type="search"
              aria-label={t.searchIn(folderName)}
              placeholder={t.searchIn(folderName)}
              value={searchText}
              maxLength={200}
              spellCheck={false}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') clearSearch()
                if (e.key === 'Enter') {
                  // Enter searches at once, without waiting for the pause.
                  const phrase = normalizeSearch(searchText)
                  if (phrase !== query) {
                    setQuery(phrase)
                    setList(null)
                    setListError(undefined)
                  }
                }
              }}
            />
            {query && (
              <div className="search-info">
                <span>{t.resultsFor(query)}</span>
                <button type="button" className="link-button" onClick={clearSearch}>
                  {t.clearSearch}
                </button>
              </div>
            )}
          </div>
          {listError && (
            <p className="error" role="alert">
              {errorMessages[listError]}
            </p>
          )}
          {list === null && !listError && (
            <p className="muted pad" role="status">
              {query ? t.searching : t.loading}
            </p>
          )}
          {list?.messages.length === 0 && (
            <p className="muted pad">{query ? t.noResults(folderName) : t.emptyFolder}</p>
          )}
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

        {compose ? (
          <ComposeView
            key={compose.init.composeId}
            ref={composeRef}
            init={compose.init}
            existing={compose.existing}
            onClosed={onComposeClosed}
            endsSession={endsSession}
          />
        ) : composeError ? (
          <section className="reader">
            <p className="error" role="alert">
              {errorMessages[composeError]}
            </p>
          </section>
        ) : (
          <MessageView
            detail={detail}
            loading={opening}
            error={detailError}
            saveError={saveError}
            onShowImages={() => void showImages()}
            onSaveAttachment={(id) => void saveAttachment(id)}
            onReply={(mode) =>
              detail && void startCompose({ mode, ref: { folder: detail.folder, uid: detail.uid } })
            }
          />
        )}
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </div>
  )
}
