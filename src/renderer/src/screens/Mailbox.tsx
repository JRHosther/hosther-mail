import { ErrorMessage } from '../components/ErrorMessage'
import { Logo } from '../components/Logo'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type {
  AccountSummary,
  Autoreply,
  DueReminder,
  ScheduledInfo,
  ComposeInit,
  ComposeStartRequest,
  ConnectionState,
  FolderInfo,
  MessageDetail,
  MessagePage,
  MessageSummary,
  Quota,
  RecoveredDraft,
  SpecialFolder,
  StatsState
} from '@shared/ipc'
import { ComposeView, type ComposeHandle, type ComposeOutcome } from '../components/ComposeView'
import { ConfirmDialog, type ConfirmAnswer, type ConfirmRequest } from '../components/ConfirmDialog'
import { PromptDialog } from '../components/PromptDialog'
import { FolderList } from '../components/FolderList'
import { MessageList } from '../components/MessageList'
import { MessageView } from '../components/MessageView'
import { SettingsDialog, type SettingsStart } from '../components/SettingsDialog'
import { AccountMenu } from '../components/AccountMenu'
import { AddMailboxDialog } from '../components/AddMailboxDialog'
import { VacationDialog } from '../components/VacationDialog'
import { autoreplyActive } from '../mailbox-helpers'
import { ContactsView } from './ContactsView'
import { SupportButton } from '../components/SupportButton'
import { HostherNoticeBars, useHostherStatus } from '../components/HostherNotices'
import { CleanupDialog } from '../components/CleanupDialog'
import { StatsConsentDialog, SurveyBanner, SurveyDialog } from '../components/StatsDialogs'
import type { SpaceAction } from '../components/FolderList'
import { errorMessages, suggestsSupport, t } from '../i18n/pl'
import { registerSupportComposer } from '../support'
import { mergeFirstPage } from '../merge-page'
import { formatFullDate, formatLongDay } from '../format'

interface Props {
  email: string
  /** A mailbox whose password stopped working was logged out (shown as a banner) */
  expired?: string
  /** Message shown once when the screen opens (e.g. after a password reset) */
  welcome?: string
  onLoggedOut(notice?: ErrorCode): void
  /** Another mailbox of the program is shown now */
  onSwitched(email: string, expired?: string): void
}

/** The mailboxes of the program, kept up to date (unread counts change). */
function useAccounts(): AccountSummary[] {
  const [list, setList] = useState<AccountSummary[]>([])
  useEffect(() => {
    let live = true
    void window.hosther.auth.accounts().then((res) => {
      if (live && res.ok) setList(res.data)
    })
    const off = window.hosther.auth.onAccounts((next) => {
      if (live) setList(next)
    })
    return () => {
      live = false
      off()
    }
  }, [])
  return list
}

const INBOX = 'INBOX'
const SEARCH_DELAY_MS = 800

/** The phrase to search for, or '' when too short (at least 2 characters). */
function normalizeSearch(text: string): string {
  const q = text.replace(/\s+/g, ' ').trim()
  return q.length >= 2 ? q : ''
}

/** The survey invitation shows up this long after the mailbox opens. */
const SURVEY_DELAY_MS = 60_000

