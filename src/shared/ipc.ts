import type { ErrorCode, Result } from './errors'
import type { FontChoice, TextSize, Theme } from './fonts'

export const IPC = {
  authLogin: 'auth:login',
  authLogout: 'auth:logout',
  authGetSession: 'auth:get-session',
  authAccounts: 'auth:accounts',
  authAddAccount: 'auth:add-account',
  authSwitchAccount: 'auth:switch-account',
  composeSetFrom: 'compose:set-from',
  mailListFolders: 'mail:list-folders',
  mailListMessages: 'mail:list-messages',
  mailOpenMessage: 'mail:open-message',
  mailShowRemoteImages: 'mail:show-remote-images',
  mailSaveAttachment: 'mail:save-attachment',
  mailMove: 'mail:move',
  mailSetFlag: 'mail:set-flag',
  mailDelete: 'mail:delete',
  mailEmptyFolder: 'mail:empty-folder',
  mailQuota: 'mail:quota',
  contactsList: 'contacts:list',
  contactsSave: 'contacts:save',
  contactsRemove: 'contacts:remove',
  contactsAddSender: 'contacts:add-sender',
  contactsSuggest: 'contacts:suggest',
  contactsCheckRecipients: 'contacts:check-recipients',
  groupsSave: 'groups:save',
  groupsRemove: 'groups:remove',
  collectedRemove: 'collected:remove',
  collectedPromote: 'collected:promote',
  folderCreate: 'folder:create',
  folderRename: 'folder:rename',
  folderDelete: 'folder:delete',
  composeStart: 'compose:start',
  composeOpenDraft: 'compose:open-draft',
  composeAddFiles: 'compose:add-files',
  composeAddPaths: 'compose:add-paths',
  composeRemoveAttachment: 'compose:remove-attachment',
  composeAddTemplateFiles: 'compose:add-template-files',
  composeConfirmLink: 'compose:confirm-link',
  filesList: 'files:list',
  filesRemove: 'files:remove',
  evtComposeAttachments: 'evt:compose-attachments',
  composeSaveDraft: 'compose:save-draft',
  composeDiscard: 'compose:discard',
  composeSend: 'compose:send',
  composeListRecovered: 'compose:list-recovered',
  composeRestore: 'compose:restore',
  composeDropRecovered: 'compose:drop-recovered',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsPickImage: 'settings:pick-image',
  settingsPreview: 'settings:preview',
  settingsTextSize: 'settings:text-size',
  settingsTheme: 'settings:theme',
  settingsAddTemplateFiles: 'settings:add-template-files',
  trustedList: 'trusted:list',
  trustedAdd: 'trusted:add',
  trustedRemove: 'trusted:remove',
  mailboxChangePassword: 'mailbox:change-password',
  mailboxGetSettings: 'mailbox:get-settings',
  mailboxSetAutoreply: 'mailbox:set-autoreply',
  mailboxSetForwarding: 'mailbox:set-forwarding',
  mailboxRecoveryStart: 'mailbox:recovery-start',
  mailboxRecoveryConfirm: 'mailbox:recovery-confirm',
  mailboxRecoveryRemove: 'mailbox:recovery-remove',
  authResetStart: 'auth:reset-start',
  authResetFinish: 'auth:reset-finish',
  supportContact: 'support:contact',
  supportMailto: 'support:mailto',
  supportSaveReport: 'support:save-report',
  invoicesAnswerOffer: 'invoices:answer-offer',
  invoicesNotInvoice: 'invoices:not-invoice',
  composeSchedule: 'compose:schedule',
  scheduledSendNow: 'scheduled:send-now',
  scheduledCancel: 'scheduled:cancel',
  remindersFollowUp: 'reminders:follow-up',
  remindersDismiss: 'reminders:dismiss',
  evtRemindersDue: 'evt:reminders-due',
  mailLargest: 'mail:largest',
  composeStorageRequest: 'compose:storage-request',
  composeMigrationRequest: 'compose:migration-request',
  noticesGet: 'notices:get',
  noticesDismiss: 'notices:dismiss',
  noticesOpenLink: 'notices:open-link',
  evtNotices: 'evt:notices',
  statsState: 'stats:state',
  statsSetConsent: 'stats:set-consent',
  statsTrack: 'stats:track',
  surveyLater: 'survey:later',
  surveyClose: 'survey:close',
  surveyAnswer: 'survey:answer',
  // main → renderer events
  evtInvoicesSorted: 'evt:invoices-sorted',
  evtInvoicesFound: 'evt:invoices-found',
  evtScheduledMissed: 'evt:scheduled-missed',
  evtScheduledSent: 'evt:scheduled-sent',
  evtScheduledFailed: 'evt:scheduled-failed',
  evtMailChanged: 'evt:mail-changed',
  evtConnection: 'evt:connection',
  evtSessionExpired: 'evt:session-expired',
  evtAccounts: 'evt:accounts'
} as const

