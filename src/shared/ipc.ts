import type { Result } from './errors'

export const IPC = {
  authLogin: 'auth:login',
  authLogout: 'auth:logout',
  authGetSession: 'auth:get-session',
  mailListInbox: 'mail:list-inbox',
  supportContact: 'support:contact'
} as const

export interface LoginRequest {
  email: string
  password: string
}

export type SessionInfo = { loggedIn: true; email: string } | { loggedIn: false }

export interface MessageSummary {
  uid: number
  fromName: string
  fromAddress: string
  subject: string
  /** ISO 8601 */
  date: string
  seen: boolean
}

/** The API exposed to the renderer as `window.hosther`. */
export interface HostherApi {
  auth: {
    login(req: LoginRequest): Promise<Result<SessionInfo>>
    logout(): Promise<Result<SessionInfo>>
    getSession(): Promise<Result<SessionInfo>>
  }
  mail: {
    listInbox(): Promise<Result<MessageSummary[]>>
  }
  support: {
    contact(): Promise<Result<null>>
  }
}