export function Mailbox({ email, expired, welcome, onLoggedOut, onSwitched }: Props) {
  const accounts = useAccounts()
  const [addMailbox, setAddMailbox] = useState<{ email?: string } | null>(null)
  const [expiredMailbox, setExpiredMailbox] = useState(expired)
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
  const [hostherStatus, setHostherStatus] = useHostherStatus()
  const [showCleanup, setShowCleanup] = useState(false)
  // Bumped whenever the server reports a change or the user clicks "Odśwież".
  const [tick, setTick] = useState(0)
  // What is typed in the search box, and the phrase actually searched (after a short pause).
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const openRequest = useRef(0)
  const [compose, setCompose] = useState<{
    init: ComposeInit
    existing: boolean
    supportReport?: string
  } | null>(null)
  const [composeError, setComposeError] = useState<ErrorCode>()
  const [recovered, setRecovered] = useState<RecoveredDraft[]>([])
  const [toast, setToast] = useState<string | null>(welcome ?? null)
  const [showSettings, setShowSettings] = useState<SettingsStart | false>(false)
  const [showVacation, setShowVacation] = useState(false)
  /** The automatic reply as last read from the server (null: unknown or not reachable) */
  const [autoreply, setAutoreply] = useState<Autoreply | null>(null)
  const [view, setView] = useState<'mail' | 'contacts'>('mail')
  const composeRef = useRef<ComposeHandle>(null)
  const [quota, setQuota] = useState<Quota | null>(null)
  const [confirm, setConfirm] = useState<
    (ConfirmRequest & { resolve(v: ConfirmAnswer): void }) | null
  >(null)
  const [folderDialog, setFolderDialog] = useState<
    | { kind: 'create'; parent: string | null; error?: string }
    | { kind: 'rename'; folder: FolderInfo; error?: string }
    | null
  >(null)

  function ask(req: ConfirmRequest): Promise<boolean> {
    return new Promise((resolve) => setConfirm({ ...req, resolve: (v) => resolve(v === true) }))
  }

  /** Like ask(), with a third button (altLabel) answered as 'alt'. */
  function askChoice(req: ConfirmRequest): Promise<ConfirmAnswer> {
    return new Promise((resolve) => setConfirm({ ...req, resolve }))
  }

  /** Returns true when the error ended the session (the caller should stop). */
  const endsSession = useCallback(
    (code: ErrorCode) => {
      if (code === 'SESSION_EXPIRED' || code === 'NOT_LOGGED_IN') {
        // Another mailbox may still be logged in: show it instead of the login screen.
        void window.hosther.auth.getSession().then((res) => {
          if (res.ok && res.data.loggedIn) {
            if (res.data.email !== email) onSwitched(res.data.email)
          } else {
            onLoggedOut(code === 'SESSION_EXPIRED' ? code : undefined)
          }
        })
        return true
      }
      return false
    },
    [email, onLoggedOut, onSwitched]
  )

  useEffect(() => {
    const offChanged = window.hosther.mail.onChanged(() => setTick((n) => n + 1))
    const offConnection = window.hosther.mail.onConnection(setConnection)
    const offExpired = window.hosther.mail.onSessionExpired((info) => {
      if (info.next === null) onLoggedOut('SESSION_EXPIRED')
      else if (info.next !== email) onSwitched(info.next, info.email)
      else setExpiredMailbox(info.email)
    })
    return () => {
      offChanged()
      offConnection()
      offExpired()
    }
  }, [email, onLoggedOut, onSwitched])

  useEffect(() => {
    let live = true
    void window.hosther.mail.listFolders().then((res) => {
      if (!live) return
      if (res.ok) setFolders(res.data)
      else endsSession(res.code)
    })
    // Mailbox usage changes with new mail and deletions: refresh it alongside the folders.
    void window.hosther.mail.quota().then((res) => {
      if (live && res.ok) setQuota(res.data)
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

  // The window's text size and theme follow the account's settings.
  useEffect(() => {
    void window.hosther.settings.get().then((res) => {
      if (!res.ok) return
      void window.hosther.settings.applyTextSize(res.data.textSize)
      void window.hosther.settings.applyTheme(res.data.theme)
    })
  }, [])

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

  // M18: the statistics question (once) and, much later, the survey invitation.
  const [stats, setStats] = useState<StatsState | null>(null)
  const [consentLater, setConsentLater] = useState(false)
  const [surveyReady, setSurveyReady] = useState(false)
  const [showSurvey, setShowSurvey] = useState(false)
  useEffect(() => {
    let live = true
    void window.hosther.stats.state().then((res) => {
      if (live && res.ok) setStats(res.data)
    })
    // The invitation never greets the user at start: it waits a while.
    const timer = setTimeout(() => setSurveyReady(true), SURVEY_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [])

  async function answerConsent(yes: boolean | null) {
    if (yes === null) {
      setConsentLater(true)
      return
    }
    const res = await window.hosther.stats.setConsent(yes)
    if (res.ok) setStats(res.data)
  }

  async function surveyStep(step: 'later' | 'close') {
    setShowSurvey(false)
    const res = await (step === 'later'
      ? window.hosther.stats.surveyLater()
      : window.hosther.stats.surveyClose())
    if (res.ok) setStats(res.data)
  }

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), suggestsSupport(toast) ? 10_000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])

  /** Saves and closes an open composer before the right pane shows something else. */
  async function leaveComposer() {
    await composeRef.current?.saveAndClose()
  }

  async function startCompose(req: ComposeStartRequest) {
    // Writing always happens in the mail view.
    setView('mail')
    await leaveComposer()
    setComposeError(undefined)
    const res = await window.hosther.compose.start(req)
    if (res.ok) setCompose({ init: res.data, existing: false })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  /** "Dokup miejsce": a ready request to Hosther opens in the composer; sending is the user's call. */
  async function buyStorage() {
    setView('mail')
    await leaveComposer()
    setComposeError(undefined)
    const res = await window.hosther.compose.storageRequest()
    if (res.ok) setCompose({ init: res.data, existing: false })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  /** "Przenieś pocztę z innej skrzynki": a ready request to Hosther opens in the composer. */
  async function requestMigration() {
    setView('mail')
    await leaveComposer()
    setComposeError(undefined)
    const res = await window.hosther.compose.migrationRequest()
    if (res.ok) setCompose({ init: res.data, existing: false })
    else if (!endsSession(res.code)) setComposeError(res.code)
  }

  function spaceAction(action: SpaceAction) {
    if (action === 'cleanup') setShowCleanup(true)
    else void buyStorage()
  }

  // "Napisz do supportu" opens here, with the diagnostics report attached.
  useEffect(
    () =>
      registerSupportComposer(async (init, report) => {
        setView('mail')
        await composeRef.current?.saveAndClose()
        setComposeError(undefined)
        setCompose({ init, existing: false, supportReport: report })
      }),
    []
  )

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

  const onComposeClosed = useCallback((composeId: string, outcome: ComposeOutcome) => {
    // Only the composer that closed: a newer one may already be open.
    setCompose((c) => (c && c.init.composeId !== composeId ? c : null))
    if (outcome.kind === 'sent') setToast(outcome.savedToSent ? t.sent : t.sentNoCopy)
    if (outcome.kind === 'scheduled') setToast(t.scheduledToast(formatFullDate(outcome.sendAt)))
  }, [])

  // Invoices filed and scheduled messages sent in the background (main process).
  const background = useRef({
    found: async (_n: number) => undefined as void,
    missed: async (_list: ScheduledInfo[]) => undefined as void,
    due: async (_list: DueReminder[]) => undefined as void
  })
  useEffect(() => {
    background.current = {
      found: async (n) => {
        const yes = await ask({
          message: t.invoicesFound(n),
          confirmLabel: t.moveInvoices,
          cancelLabel: t.leaveInvoices
        })
        const res = await window.hosther.invoices.answerOffer(yes)
        if (res.ok && res.data.moved > 0) {
          setToast(t.invoicesSorted(res.data.moved))
          setTick((x) => x + 1)
        }
      },
      missed: async (list) => {
        for (const m of list) {
          const now = await ask({
            message: t.missedQuestion(m.subject, m.to.join(', '), formatFullDate(m.sendAt)),
            confirmLabel: t.sendNow,
            cancelLabel: t.openScheduled
          })
          if (now) {
            const res = await window.hosther.scheduled.sendNow({ folder: m.folder, uid: m.uid })
            if (!res.ok && !endsSession(res.code)) setToast(errorMessages[res.code])
          } else {
            await selectFolder(m.folder)
            return
          }
        }
      },
      due: async (list) => {
        for (const r of list) {
          const answer = await askChoice({
            message: t.noReplyQuestion(r.subject, r.to.join(', '), formatLongDay(r.sentAt)),
            confirmLabel: t.writeAgain,
            cancelLabel: t.remindLater,
            altLabel: t.stopReminding
          })
          if (answer === 'alt') {
            await window.hosther.reminders.dismiss(r.messageId)
          } else if (answer === true) {
            await writeAgain(r.messageId)
            return
          }
        }
      }
    }
  })
  useEffect(() => {
    const offs = [
      window.hosther.invoices.onSorted((n) => {
        setToast(t.invoicesSorted(n))
        setTick((x) => x + 1)
      }),
      window.hosther.invoices.onFound((n) => void background.current.found(n)),
      window.hosther.scheduled.onMissed((list) => void background.current.missed(list)),
      window.hosther.reminders.onDue((list) => void background.current.due(list)),
      window.hosther.scheduled.onSent((subject) => {
        setToast(t.scheduledSentToast(subject))
        setTick((x) => x + 1)
      }),
      window.hosther.scheduled.onFailed((subject) => setToast(t.scheduledFailedToast(subject)))
    ]
    return () => offs.forEach((off) => off())
  }, [])

  /** Read once at start and after changes, for the "włączona do …" bar. Quiet on failure. */
  const loadAutoreply = useCallback(async () => {
    const res = await window.hosther.mailbox.getSettings()
    if (res.ok) setAutoreply(res.data.autoreply)
  }, [])
  useEffect(() => {
    let live = true
    void window.hosther.mailbox.getSettings().then((res) => {
      if (live && res.ok) setAutoreply(res.data.autoreply)
    })
    return () => {
      live = false
    }
  }, [])

  async function turnOffAutoreply() {
    if (!autoreply) return
    const res = await window.hosther.mailbox.setAutoreply({ ...autoreply, enabled: false })
    if (res.ok) {
      setAutoreply(res.data.autoreply)
      setToast(t.autoreplyTurnedOff)
    } else if (!endsSession(res.code)) setToast(errorMessages[res.code])
  }

  /** "Napisz ponownie": a reply to the sent message (to its recipients), in the same thread. */
  async function writeAgain(messageId: string) {
    const res = await window.hosther.reminders.followUp(messageId)
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    await startCompose(
      res.data.ref ? { mode: 'reply', ref: res.data.ref } : { mode: 'new', to: res.data.to }
    )
  }

  async function stopReminding(messageId: string, uid: number) {
    const res = await window.hosther.reminders.dismiss(messageId)
    if (res.ok) {
      setToast(t.reminderStopped)
      void openMessage(uid)
    } else if (!endsSession(res.code)) setToast(errorMessages[res.code])
  }

  async function notInvoice(uid: number) {
    const res = await window.hosther.invoices.notInvoice({ folder, uid })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    removeFromList(uid)
    refreshFolders()
    setToast(t.notInvoiceDone)
  }

  async function sendScheduledNow(uid: number) {
    const res = await window.hosther.scheduled.sendNow({ folder, uid })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    removeFromList(uid)
    refreshFolders()
  }

  async function cancelScheduled(uid: number) {
    const res = await window.hosther.scheduled.cancel({ folder, uid })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    removeFromList(uid)
    refreshFolders()
    setToast(t.scheduleCancelled)
  }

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
    const res = await window.hosther.auth.logout()
    if (res.ok && res.data.loggedIn) onSwitched(res.data.email)
    else onLoggedOut()
  }

  /** Shows another mailbox; what is being written is saved to Drafts first. */
  async function switchMailbox(target: string) {
    await leaveComposer()
    const res = await window.hosther.auth.switchAccount(target)
    if (res.ok && res.data.loggedIn) onSwitched(res.data.email)
    else if (!res.ok) endsSession(res.code)
  }

  async function openAddMailbox(prefill?: string) {
    // The new mailbox is shown at once: the message being written is saved first.
    await leaveComposer()
    setAddMailbox({ email: prefill })
  }

  // ---- organizing ---------------------------------------------------------------

  const specialPath = (kind: SpecialFolder) => folders?.find((f) => f.special === kind)?.path
  const folderLabel = (path: string) => folders?.find((f) => f.path === path)?.name ?? path

  /** Unread counts and mailbox usage right after an operation (server events may come later). */
  function refreshFolders() {
    void window.hosther.mail.listFolders().then((res) => {
      if (res.ok) setFolders(res.data)
    })
    void window.hosther.mail.quota().then((res) => {
      if (res.ok) setQuota(res.data)
    })
  }

  /** The message left the current folder: drop it from the list and close it. */
  function removeFromList(uid: number) {
    setList((prev) =>
      prev ? { ...prev, messages: prev.messages.filter((m) => m.uid !== uid) } : prev
    )
    if (selected === uid) {
      openRequest.current++
      setSelected(null)
      setDetail(null)
    }
  }

  function updateInList(uid: number, change: Partial<MessageSummary>) {
    setList((prev) =>
      prev
        ? { ...prev, messages: prev.messages.map((m) => (m.uid === uid ? { ...m, ...change } : m)) }
        : prev
    )
  }

  async function deleteMessage(uid: number) {
    const kind = currentFolder?.special
    if (kind === 'trash' || kind === 'junk') {
      const yes = await ask({
        message: t.confirmDeleteForever,
        confirmLabel: t.deleteForever,
        danger: true
      })
      if (!yes) return
    }
    const res = await window.hosther.mail.remove({ folder, uids: [uid] })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    removeFromList(uid)
    refreshFolders()
    setToast(res.data.permanent ? t.deletedForever : t.movedToTrash)
  }

  async function moveMessage(uid: number, to: string) {
    if (to === folder) return
    const res = await window.hosther.mail.move({ folder, uids: [uid], to })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    removeFromList(uid)
    refreshFolders()
    setToast(t.movedTo(folderLabel(to)))
  }

  async function setFlag(uid: number, flag: 'seen' | 'flagged', value: boolean) {
    const res = await window.hosther.mail.setFlag({ folder, uids: [uid], flag, value })
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    updateInList(uid, flag === 'seen' ? { seen: value } : { flagged: value })
    refreshFolders()
  }

  async function markSpam(uid: number, isSpam: boolean) {
    const to = isSpam ? specialPath('junk') : INBOX
    if (!to) {
      setToast(errorMessages.FOLDER_NOT_FOUND)
      return
    }
    await moveMessage(uid, to)
  }

  async function emptyCurrentFolder() {
    // The folder list may lag behind the server; never show fewer than what is on screen.
    const n = Math.max(currentFolder?.total ?? 0, list?.messages.length ?? 0)
    const yes = await ask({
      message: t.confirmEmpty(folderName, n),
      confirmLabel: t.emptyFolderAction(folderName),
      danger: true
    })
    if (!yes) return
    const res = await window.hosther.mail.emptyFolder(folder)
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    openRequest.current++
    setSelected(null)
    setDetail(null)
    setList({ folder, messages: [], hasMore: false })
    setToast(t.emptied(folderName))
    refreshFolders()
  }

  async function submitFolderDialog(name: string) {
    if (!folderDialog) return
    const res =
      folderDialog.kind === 'create'
        ? await window.hosther.folders.create(folderDialog.parent, name)
        : await window.hosther.folders.rename(folderDialog.folder.path, name)
    if (!res.ok) {
      if (!endsSession(res.code))
        setFolderDialog({ ...folderDialog, error: errorMessages[res.code] })
      return
    }
    setFolders(res.data)
    // The renamed folder has a new path; if it was open, go back to Odebrane.
    if (folderDialog.kind === 'rename' && folderDialog.folder.path === folder) {
      await selectFolder(INBOX)
    }
    setFolderDialog(null)
  }

  async function deleteFolder(f: FolderInfo) {
    const yes = await ask({
      message: t.confirmDeleteFolder(f.name, f.total),
      confirmLabel: t.deleteFolder,
      danger: true
    })
    if (!yes) return
    const res = await window.hosther.folders.remove(f.path)
    if (!res.ok) {
      if (!endsSession(res.code)) setToast(errorMessages[res.code])
      return
    }
    setFolders(res.data)
    if (f.path === folder) await selectFolder(INBOX)
  }

  const currentFolder = folders?.find((f) => f.path === folder)
  const folderName = currentFolder?.name ?? (folder === INBOX ? 'Odebrane' : folder)
  const selectedSummary = list?.messages.find((m) => m.uid === selected)
  const canEmpty = currentFolder?.special === 'trash' || currentFolder?.special === 'junk'

  return (
    <div className="shell">
      <header className="topbar">
        <Logo size={30} />
        <button
          type="button"
          className="primary-inline"
          onClick={() => void startCompose({ mode: 'new' })}
        >
          {t.compose}
        </button>
        <button
          type="button"
          aria-pressed={view === 'contacts'}
          onClick={async () => {
            if (view === 'mail') {
              await leaveComposer()
              setView('contacts')
            } else {
              setView('mail')
            }
          }}
        >
          {view === 'mail' ? t.contacts : t.mail}
        </button>
        <AccountMenu
          email={email}
          accounts={accounts}
          onSwitch={(target) => void switchMailbox(target)}
          onAddMailbox={() => void openAddMailbox()}
          onOpenMailbox={(section) => setShowSettings({ tab: 'mailbox', section })}
          onVacation={() => setShowVacation(true)}
          onMigrate={() => void requestMigration()}
          onLogout={() => void logout()}
        />
        <SupportButton />
        <button type="button" onClick={() => setShowSettings({ tab: 'general', section: null })}>
          {t.settings}
        </button>
      </header>

      <HostherNoticeBars status={hostherStatus} onChange={setHostherStatus} />

      {stats?.surveyDue && stats.consent !== null && surveyReady && (
        <SurveyBanner
          onOpen={() => setShowSurvey(true)}
          onLater={() => void surveyStep('later')}
          onClose={() => void surveyStep('close')}
        />
      )}

      {expiredMailbox && (
        <div className="notice-banner notice-outage mailbox-expired" role="alert">
          <span className="notice-text">{t.mailboxExpired(expiredMailbox)}</span>
          <button
            type="button"
            className="primary-inline"
            onClick={() => {
              const again = expiredMailbox
              setExpiredMailbox(undefined)
              void openAddMailbox(again)
            }}
          >
            {t.loginAgain}
          </button>
          <button
            type="button"
            className="notice-close"
            aria-label={t.noticeClose}
            onClick={() => setExpiredMailbox(undefined)}
          >
            ×
          </button>
        </div>
      )}

      {autoreply && autoreplyActive(autoreply) && (
        <div className="autoreply-banner" role="status">
          <span>
            {autoreply.lastDay
              ? t.autoreplyBarUntil(formatLongDay(`${autoreply.lastDay}T12:00:00`))
              : t.autoreplyBarOn}
          </span>
          <button type="button" className="primary-inline" onClick={() => void turnOffAutoreply()}>
            {t.autoreplyTurnOff}
          </button>
          <button
            type="button"
            onClick={() => setShowSettings({ tab: 'mailbox', section: 'autoreply' })}
          >
            {t.autoreplyChange}
          </button>
        </div>
      )}

      {connection === 'reconnecting' && (
        <div className="connection-banner" role="status">
          {hostherStatus.serverDown ? t.serverDown : t.reconnecting}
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

      {view === 'contacts' ? (
        <ContactsView
          onWrite={(to) => void startCompose({ mode: 'new', to: [to] })}
          onToast={setToast}
          endsSession={endsSession}
        />
      ) : (
        <div className="panes">
          <FolderList
            folders={folders}
            current={folder}
            quota={quota}
            onSpace={spaceAction}
            onSelect={(p) => void selectFolder(p)}
            onDropMessage={(to, uid) => void moveMessage(uid, to)}
            onCreate={(parent) => setFolderDialog({ kind: 'create', parent })}
            onRename={(f) => setFolderDialog({ kind: 'rename', folder: f })}
            onDelete={(f) => void deleteFolder(f)}
          />

          <section className="list-pane">
            <div className="list-header">
              <h1>{folderName}</h1>
              <div className="list-header-actions">
                {canEmpty && (list?.messages.length ?? 0) > 0 && (
                  <button type="button" onClick={() => void emptyCurrentFolder()}>
                    {t.emptyFolderAction(folderName)}
                  </button>
                )}
                <button type="button" onClick={refresh} disabled={refreshing}>
                  {refreshing ? t.refreshing : t.refresh}
                </button>
              </div>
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
            {listError && <ErrorMessage code={listError} />}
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
                onDelete={(uid) => void deleteMessage(uid)}
              />
            )}
          </section>

          {compose ? (
            <ComposeView
              key={compose.init.composeId}
              ref={composeRef}
              init={compose.init}
              existing={compose.existing}
              supportReport={compose.supportReport}
              onClosed={(outcome) => onComposeClosed(compose.init.composeId, outcome)}
              endsSession={endsSession}
            />
          ) : composeError ? (
            <section className="reader">
              <ErrorMessage code={composeError} />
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
                detail &&
                void startCompose({ mode, ref: { folder: detail.folder, uid: detail.uid } })
              }
              flagged={selectedSummary?.flagged ?? false}
              folderKind={currentFolder?.special}
              moveTargets={(folders ?? []).filter((f) => f.path !== folder)}
              onDelete={() => detail && void deleteMessage(detail.uid)}
              onMove={(to) => detail && void moveMessage(detail.uid, to)}
              onMarkUnread={() => detail && void setFlag(detail.uid, 'seen', false)}
              onToggleFlag={() =>
                detail && void setFlag(detail.uid, 'flagged', !(selectedSummary?.flagged ?? false))
              }
              onSpam={(isSpam) => detail && void markSpam(detail.uid, isSpam)}
              onNotInvoice={() => detail && void notInvoice(detail.uid)}
              onSendNow={() => detail && void sendScheduledNow(detail.uid)}
              onCancelSchedule={() => detail && void cancelScheduled(detail.uid)}
              onStopReminding={() =>
                detail?.reminder && void stopReminding(detail.reminder.messageId, detail.uid)
              }
              onTrustSender={async (address) => {
                const res = await window.hosther.settings.trustSender(address)
                if (res.ok) await showImages()
                else if (!endsSession(res.code)) setToast(errorMessages[res.code])
              }}
              onAddSender={async (name, address) => {
                const res = await window.hosther.contacts.addSender(name, address)
                if (res.ok) setToast(res.data.added ? t.addedToContacts : t.alreadyInContacts)
                else if (!endsSession(res.code)) setToast(errorMessages[res.code])
              }}
            />
          )}
        </div>
      )}

      {confirm && (
        <ConfirmDialog
          {...confirm}
          onAnswer={(yes) => {
            confirm.resolve(yes)
            setConfirm(null)
          }}
          onAlt={
            confirm.altLabel
              ? () => {
                  confirm.resolve('alt')
                  setConfirm(null)
                }
              : undefined
          }
        />
      )}

      {folderDialog && (
        <PromptDialog
          key={folderDialog.kind === 'rename' ? folderDialog.folder.path : 'create'}
          title={
            folderDialog.kind === 'create'
              ? folderDialog.parent
                ? t.newSubfolder
                : t.newFolder
              : t.renameFolder
          }
          label={t.folderName}
          initial={folderDialog.kind === 'rename' ? folderDialog.folder.name : ''}
          confirmLabel={folderDialog.kind === 'create' ? t.create : t.rename}
          error={folderDialog.error}
          onSubmit={(name) => void submitFolderDialog(name)}
          onCancel={() => setFolderDialog(null)}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
          {suggestsSupport(toast) && (
            <>
              {' '}
              <SupportButton label={t.supportShort} />
            </>
          )}
        </div>
      )}

      {showSettings && (
        <SettingsDialog
          start={showSettings}
          onSpace={spaceAction}
          onClose={() => {
            setShowSettings(false)
            void loadAutoreply()
          }}
        />
      )}

      {addMailbox && (
        <AddMailboxDialog
          initialEmail={addMailbox.email}
          onAdded={(added) => {
            setAddMailbox(null)
            onSwitched(added)
          }}
          onCancel={() => setAddMailbox(null)}
        />
      )}

      {showCleanup && (
        <CleanupDialog
          onClose={(changed) => {
            setShowCleanup(false)
            if (changed) setTick((n) => n + 1)
          }}
          onToast={setToast}
          endsSession={endsSession}
        />
      )}

      {stats?.consent === null && !consentLater && (
        <StatsConsentDialog onAnswer={(yes) => void answerConsent(yes)} />
      )}

      {showSurvey && (
        <SurveyDialog
          email={email}
          onLater={() => void surveyStep('later')}
          onCancel={() => setShowSurvey(false)}
          onSend={async (input) => {
            const res = await window.hosther.stats.surveyAnswer(input)
            setShowSurvey(false)
            if (res.ok) setStats(res.data)
            setToast(t.surveyThanks)
          }}
        />
      )}

      {showVacation && (
        <VacationDialog
          endsSession={endsSession}
          onCancel={() => setShowVacation(false)}
          onDone={(s) => {
            setShowVacation(false)
            setAutoreply(s.autoreply)
            setToast(t.vacationOnToast(formatLongDay(`${s.autoreply.lastDay ?? ''}T12:00:00`)))
          }}
        />
      )}
    </div>
  )
}