/** Scheme of the internal protocol that serves sanitized message bodies. */
export const MESSAGE_SCHEME = 'hosther-msg'

export interface LoginRequest {
  email: string
  password: string
}

export interface ResetFinishRequest {
  email: string
  /** 6 digits from the message sent to the recovery address */
  code: string
  newPassword: string
}

export type SessionInfo = { loggedIn: true; email: string } | { loggedIn: false }

/** How many mailboxes one person can have in the program (owner's decision, M16). */
export const MAX_ACCOUNTS = 5

/** One mailbox added to the program, for the switcher. */
export interface AccountSummary {
  email: string
  /** Unread messages in its Inbox; null until known */
  unread: number | null
  active: boolean
}

/** The saved password of a mailbox stopped working, so it was logged out. */
export interface SessionExpiredInfo {
  email: string
  /** The mailbox shown now, or null when none is left (back to the login screen) */
  next: string | null
}

export type SpecialFolder = 'inbox' | 'drafts' | 'sent' | 'junk' | 'trash' | 'archive'

export interface FolderInfo {
  /** IMAP path, used as the folder id */
  path: string
  /** Display name (Polish for special folders) */
  name: string
  special?: SpecialFolder
  /** Nesting level for user folders, 0 = top */
  depth: number
  /** False for INBOX and special folders: they cannot be renamed or deleted */
  editable: boolean
  /** True when other folders are nested in this one */
  hasChildren: boolean
  unread: number
  total: number
}

/** How strongly a message looks fake: danger = red warning, warn = be careful. */
export type WarningLevel = 'danger' | 'warn'

/** The "this mail may be fake" warning, with plain reasons (at most three). */
export interface MailWarning {
  level: WarningLevel
  reasons: string[]
}

export interface MessageSummary {
  uid: number
  fromName: string
  fromAddress: string
  subject: string
  /** ISO 8601 */
  date: string
  seen: boolean
  /** Marked as important (\Flagged) */
  flagged: boolean
  /** The sender looks fake (judged from the sender alone) */
  warning: WarningLevel | null
}

export interface ListMessagesRequest {
  folder: string
  /** Load messages older than this UID (for "load older"); omit for the newest page */
  beforeUid?: number
  /** Only messages matching this phrase (sender, recipients, subject, body) */
  query?: string
}

export interface MessagePage {
  folder: string
  messages: MessageSummary[]
  hasMore: boolean
  /** The search phrase these results belong to, if any */
  query?: string
}

export interface MessageRef {
  folder: string
  uid: number
}

export interface Address {
  name: string
  address: string
}

export interface AttachmentInfo {
  id: number
  filename: string
  size: number
}

export interface MessageDetail {
  folder: string
  uid: number
  subject: string
  from: Address | null
  to: Address[]
  cc: Address[]
  /** ISO 8601 */
  date: string
  /** hosther-msg:// URL of the sanitized body, for a sandboxed iframe */
  bodyUrl: string
  /** Number of remote images that were blocked (0 when shown or none) */
  blockedImages: number
  /** The sender is on the "always show images" list */
  senderTrusted: boolean
  /** Signs that the message may be fake, or null */
  warning: MailWarning | null
  /** Filed into "Faktury" by the program (offers "To nie faktura") */
  sortedInvoice: boolean
  /** A message waiting in "Zaplanowane": when it will be sent (ISO 8601) */
  scheduledFor: string | null
  /** A sent message the program watches for a reply: its id and when it will remind (ISO 8601) */
  reminder: { messageId: string; dueAt: string } | null
  attachments: AttachmentInfo[]
  /** Ids of Hosther large-file links in the body (M19), to offer "Usuń plik z serwera" */
  fileLinks: string[]
}

