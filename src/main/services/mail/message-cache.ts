import { randomBytes } from 'node:crypto'
import type { ParsedMail } from 'mailparser'
import { MESSAGE_SCHEME } from '@shared/ipc'
import type { AuthSummary } from './phishing'
import { sanitizeEmailHtml } from './sanitize'

export interface Render {
  token: string
  html: string
  allowRemoteImages: boolean
  blockedImages: number
  links: { href: string; text: string }[]
}

const MAX_PARSED = 5
const MAX_RENDERS = 20

/** Small in-memory LRU caches: parsed messages and sanitized renders served to frames. */
export class MessageCache {
  private parsed = new Map<string, ParsedMail>()
  private renders = new Map<string, Render>()
  private auth = new Map<string, AuthSummary>()
  /** Messages the program filed itself (e.g. invoices), for "To nie faktura" */
  private sorted = new Set<string>()

  private key(folder: string, uid: number): string {
    return `${folder}\u0000${uid}`
  }

  getParsed(folder: string, uid: number): ParsedMail | undefined {
    const k = this.key(folder, uid)
    const hit = this.parsed.get(k)
    if (hit) {
      this.parsed.delete(k)
      this.parsed.set(k, hit)
    }
    return hit
  }

  putParsed(folder: string, uid: number, mail: ParsedMail): void {
    const k = this.key(folder, uid)
    this.parsed.delete(k)
    this.parsed.set(k, mail)
    while (this.parsed.size > MAX_PARSED) {
      const oldest = this.parsed.keys().next().value
      if (oldest === undefined) break
      this.parsed.delete(oldest)
    }
  }

  markSorted(folder: string, uid: number, sorted: boolean): void {
    const k = this.key(folder, uid)
    if (sorted) this.sorted.add(k)
    else this.sorted.delete(k)
  }

  isSorted(folder: string, uid: number): boolean {
    return this.sorted.has(this.key(folder, uid))
  }

  /** Sender authentication (DKIM/SPF/DMARC) of a downloaded message. */
  getAuth(folder: string, uid: number): AuthSummary | undefined {
    return this.auth.get(this.key(folder, uid))
  }

  putAuth(folder: string, uid: number, auth: AuthSummary): void {
    this.auth.set(this.key(folder, uid), auth)
    while (this.auth.size > MAX_RENDERS) {
      const oldest = this.auth.keys().next().value
      if (oldest === undefined) break
      this.auth.delete(oldest)
    }
  }

  /** Sanitizes a parsed message and registers it under a fresh unguessable token. */
  render(mail: ParsedMail, allowRemoteImages: boolean): Promise<Render> {
    return this.renderHtml(mail.html || mail.textAsHtml || '', allowRemoteImages)
  }

  /** Same as render(), for HTML that is not a whole message (e.g. a quote preview). */
  async renderHtml(source: string, allowRemoteImages: boolean): Promise<Render> {
    const token = randomBytes(16).toString('hex')
    const out = await sanitizeEmailHtml(source, {
      allowRemoteImages,
      linkUrl: (i) => `${MESSAGE_SCHEME}://link/${token}/${i}`
    })
    const render: Render = { token, allowRemoteImages, ...out }
    this.renders.set(token, render)
    while (this.renders.size > MAX_RENDERS) {
      const oldest = this.renders.keys().next().value
      if (oldest === undefined) break
      this.renders.delete(oldest)
    }
    return render
  }

  getRender(token: string): Render | undefined {
    return this.renders.get(token)
  }

  clear(): void {
    this.parsed.clear()
    this.renders.clear()
    this.sorted.clear()
  }
}
