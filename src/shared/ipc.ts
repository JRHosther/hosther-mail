import type { Result } from './errors'

export const IPC = {
  authLogin: 'auth:login',
  authLogout: 'auth:logout',
  authGetSession: 'auth:get-session',
  mailListFolders: 'mail:list-folders',
  mailListMessages: 'mail:list-messages',
  mailOpenMessage: 'mail:open-message',
  mailShowRemoteImages: 'mail:show-remote-images',
  mailSaveAttachment: 'mail:save-attachment',
  composeStart: 'compose:start',
  composeOpenDraft: 'compose:open-draft',
  composeAddFiles: 'compose:add-files',
  composeAddPaths: 'compose:add-paths',
  composeRemoveAttachment: 'compose:remove-attachment',
  composeSaveDraft: 'compose:save-draft',
  composeDiscard: 'compose:discard',
  composeSend: 'compose:send',
  composeListRecovered: 'compose:list-recovered',
  composeRestore: 'compose:restore',
  composeDropRecovered: 'compose:drop-recovered',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  supportContact: 'support:contact',
  // main → renderer events
  evtMailChanged: 'evt:mail-changed',
  evtConnection: 'evt:connection',
  evtSessionExpired: 'evt:session-expired'
} as const

/** Scheme of the internal protocol that serves sanitized message bodies. */
export const MESSAGE_SCHEME = 'hosther-msg'

export interface LoginRequest {
  email: string
  password: string
}

export type SessionInfo = { loggedIn: true; email: string } | { loggedIn: false }

export type SpecialFolder = 'inbox' | 'drafts' | 'sent' | 'junk' | 'trash' | 'archive'

export interface FolderInfo {
  /** IMAP path, used as the folder id */
  path: string
  /** Display name (Polish for special folders) */
  name: string
  special?: SpecialFolder
  /** Nesting level for user folders, 0 = top */
  depth: number
  unread: number
  total: number
}

export interface MessageSummary {
  uid: number
  fromName: string
  fromAddress: string
  subject: string
  /** ISO 8601 */
  date: string
  seen: boolean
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
  attachments: AttachmentInfo[]
}

export interface SaveAttachmentRequest extends MessageRef {
  attachmentId: number
}

export type ConnectionState = 'online' | 'reconnecting'

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward'

export type ComposeStartRequest =
  { mode: 'new' } | { mode: 'reply' | 'replyAll' | 'forward'; ref: MessageRef }

export interface ComposeFields {
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  /** Editor HTML (the user's text only; the quoted original is kept in the main process) */
  html: string
}

export interface ComposeAttachment {
  id: number
  filename: string
  size: number
}

export interface ComposeInit {
  composeId: string
  mode: ComposeMode
  fields: ComposeFields
  /** hosther-msg:// URL previewing the quoted original, or null */
  quoteUrl: string | null
  attachments: ComposeAttachment[]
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

export interface Settings {
  senderName: string
  signatureHtml: string
}

/** Upper limit for a whole outgoing message, attachments included (after encoding). */
export const MAX_SEND_BYTES = 25 * 1024 * 1024

/** The API exposed to the renderer as `window.hosther`. */
export interface HostherApi {
  auth: {
    login(req: LoginRequest): Promise<Result<SessionInfo>>
    logout(): Promise<Result<SessionInfo>>
    getSession(): Promise<Result<SessionInfo>>
  }
  mail: {
    listFolders(): Promise<Result<FolderInfo[]>>
    listMessages(req: ListMessagesRequest): Promise<Result<MessagePage>>
    openMessage(ref: MessageRef): Promise<Result<MessageDetail>>
    showRemoteImages(ref: MessageRef): Promise<Result<MessageDetail>>
    saveAttachment(req: SaveAttachmentRequest): Promise<Result<{ saved: boolean }>>
    /** Returns an unsubscribe function */
    onChanged(cb: (folder: string) => void): () => void
    onConnection(cb: (state: ConnectionState) => void): () => void
    onSessionExpired(cb: () => void): () => void
  }
  compose: {
    start(req: ComposeStartRequest): Promise<Result<ComposeInit>>
    openDraft(ref: MessageRef): Promise<Result<ComposeInit>>
    /** Opens the system file picker */
    addFiles(composeId: string): Promise<Result<ComposeAttachment[]>>
    /** Files dropped onto the composer */
    addDroppedFiles(composeId: string, files: File[]): Promise<Result<ComposeAttachment[]>>
    removeAttachment(composeId: string, id: number): Promise<Result<ComposeAttachment[]>>
    saveDraft(req: SaveDraftRequest): Promise<Result<DraftSaveResult>>
    discard(composeId: string): Promise<Result<null>>
    send(req: SendRequest): Promise<Result<SendResult>>
    listRecovered(): Promise<Result<RecoveredDraft[]>>
    restore(backupId: string): Promise<Result<ComposeInit>>
    dropRecovered(backupId: string): Promise<Result<null>>
  }
  settings: {
    get(): Promise<Result<Settings>>
    set(settings: Settings): Promise<Result<Settings>>
  }
  support: {
    contact(): Promise<Result<null>>
  }
}