export interface SaveAttachmentRequest extends MessageRef {
  attachmentId: number
}

export type ConnectionState = 'online' | 'reconnecting'

export interface MessagesRef {
  folder: string
  uids: number[]
}

export interface MoveRequest extends MessagesRef {
  to: string
}

export interface SetFlagRequest extends MessagesRef {
  flag: 'seen' | 'flagged'
  value: boolean
}

/** Where deleted messages went: to Trash, or permanently removed (when already in Trash/Spam). */
export interface DeleteResult {
  permanent: boolean
}

export interface Quota {
  /** Bytes used and limit; limit is null when the server reports none */
  used: number
  limit: number | null
}

/** A big message offered for cleanup */
export interface LargeMessage {
  folder: string
  folderName: string
  uid: number
  /** Bytes */
  size: number
  fromName: string
  fromAddress: string
  subject: string
  /** ISO 8601, '' when unknown */
  date: string
}

/** "Posprzątaj największe maile": the largest messages, and Trash and Spam as a whole */
export interface CleanupInfo {
  messages: LargeMessage[]
  trash: { path: string; size: number } | null
  junk: { path: string; size: number } | null
}

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward'

/** A contact in the local address book (vCard-like, with a stable UID for future CardDAV sync). */
export interface Contact {
  id: string
  name: string
  /** 1 to 3 addresses; the first one is the main address */
  emails: string[]
  phone: string
  company: string
  note: string
  groupIds: string[]
}

export interface ContactGroup {
  id: string
  name: string
}

/** An address the user sent mail to, collected automatically. */
export interface CollectedAddress {
  email: string
  count: number
  /** ISO 8601 */
  lastUsed: string
}

export interface AddressBook {
  contacts: Contact[]
  groups: ContactGroup[]
  collected: CollectedAddress[]
  /** Senders whose remote images are always shown (lowercase addresses) */
  trustedSenders: string[]
  /** Addresses mail was received from (lowercase), to catch typos in recipients */
  knownSenders: string[]
}

/** A recipient before sending: known, a probable typo (with the likely address) or new. */
export type RecipientCheck =
  { email: string; status: 'known' | 'new' } | { email: string; status: 'typo'; suggestion: string }

/** One suggestion in a recipient field. A group carries all its members' addresses. */
export type RecipientSuggestion =
  | { kind: 'contact'; id: string; name: string; email: string }
  | { kind: 'collected'; email: string }
  | { kind: 'group'; id: string; name: string; emails: string[] }

export type ComposeStartRequest =
  { mode: 'new'; to?: string[] } | { mode: 'reply' | 'replyAll' | 'forward'; ref: MessageRef }

export interface ComposeFields {
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  /** Editor HTML (the user's text only; signature and quote are kept in the main process) */
  html: string
  /** Append the signature (shown below the editor) to this message */
  includeSignature: boolean
  /** "Przypomnij mi, jeśli nikt nie odpowie": days (one of REMIND_CHOICES), 0 = off */
  remindDays: number
}

/** Days the reply reminder can wait. */
export const REMIND_CHOICES = [1, 3, 7] as const

/**
 * A file too large to attach, sent as a link instead (M19).
 * ask: waiting for the user's yes; uploading / ready / failed (code says why).
 */
export interface LinkState {
  status: 'ask' | 'uploading' | 'ready' | 'failed'
  /** 0..1 while uploading */
  progress: number
  code?: ErrorCode
}

export interface ComposeAttachment {
  id: number
  filename: string
  size: number
  /** Set when the file goes as a link, not inside the message */
  link?: LinkState
}

