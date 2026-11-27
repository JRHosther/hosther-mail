import { BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import type { Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { logger } from '../services/diagnostics/logger'
import type { ComposeService } from '../services/compose/compose-service'
import type { MailSession } from '../services/mail/mail-session'
import { normalizeQuery } from '../services/mail/search-query'
import { getSettings, saveSettings } from '../services/settings'
import { isTrustedRendererUrl } from '../window'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(1024)
})

const folderSchema = z.string().min(1).max(1000)
const uidSchema = z.number().int().positive()

const listSchema = z.object({
  folder: folderSchema,
  beforeUid: uidSchema.optional(),
  query: z.string().max(1000).optional()
})
const refSchema = z.object({ folder: folderSchema, uid: uidSchema })
const saveSchema = refSchema.extend({ attachmentId: z.number().int().min(0).max(10_000) })

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<Result<unknown>>

function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedRendererUrl(event.senderFrame?.url ?? '')) {
      logger.error('IPC from untrusted frame rejected', { channel })
      return { ok: false, code: 'UNKNOWN' }
    }
    try {
      return await fn(event, ...args)
    } catch (err) {
      logger.error('IPC handler crashed', { channel }, err)
      return { ok: false, code: 'UNKNOWN' }
    }
  })
}

export function registerIpc(session: MailSession): void {
  handle(IPC.authLogin, async (_e, raw) => {
    const parsed = loginSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_EMAIL' }
    return session.login(parsed.data.email, parsed.data.password)
  })

  handle(IPC.authLogout, () => session.logout())
  handle(IPC.authGetSession, () => session.getSession())
  handle(IPC.mailListFolders, () => session.listFolders())

  handle(IPC.mailListMessages, async (_e, raw) => {
    const parsed = listSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    const { folder, beforeUid, query } = parsed.data
    if (query === undefined) return session.listMessages(folder, beforeUid)
    const phrase = normalizeQuery(query)
    if (!phrase) return { ok: true, data: { folder, messages: [], hasMore: false, query } }
    return session.listMessages(folder, beforeUid, phrase)
  })

  handle(IPC.mailOpenMessage, async (_e, raw) => {
    const parsed = refSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return session.openMessage(parsed.data)
  })

  handle(IPC.mailShowRemoteImages, async (_e, raw) => {
    const parsed = refSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return session.showRemoteImages(parsed.data)
  })

  handle(IPC.mailSaveAttachment, async (e, raw) => {
    const parsed = saveSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return session.saveAttachment(parsed.data, BrowserWindow.fromWebContents(e.sender))
  })

  handle(IPC.supportContact, async () => {
    // M1 placeholder: diagnostics attachment comes with the support milestone.
    const supportEmail = import.meta.env.MAIN_VITE_SUPPORT_EMAIL
    if (supportEmail && z.email().safeParse(supportEmail).success) {
      await shell.openExternal(
        `mailto:${supportEmail}?subject=${encodeURIComponent('Pomoc: Hosther Mail')}`
      )
    } else {
      await dialog.showMessageBox({
        type: 'info',
        title: 'Support Hosther',
        message: 'Kontakt z supportem Hosther będzie dostępny tutaj wkrótce.'
      })
    }
    return { ok: true, data: null }
  })
}

// ---- compose ----------------------------------------------------------------

const composeIdSchema = z.uuid()
const emailList = z.array(z.string().trim().max(254).pipe(z.email())).max(100)
const fieldsSchema = z.object({
  to: emailList,
  cc: emailList,
  bcc: emailList,
  // Header-safe: line breaks in a subject could inject headers.
  subject: z
    .string()
    .max(998)
    .transform((s) => s.replace(/[\r\n]+/g, ' ')),
  html: z.string().max(5 * 1024 * 1024)
})
const startSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('new') }),
  z.object({ mode: z.enum(['reply', 'replyAll', 'forward']), ref: refSchema })
])
const saveDraftSchema = z.object({
  composeId: composeIdSchema,
  fields: fieldsSchema,
  force: z.boolean()
})
const sendSchema = z.object({ composeId: composeIdSchema, fields: fieldsSchema })
const addPathsSchema = z.object({
  composeId: composeIdSchema,
  paths: z.array(z.string().min(1).max(4096)).max(50)
})
const removeAttachmentSchema = z.object({
  composeId: composeIdSchema,
  id: z.number().int().min(0).max(100_000)
})
const settingsSchema = z.object({
  senderName: z.string().max(200),
  signatureHtml: z.string().max(50_000)
})

export function registerComposeIpc(compose: ComposeService, session: MailSession): void {
  handle(IPC.composeStart, async (_e, raw) => {
    const parsed = startSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.start(parsed.data)
  })

  handle(IPC.composeOpenDraft, async (_e, raw) => {
    const parsed = refSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.openDraft(parsed.data)
  })

  handle(IPC.composeAddFiles, async (e, raw) => {
    const parsed = composeIdSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.addFiles(parsed.data, BrowserWindow.fromWebContents(e.sender))
  })

  handle(IPC.composeAddPaths, async (_e, raw) => {
    const parsed = addPathsSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.addPaths(parsed.data.composeId, parsed.data.paths)
  })

  handle(IPC.composeRemoveAttachment, async (_e, raw) => {
    const parsed = removeAttachmentSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.removeAttachment(parsed.data.composeId, parsed.data.id)
  })

  handle(IPC.composeSaveDraft, async (_e, raw) => {
    const parsed = saveDraftSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_RECIPIENT' }
    return compose.saveDraft(parsed.data.composeId, parsed.data.fields, parsed.data.force)
  })

  handle(IPC.composeDiscard, async (_e, raw) => {
    const parsed = composeIdSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.discard(parsed.data)
  })

  handle(IPC.composeSend, async (_e, raw) => {
    const parsed = sendSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_RECIPIENT' }
    return compose.send(parsed.data.composeId, parsed.data.fields)
  })

  handle(IPC.composeListRecovered, () => compose.listRecovered())

  handle(IPC.composeRestore, async (_e, raw) => {
    const parsed = composeIdSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.restore(parsed.data)
  })

  handle(IPC.composeDropRecovered, async (_e, raw) => {
    const parsed = composeIdSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.dropRecovered(parsed.data)
  })

  handle(IPC.settingsGet, async () => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    return { ok: true, data: await getSettings(account.email) }
  })

  handle(IPC.settingsSet, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = settingsSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return { ok: true, data: await saveSettings(account.email, parsed.data) }
  })
}
