// Large files sent as links (M19): the upload to the Hosther server and telling it when the
// message went out (the link then works 7 days from that moment).
import { open, readFile, writeFile } from 'node:fs/promises'
import type { ErrorCode, Result } from '@shared/errors'
import type { HostherApiClient } from '../hosther-api/client'
import { logger } from '../diagnostics/logger'

export interface Credentials {
  email: string
  password: string
}

export interface UploadedLink {
  id: string
  url: string
}

/** Broken connections are retried this many times in a row before giving up. */
const MAX_FAILURES = 8

const LINK_CODES: ErrorCode[] = [
  'LINK_FILE_TOO_LARGE',
  'LINK_MAILBOX_FULL',
  'LINK_SERVER_FULL',
  'OFFLINE',
  'TOO_MANY_ATTEMPTS'
]

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        resolve()
      },
      { once: true }
    )
  })
}

/**
 * Uploads a file in chunks. A lost connection resumes where the server stopped;
 * cancelling (signal) removes what was uploaded.
 */
export async function uploadLinkFile(
  api: HostherApiClient,
  who: Credentials,
  file: { path: string; filename: string; size: number },
  onProgress: (received: number) => void,
  signal: AbortSignal,
  pause: (ms: number, signal: AbortSignal) => Promise<void> = wait
): Promise<Result<UploadedLink> | { ok: false; code: 'CANCELLED' }> {
  const started = await api.fileStart(who.email, who.password, file.filename, file.size)
  if (!started.ok) {
    return {
      ok: false,
      code: LINK_CODES.includes(started.code) ? started.code : 'LINK_UPLOAD_FAILED'
    }
  }
  const { id, uploadKey, url, chunkSize } = started.data
  const cancel = async () => {
    await api.fileRemove(who.email, who.password, id).catch(() => undefined)
    return { ok: false as const, code: 'CANCELLED' as const }
  }
  let handle
  try {
    handle = await open(file.path, 'r')
  } catch {
    await cancel()
    return { ok: false, code: 'ATTACHMENT_READ_FAILED' }
  }
  try {
    let offset = 0
    let failures = 0
    const buffer = Buffer.alloc(Math.min(chunkSize, Math.max(1, file.size)))
    while (offset < file.size) {
      if (signal.aborted) return await cancel()
      const length = Math.min(chunkSize, file.size - offset)
      const { bytesRead } = await handle.read(buffer, 0, length, offset)
      if (bytesRead !== length) {
        // The file changed (or shrank) while uploading.
        await cancel()
        return { ok: false, code: 'ATTACHMENT_READ_FAILED' }
      }
      const answer = await api.fileChunk(id, uploadKey, offset, buffer.subarray(0, length), signal)
      if (signal.aborted) return await cancel()
      if ('gone' in answer) return { ok: false, code: 'LINK_UPLOAD_FAILED' }
      if ('received' in answer) {
        offset = answer.received
        failures = 0
        onProgress(offset)
        continue
      }
      failures++
      if (failures > MAX_FAILURES) {
        logger.warn('large file upload gave up', { size: file.size })
        return { ok: false, code: 'LINK_UPLOAD_FAILED' }
      }
      await pause(Math.min(30_000, 1000 * 2 ** failures), signal)
      const status = await api.fileStatus(id, uploadKey)
      if ('gone' in status) return { ok: false, code: 'LINK_UPLOAD_FAILED' }
      if ('received' in status) offset = status.received
    }
    logger.info('large file uploaded', { size: file.size })
    return { ok: true, data: { id, url } }
  } finally {
    await handle.close().catch(() => undefined)
  }
}

interface Pending {
  email: string
  ids: string[]
  /** ms since epoch */
  at: number
}

/** Pending marks older than this no longer matter (the draft expiry has passed). */
const KEEP_MS = 7 * 24 * 60 * 60_000

/**
 * Tells the server that messages with links went out. Without internet at that moment
 * the note waits in a small file and is sent later (otherwise the link would expire
 * 7 days after the upload instead of 7 days after sending).
 */
export class SentLinks {
  private pending: Pending[] | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly file: string,
    private readonly api: HostherApiClient,
    private readonly credentialsFor: (email: string) => Credentials | null,
    private readonly now: () => number = Date.now
  ) {}

  private async load(): Promise<Pending[]> {
    if (this.pending) return this.pending
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Pending[]
      this.pending = Array.isArray(raw) ? raw : []
    } catch {
      this.pending = []
    }
    return this.pending
  }

  private async save(): Promise<void> {
    await writeFile(this.file, JSON.stringify(this.pending ?? []), 'utf8').catch((err) =>
      logger.warn('pending file links not saved', err)
    )
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn)
    this.queue = next.catch(() => undefined)
    return next
  }

  /** After sending: marks now, or keeps the note for later. Never throws. */
  markSent(email: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return Promise.resolve()
    return this.run(async () => {
      if (await this.tryMark(email, ids)) return
      const list = await this.load()
      list.push({ email: email.toLowerCase(), ids, at: this.now() })
      await this.save()
    })
  }

  /** Sends the notes that waited (called now and then, and after login). */
  retry(): Promise<void> {
    return this.run(async () => {
      const list = await this.load()
      if (list.length === 0) return
      const keep: Pending[] = []
      for (const p of list) {
        if (this.now() - p.at > KEEP_MS) continue
        if (!(await this.tryMark(p.email, p.ids))) keep.push(p)
      }
      this.pending = keep
      await this.save()
    })
  }

  private async tryMark(email: string, ids: string[]): Promise<boolean> {
    const who = this.credentialsFor(email)
    if (!who) return false
    const res = await this.api.filesSent(who.email, who.password, ids)
    if (!res.ok) logger.warn('file links not marked as sent yet', { code: res.code })
    return res.ok
  }
}
