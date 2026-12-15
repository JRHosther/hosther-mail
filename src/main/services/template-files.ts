import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { MAX_SEND_BYTES, type TemplateFile } from '@shared/ipc'
import { AppError } from '../errors/app-error'
import { safeFilename } from './mail/filename'
import { logger } from './diagnostics/logger'

/**
 * Files kept with reply templates ("Cennik" with cennik.pdf). The program keeps its own copy in
 * <root>/<id>/<filename>, so the template keeps working when the original is moved or deleted.
 * Only ids cross from the renderer; names and sizes are always read back from disk.
 */

export const MAX_FILES_PER_TEMPLATE = 10
/** Same room as attachments in one message (base64 grows them by about a third). */
export const MAX_TEMPLATE_FILES_BYTES = Math.floor(MAX_SEND_BYTES / 1.37) - 512 * 1024
/** Unused copies are removed only after this long, so a file just added is never lost. */
const PRUNE_AFTER_MS = 24 * 60 * 60 * 1000

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export class TemplateFiles {
  constructor(
    private readonly root: string = join(app.getPath('userData'), 'template-files'),
    private readonly now: () => number = Date.now
  ) {}

  /** Copies the chosen files; throws ATTACHMENT_TOO_LARGE / ATTACHMENT_READ_FAILED. */
  async store(paths: string[]): Promise<TemplateFile[]> {
    const out: TemplateFile[] = []
    for (const path of paths) {
      let size: number
      try {
        const info = await stat(path)
        if (!info.isFile()) throw new AppError('ATTACHMENT_READ_FAILED')
        size = info.size
      } catch (err) {
        if (err instanceof AppError) throw err
        throw new AppError('ATTACHMENT_READ_FAILED')
      }
      if (size > MAX_TEMPLATE_FILES_BYTES) throw new AppError('ATTACHMENT_TOO_LARGE')
      const id = randomUUID()
      const filename = safeFilename(basename(path))
      try {
        await mkdir(join(this.root, id), { recursive: true })
        await copyFile(path, join(this.root, id, filename))
      } catch (err) {
        logger.warn('template file copy failed', err)
        await rm(join(this.root, id), { recursive: true, force: true }).catch(() => undefined)
        throw new AppError('ATTACHMENT_READ_FAILED')
      }
      out.push({ id, filename, size })
    }
    return out
  }

  /** The kept copy for an id, read from disk; null when it is gone or the id is not ours. */
  async find(id: string): Promise<(TemplateFile & { path: string }) | null> {
    if (!ID.test(id)) return null
    try {
      const names = await readdir(join(this.root, id))
      const filename = names[0]
      if (names.length !== 1 || !filename) return null
      const path = join(this.root, id, filename)
      const info = await stat(path)
      return info.isFile() ? { id, filename, size: info.size, path } : null
    } catch {
      return null
    }
  }

  /**
   * The template's list as saved: only copies that exist, at most MAX_FILES_PER_TEMPLATE and
   * MAX_TEMPLATE_FILES_BYTES together, without repeats.
   */
  async verify(files: { id: string }[]): Promise<TemplateFile[]> {
    const out: TemplateFile[] = []
    let total = 0
    for (const f of files) {
      if (out.length >= MAX_FILES_PER_TEMPLATE || out.some((x) => x.id === f.id)) continue
      const found = await this.find(f.id)
      if (!found || total + found.size > MAX_TEMPLATE_FILES_BYTES) continue
      total += found.size
      out.push({ id: found.id, filename: found.filename, size: found.size })
    }
    return out
  }

  /** Removes copies no template uses any more (older than a day). */
  async prune(used: Set<string>): Promise<void> {
    let names: string[]
    try {
      names = await readdir(this.root)
    } catch {
      return
    }
    for (const name of names) {
      if (used.has(name) || !ID.test(name)) continue
      try {
        const info = await stat(join(this.root, name))
        if (this.now() - info.mtimeMs < PRUNE_AFTER_MS) continue
        await rm(join(this.root, name), { recursive: true, force: true })
      } catch (err) {
        logger.warn('template file cleanup failed', err)
      }
    }
  }
}