/** Largest file that can go as a link (owner's decision, M19). */
export const MAX_LINK_FILE_BYTES = 500 * 1024 * 1024
/** How long a link works after sending. */
export const LINK_DAYS = 7

/** A large file of this mailbox on the Hosther server. */
export interface FileLinkInfo {
  id: string
  filename: string
  size: number
  sent: boolean
  /** ISO 8601 */
  expiresAt: string
  downloads: number
}

export interface ComposeInit {
  composeId: string
  mode: ComposeMode
  fields: ComposeFields
  /** hosther-msg:// URL previewing the quoted original, or null */
  quoteUrl: string | null
  /** hosther-msg:// URL previewing the signature, or null when there is none */
  signatureUrl: string | null
  attachments: ComposeAttachment[]
  /** The address the message is sent from */
  from: string
  /** Addresses it can be sent from instead (other mailboxes); empty when fixed, e.g. replies */
  fromChoices: string[]
  /** Writing font for the editor (CSS font-family) and size in px */
  fontFamily: string
  fontSize: number
}

export interface SaveDraftRequest {
  composeId: string
  fields: ComposeFields
  /** Sync to the server now (e.g. when closing), instead of at most every 30 s */
  force: boolean
}

export interface DraftSaveResult {
  /** ISO 8601 */
  savedAt: string
  onServer: boolean
}

export interface SendRequest {
  composeId: string
  fields: ComposeFields
}

export interface SendResult {
  savedToSent: boolean
}

export interface RecoveredDraft {
  backupId: string
  subject: string
  /** ISO 8601 */
  savedAt: string
}

/** A file kept with a template (the program keeps its own copy). */
export interface TemplateFile {
  id: string
  filename: string
  size: number
}

export interface ReplyTemplate {
  id: string
  name: string
  html: string
  /** Put into an empty subject field when the template is inserted; '' = none */
  subject: string
  files: TemplateFile[]
}

export interface Settings {
  senderName: string
  signatureHtml: string
  /** simple: edited in the small editor; html: pasted HTML code (e.g. a designed footer) */
  signatureMode: 'simple' | 'html'
  fontFamily: FontChoice
  fontSize: number
  textSize: TextSize
  theme: Theme
  templates: ReplyTemplate[]
  /** Move incoming invoices to the "Faktury" folder */
  sortInvoices: boolean
}

/** Upper limit for a whole outgoing message, attachments included (after encoding). */
export const MAX_SEND_BYTES = 25 * 1024 * 1024

/** Automatic reply (out of office). */
export interface Autoreply {
  enabled: boolean
  text: string
  /** Last day replies are sent (YYYY-MM-DD), or null for no end */
  lastDay: string | null
}

export interface MailboxSettings {
  autoreply: Autoreply
  /** Addresses that get a copy of every message; empty = no forwarding */
  forwarding: string[]
  /** Recovery address for "Nie pamiętam hasła" (M10), or null */
  recovery: string | null
}

/** Answer to "Nie pamiętam hasła": where the code went, when this computer knows it. */
export interface ResetStart {
  /** Masked recovery address remembered on this computer (e.g. j***@gmail.com), or null */
  hint: string | null
}

export const MAX_FORWARDS = 5
export const MAX_AUTOREPLY = 4000

/** Hosther support: the address behind every "Napisz do supportu Hosther" button. */
export const SUPPORT_EMAIL = 'biuro@hosther.pl'

/**
 * compose: the mailbox works, so a message to support opens in our composer with the
 * report attached. offline: not logged in, or the mailbox cannot send right now.
 */
export type SupportStart =
  | { mode: 'compose'; init: ComposeInit; report: string }
  | { mode: 'offline'; reason: 'notLoggedIn' | 'mailboxUnavailable'; report: string }

/** The API exposed to the renderer as `window.hosther`. */
/** A scheduled message whose time came while the program was not running. */
export interface ScheduledInfo {
  folder: string
  uid: number
  subject: string
  to: string[]
  /** ISO 8601 */
  sendAt: string
}

