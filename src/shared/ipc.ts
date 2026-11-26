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
}

export interface MessagePage {
  folder: string
  messages: MessageSummary[]
  hasMore: boolean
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
  support: {
    contact(): Promise<Result<null>>
  }
}
