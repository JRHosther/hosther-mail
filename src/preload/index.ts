import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type AccountSummary,
  type ConnectionState,
  type HostherApi,
  type DueReminder,
  type HostherStatus,
  type ScheduledInfo,
  type SessionExpiredInfo
} from '@shared/ipc'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Narrow, typed bridge. The renderer never gets ipcRenderer itself.
const api: HostherApi = {
  auth: {
    login: (req) => ipcRenderer.invoke(IPC.authLogin, req),
    logout: () => ipcRenderer.invoke(IPC.authLogout),
    getSession: () => ipcRenderer.invoke(IPC.authGetSession),
    accounts: () => ipcRenderer.invoke(IPC.authAccounts),
    addAccount: (req) => ipcRenderer.invoke(IPC.authAddAccount, req),
    switchAccount: (email) => ipcRenderer.invoke(IPC.authSwitchAccount, email),
    onAccounts: (cb) => subscribe<AccountSummary[]>(IPC.evtAccounts, cb),
    resetStart: (email) => ipcRenderer.invoke(IPC.authResetStart, email),
    resetFinish: (req) => ipcRenderer.invoke(IPC.authResetFinish, req)
  },
  mail: {
    listFolders: () => ipcRenderer.invoke(IPC.mailListFolders),
    listMessages: (req) => ipcRenderer.invoke(IPC.mailListMessages, req),
    openMessage: (ref) => ipcRenderer.invoke(IPC.mailOpenMessage, ref),
    showRemoteImages: (ref) => ipcRenderer.invoke(IPC.mailShowRemoteImages, ref),
    saveAttachment: (req) => ipcRenderer.invoke(IPC.mailSaveAttachment, req),
    move: (req) => ipcRenderer.invoke(IPC.mailMove, req),
    setFlag: (req) => ipcRenderer.invoke(IPC.mailSetFlag, req),
    remove: (ref) => ipcRenderer.invoke(IPC.mailDelete, ref),
    emptyFolder: (folder) => ipcRenderer.invoke(IPC.mailEmptyFolder, folder),
    quota: () => ipcRenderer.invoke(IPC.mailQuota),
    largest: () => ipcRenderer.invoke(IPC.mailLargest),
    onChanged: (cb) => subscribe<string>(IPC.evtMailChanged, cb),
    onConnection: (cb) => subscribe<ConnectionState>(IPC.evtConnection, cb),
    onSessionExpired: (cb) => subscribe<SessionExpiredInfo>(IPC.evtSessionExpired, cb)
  },
  compose: {
    start: (req) => ipcRenderer.invoke(IPC.composeStart, req),
    storageRequest: () => ipcRenderer.invoke(IPC.composeStorageRequest),
    migrationRequest: () => ipcRenderer.invoke(IPC.composeMigrationRequest),
    openDraft: (ref) => ipcRenderer.invoke(IPC.composeOpenDraft, ref),
    setFrom: (composeId, email) => ipcRenderer.invoke(IPC.composeSetFrom, { composeId, email }),
    addFiles: (composeId) => ipcRenderer.invoke(IPC.composeAddFiles, composeId),
    // Dropped files: only their paths cross the bridge, the main process reads them.
    addDroppedFiles: (composeId, files) =>
      ipcRenderer.invoke(IPC.composeAddPaths, {
        composeId,
        paths: files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)
      }),
    removeAttachment: (composeId, id) =>
      ipcRenderer.invoke(IPC.composeRemoveAttachment, { composeId, id }),
    confirmLink: (composeId, id) => ipcRenderer.invoke(IPC.composeConfirmLink, { composeId, id }),
    onAttachments: (cb) => subscribe(IPC.evtComposeAttachments, cb),
    addTemplateFiles: (composeId, templateId) =>
      ipcRenderer.invoke(IPC.composeAddTemplateFiles, { composeId, templateId }),
    saveDraft: (req) => ipcRenderer.invoke(IPC.composeSaveDraft, req),
    discard: (composeId) => ipcRenderer.invoke(IPC.composeDiscard, composeId),
    send: (req) => ipcRenderer.invoke(IPC.composeSend, req),
    schedule: (req) => ipcRenderer.invoke(IPC.composeSchedule, req),
    listRecovered: () => ipcRenderer.invoke(IPC.composeListRecovered),
    restore: (backupId) => ipcRenderer.invoke(IPC.composeRestore, backupId),
    dropRecovered: (backupId) => ipcRenderer.invoke(IPC.composeDropRecovered, backupId)
  },
  invoices: {
    answerOffer: (moveOld) => ipcRenderer.invoke(IPC.invoicesAnswerOffer, moveOld),
    notInvoice: (ref) => ipcRenderer.invoke(IPC.invoicesNotInvoice, ref),
    onSorted: (cb) => subscribe<number>(IPC.evtInvoicesSorted, cb),
    onFound: (cb) => subscribe<number>(IPC.evtInvoicesFound, cb)
  },
  scheduled: {
    sendNow: (ref) => ipcRenderer.invoke(IPC.scheduledSendNow, ref),
    cancel: (ref) => ipcRenderer.invoke(IPC.scheduledCancel, ref),
    onMissed: (cb) => subscribe<ScheduledInfo[]>(IPC.evtScheduledMissed, cb),
    onSent: (cb) => subscribe<string>(IPC.evtScheduledSent, cb),
    onFailed: (cb) => subscribe<string>(IPC.evtScheduledFailed, cb)
  },
  reminders: {
    followUp: (messageId) => ipcRenderer.invoke(IPC.remindersFollowUp, messageId),
    dismiss: (messageId) => ipcRenderer.invoke(IPC.remindersDismiss, messageId),
    onDue: (cb) => subscribe<DueReminder[]>(IPC.evtRemindersDue, cb)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    set: (settings) => ipcRenderer.invoke(IPC.settingsSet, settings),
    addTemplateFiles: () => ipcRenderer.invoke(IPC.settingsAddTemplateFiles),
    pickImage: () => ipcRenderer.invoke(IPC.settingsPickImage),
    previewHtml: (html, fontFamily, fontSize) =>
      ipcRenderer.invoke(IPC.settingsPreview, { html, fontFamily, fontSize }),
    applyTextSize: (size) => ipcRenderer.invoke(IPC.settingsTextSize, size),
    applyTheme: (theme) => ipcRenderer.invoke(IPC.settingsTheme, theme),
    trustedSenders: () => ipcRenderer.invoke(IPC.trustedList),
    trustSender: (email) => ipcRenderer.invoke(IPC.trustedAdd, email),
    untrustSender: (email) => ipcRenderer.invoke(IPC.trustedRemove, email)
  },
  contacts: {
    list: () => ipcRenderer.invoke(IPC.contactsList),
    save: (contact) => ipcRenderer.invoke(IPC.contactsSave, contact),
    remove: (id) => ipcRenderer.invoke(IPC.contactsRemove, id),
    addSender: (name, email) => ipcRenderer.invoke(IPC.contactsAddSender, { name, email }),
    suggest: (query) => ipcRenderer.invoke(IPC.contactsSuggest, query),
    checkRecipients: (emails) => ipcRenderer.invoke(IPC.contactsCheckRecipients, emails),
    saveGroup: (group) => ipcRenderer.invoke(IPC.groupsSave, group),
    removeGroup: (id) => ipcRenderer.invoke(IPC.groupsRemove, id),
    removeCollected: (email) => ipcRenderer.invoke(IPC.collectedRemove, email),
    promoteCollected: (email) => ipcRenderer.invoke(IPC.collectedPromote, email)
  },
  folders: {
    create: (parent, name) => ipcRenderer.invoke(IPC.folderCreate, { parent, name }),
    rename: (path, name) => ipcRenderer.invoke(IPC.folderRename, { path, name }),
    remove: (path) => ipcRenderer.invoke(IPC.folderDelete, path)
  },
  files: {
    list: () => ipcRenderer.invoke(IPC.filesList),
    remove: (id) => ipcRenderer.invoke(IPC.filesRemove, id)
  },
  mailbox: {
    changePassword: (currentPassword, newPassword) =>
      ipcRenderer.invoke(IPC.mailboxChangePassword, { currentPassword, newPassword }),
    getSettings: () => ipcRenderer.invoke(IPC.mailboxGetSettings),
    setAutoreply: (autoreply) => ipcRenderer.invoke(IPC.mailboxSetAutoreply, autoreply),
    setForwarding: (addresses, password) =>
      ipcRenderer.invoke(IPC.mailboxSetForwarding, { addresses, password }),
    recoveryStart: (address, password) =>
      ipcRenderer.invoke(IPC.mailboxRecoveryStart, { address, password }),
    recoveryConfirm: (code) => ipcRenderer.invoke(IPC.mailboxRecoveryConfirm, code),
    recoveryRemove: (password) => ipcRenderer.invoke(IPC.mailboxRecoveryRemove, { password })
  },
  support: {
    contact: (typedEmail) => ipcRenderer.invoke(IPC.supportContact, typedEmail ?? null),
    openMailto: () => ipcRenderer.invoke(IPC.supportMailto),
    saveReport: () => ipcRenderer.invoke(IPC.supportSaveReport)
  },
  notices: {
    get: () => ipcRenderer.invoke(IPC.noticesGet),
    dismiss: (id) => ipcRenderer.invoke(IPC.noticesDismiss, id),
    openLink: (id) => ipcRenderer.invoke(IPC.noticesOpenLink, id),
    onChange: (cb) => subscribe<HostherStatus>(IPC.evtNotices, cb)
  },
  stats: {
    state: () => ipcRenderer.invoke(IPC.statsState),
    setConsent: (yes) => ipcRenderer.invoke(IPC.statsSetConsent, yes),
    track: (feature) => ipcRenderer.invoke(IPC.statsTrack, feature),
    surveyLater: () => ipcRenderer.invoke(IPC.surveyLater),
    surveyClose: () => ipcRenderer.invoke(IPC.surveyClose),
    surveyAnswer: (input) => ipcRenderer.invoke(IPC.surveyAnswer, input)
  }
}

contextBridge.exposeInMainWorld('hosther', api)