/** Kind of a message from Hosther: outage, planned work, news, offer */
export type NoticeKind = 'outage' | 'maintenance' | 'news' | 'offer'

/** A message from Hosther (the notice file on GitHub). */
export interface HostherNotice {
  id: string
  kind: NoticeKind
  text: string
  /** "Więcej" opens a page on hosther.pl */
  hasLink: boolean
  /** ISO 8601 */
  until: string | null
}

export interface HostherStatus {
  notices: HostherNotice[]
  /** The mail server does not answer although the internet works */
  serverDown: boolean
}

/** A sent message nobody answered in time. */
export interface DueReminder {
  messageId: string
  subject: string
  to: string[]
  /** ISO 8601 */
  sentAt: string
}

/** Where to write again: the sent copy to reply to, or (when it is gone) just the recipients. */
export interface FollowUp {
  ref: MessageRef | null
  to: string[]
}

export interface ScheduleRequest {
  composeId: string
  fields: ComposeFields
  /** ISO 8601 */
  sendAt: string
}

/** Feature counters of the weekly statistics (keys known to the backend's page). */
export const STATS_FEATURES = [
  'send',
  'reply',
  'forward',
  'attachment',
  'sendLater',
  'template',
  'search',
  'vacation',
  'forwarding',
  'changePassword',
  'cleanup',
  'buySpace',
  'invoices',
  'replyReminder',
  'showImages',
  'signatureWizard',
  'addMailbox',
  'switchMailbox',
  'support',
  'migration',
  'recoveryAddress',
  'passwordReset',
  'fileLink',
  'removeFileLink'
] as const
export type StatsFeature = (typeof STATS_FEATURES)[number]

/** Counters the window reports itself (the rest are counted in the main process). */
export const RENDERER_FEATURES = ['template', 'signatureWizard'] as const
export type RendererFeature = (typeof RENDERER_FEATURES)[number]

export interface StatsState {
  /** null: the consent question was not answered yet */
  consent: boolean | null
  /** Time to offer the survey */
  surveyDue: boolean
}

export interface SurveyInput {
  /** 0–10 */
  score: number
  comment: string
  /** "Możecie się ze mną skontaktować": attach the shown mailbox's address */
  contact: boolean
}

export interface HostherApi {
  auth: {
    login(req: LoginRequest): Promise<Result<SessionInfo>>
    logout(): Promise<Result<SessionInfo>>
    getSession(): Promise<Result<SessionInfo>>
    /** Every mailbox added to the program, for the switcher */
    accounts(): Promise<Result<AccountSummary[]>>
    /** "Dodaj skrzynkę": logs in to one more mailbox and shows it */
    addAccount(req: LoginRequest): Promise<Result<SessionInfo>>
    switchAccount(email: string): Promise<Result<SessionInfo>>
    onAccounts(cb: (list: AccountSummary[]) => void): () => void
    /** "Nie pamiętam hasła": sends a code to the mailbox's recovery address, if it has one */
    resetStart(email: string): Promise<Result<ResetStart>>
    /** Sets the new password with the code, then logs in with it */
    resetFinish(req: ResetFinishRequest): Promise<Result<SessionInfo>>
  }
  mail: {
    listFolders(): Promise<Result<FolderInfo[]>>
    listMessages(req: ListMessagesRequest): Promise<Result<MessagePage>>
    openMessage(ref: MessageRef): Promise<Result<MessageDetail>>
    showRemoteImages(ref: MessageRef): Promise<Result<MessageDetail>>
    saveAttachment(req: SaveAttachmentRequest): Promise<Result<{ saved: boolean }>>
    move(req: MoveRequest): Promise<Result<null>>
    setFlag(req: SetFlagRequest): Promise<Result<null>>
    /** To Trash; permanently when the folder is Trash or Spam */
    remove(ref: MessagesRef): Promise<Result<DeleteResult>>
    /** Permanently removes everything in Trash or Spam */
    emptyFolder(folder: string): Promise<Result<null>>
    quota(): Promise<Result<Quota | null>>
    /** The largest messages in all folders (read-only, may take a few seconds) */
    largest(): Promise<Result<CleanupInfo>>
    /** Returns an unsubscribe function */
    onChanged(cb: (folder: string) => void): () => void
    onConnection(cb: (state: ConnectionState) => void): () => void
    onSessionExpired(cb: (info: SessionExpiredInfo) => void): () => void
  }
  compose: {
    start(req: ComposeStartRequest): Promise<Result<ComposeInit>>
    /** "Dokup miejsce": a ready request to Hosther with the suggested extra space; the user decides to send */
    storageRequest(): Promise<Result<ComposeInit>>
    /** M17: a ready request to Hosther to move old mail here; the user fills it in and sends */
    migrationRequest(): Promise<Result<ComposeInit>>
    openDraft(ref: MessageRef): Promise<Result<ComposeInit>>
    /** "Od:": sends the message from another mailbox of the program */
    setFrom(composeId: string, email: string): Promise<Result<ComposeInit>>
    /** Opens the system file picker */
    addFiles(composeId: string): Promise<Result<ComposeAttachment[]>>
    /** Files dropped onto the composer */
    addDroppedFiles(composeId: string, files: File[]): Promise<Result<ComposeAttachment[]>>
    removeAttachment(composeId: string, id: number): Promise<Result<ComposeAttachment[]>>
    /** "Wyślij jako link": starts (or retries) uploading a file too large to attach */
    confirmLink(composeId: string, id: number): Promise<Result<ComposeAttachment[]>>
    /** Upload progress and results of link files */
    onAttachments(
      cb: (change: { composeId: string; attachments: ComposeAttachment[] }) => void
    ): () => void
    /** Attaches the files kept with a template */
    addTemplateFiles(composeId: string, templateId: string): Promise<Result<ComposeAttachment[]>>
    saveDraft(req: SaveDraftRequest): Promise<Result<DraftSaveResult>>
    discard(composeId: string): Promise<Result<null>>
    send(req: SendRequest): Promise<Result<SendResult>>
    /** "Wyślij później": stores the message in "Zaplanowane" */
    schedule(req: ScheduleRequest): Promise<Result<{ sendAt: string }>>
    listRecovered(): Promise<Result<RecoveredDraft[]>>
    restore(backupId: string): Promise<Result<ComposeInit>>
    dropRecovered(backupId: string): Promise<Result<null>>
  }
  invoices: {
    /** The one-time offer: move older invoices from Inbox, or leave them */
    answerOffer(moveOld: boolean): Promise<Result<{ moved: number }>>
    /** "To nie faktura": back to Inbox; the sender is not sorted again */
    notInvoice(ref: MessageRef): Promise<Result<null>>
    onSorted(cb: (count: number) => void): () => void
    onFound(cb: (count: number) => void): () => void
  }
  scheduled: {
    sendNow(ref: MessageRef): Promise<Result<null>>
    /** Cancels sending: the message goes to Drafts for editing */
    cancel(ref: MessageRef): Promise<Result<null>>
    onMissed(cb: (list: ScheduledInfo[]) => void): () => void
    onSent(cb: (subject: string) => void): () => void
    onFailed(cb: (subject: string) => void): () => void
  }
  reminders: {
    /** "Napisz ponownie": stops watching and finds the sent message to reply to */
    followUp(messageId: string): Promise<Result<FollowUp>>
    /** "Nie przypominaj": stops watching */
    dismiss(messageId: string): Promise<Result<null>>
    onDue(cb: (list: DueReminder[]) => void): () => void
  }
  settings: {
    get(): Promise<Result<Settings>>
    set(settings: Settings): Promise<Result<Settings>>
    /** Opens a file picker and keeps copies of the chosen files for a template */
    addTemplateFiles(): Promise<Result<TemplateFile[]>>
    /** Opens a file picker for a signature image; returns a data: URL (max ~300 KB) or null */
    pickImage(): Promise<Result<string | null>>
    /** hosther-msg:// URL showing sanitized HTML (signature preview), with the writing font */
    previewHtml(html: string, fontFamily: FontChoice, fontSize: number): Promise<Result<string>>
    /** Applies the text size to the window */
    applyTextSize(size: TextSize): Promise<Result<null>>
    /** Switches the whole app (also the login screen next time) to this theme */
    applyTheme(theme: Theme): Promise<Result<null>>
    trustedSenders(): Promise<Result<string[]>>
    trustSender(email: string): Promise<Result<string[]>>
    untrustSender(email: string): Promise<Result<string[]>>
  }
  contacts: {
    list(): Promise<Result<AddressBook>>
    /** Creates (id '') or updates a contact */
    save(contact: Contact): Promise<Result<AddressBook>>
    remove(id: string): Promise<Result<AddressBook>>
    /** Adds a message sender; returns the existing contact if the address is known */
    addSender(name: string, email: string): Promise<Result<{ added: boolean }>>
    suggest(query: string): Promise<Result<RecipientSuggestion[]>>
    /** Flags probable typos and new addresses among recipients */
    checkRecipients(emails: string[]): Promise<Result<RecipientCheck[]>>
    saveGroup(group: ContactGroup): Promise<Result<AddressBook>>
    removeGroup(id: string): Promise<Result<AddressBook>>
    removeCollected(email: string): Promise<Result<AddressBook>>
    /** Turns a collected address into a contact */
    promoteCollected(email: string): Promise<Result<AddressBook>>
  }
  folders: {
    /** parent: path of the parent folder, or null for a top-level folder */
    create(parent: string | null, name: string): Promise<Result<FolderInfo[]>>
    rename(path: string, name: string): Promise<Result<FolderInfo[]>>
    /** Moves the folder's messages to Trash, then removes the folder */
    remove(path: string): Promise<Result<FolderInfo[]>>
  }
  /** Large files of the shown mailbox on the Hosther server (M19) */
  files: {
    list(): Promise<Result<FileLinkInfo[]>>
    /** Removes the file: its link stops working at once */
    remove(id: string): Promise<Result<null>>
  }
  mailbox: {
    /** Changes the mailbox password through the Hosther backend; the app keeps working */
    changePassword(currentPassword: string, newPassword: string): Promise<Result<null>>
    /** Autoresponder and forwarding as set in Plesk */
    getSettings(): Promise<Result<MailboxSettings>>
    setAutoreply(autoreply: Autoreply): Promise<Result<MailboxSettings>>
    /** Needs the password typed again (forwarding can quietly copy all mail elsewhere) */
    setForwarding(addresses: string[], password: string): Promise<Result<MailboxSettings>>
    /** Sends a code to the new recovery address (password typed again) */
    recoveryStart(address: string, password: string): Promise<Result<null>>
    /** Saves the recovery address once its code is typed back */
    recoveryConfirm(code: string): Promise<Result<{ recovery: string }>>
    recoveryRemove(password: string): Promise<Result<null>>
  }
  support: {
    /** Builds the diagnostics report (with live checks, up to ~10 s) and starts a message */
    contact(typedEmail?: string): Promise<Result<SupportStart>>
    /** Opens the system mail program with a short summary (no attachment possible) */
    openMailto(): Promise<Result<null>>
    /** Saves the last report to a file chosen by the user */
    saveReport(): Promise<Result<{ saved: boolean }>>
  }
  notices: {
    get(): Promise<Result<HostherStatus>>
    /** Closes a notice for good (it comes back only when its text changes) */
    dismiss(id: string): Promise<Result<HostherStatus>>
    /** Opens the notice's page on hosther.pl in the browser */
    openLink(id: string): Promise<Result<null>>
    onChange(cb: (status: HostherStatus) => void): () => void
  }
  stats: {
    state(): Promise<Result<StatsState>>
    setConsent(yes: boolean): Promise<Result<StatsState>>
    track(feature: RendererFeature): Promise<Result<null>>
    surveyLater(): Promise<Result<StatsState>>
    surveyClose(): Promise<Result<StatsState>>
    surveyAnswer(input: SurveyInput): Promise<Result<StatsState>>
  }
}
