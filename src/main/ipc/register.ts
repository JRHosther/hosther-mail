import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import type { ImapFlow } from 'imapflow'
import { z } from 'zod'
import type { Result } from '@shared/errors'
import {
  IPC,
  MAX_AUTOREPLY,
  MAX_FORWARDS,
  REMIND_CHOICES,
  RENDERER_FEATURES,
  SUPPORT_EMAIL,
  type StatsFeature,
  type StatsState
} from '@shared/ipc'
import { countFeature } from '../services/stats/usage'
import type { UsageStats } from '../services/stats/usage-stats'
import { collectReport, type CollectedReport } from '../services/diagnostics/collect'
import { REPORT_FILENAME } from '../services/diagnostics/report'
import type { ServerResolver } from '../services/server-resolver'
import type { HostherApiClient } from '../services/hosther-api/client'
import type { RecoveryHints } from '../services/auth/recovery-hints'
import { normalizeCode } from '@shared/reset-code'
import { applyTheme } from '../services/app-prefs'
import { logger } from '../services/diagnostics/logger'
import { SUPPORT_SUBJECT, type ComposeService } from '../services/compose/compose-service'
import { sameSecret, type MailSession } from '../services/mail/mail-session'
import { listFolders } from '../services/mail/imap-client'
import {
  createFolder,
  deleteFolder,
  deleteMessages,
  emptyFolder,
  getQuota,
  moveMessages,
  renameFolder,
  setFlag
} from '../services/mail/organize'
import { normalizeQuery } from '../services/mail/search-query'
import type { ContactStore } from '../services/contacts/contact-store'
import type { ContactsService } from '../services/contacts/contacts-service'
import { suggestRecipients } from '../services/contacts/suggest'
import { checkRecipients } from '../services/contacts/typos'
import { AppError } from '../errors/app-error'
import { defaultTemplateFiles, getSettings, saveSettings } from '../services/settings'
import { MAX_SIGNATURE_IMAGE_BYTES } from '../services/compose/outgoing-html'
import { FONT_CHOICES, FONT_SIZES, fontStack, TEXT_ZOOM } from '@shared/fonts'
import { MESSAGE_SCHEME } from '@shared/ipc'
import type { MessageCache } from '../services/mail/message-cache'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { isTrustedRendererUrl } from '../window'
import type { InvoiceSorter } from '../services/mail/invoice-sorter'
import type { HostherNotices } from '../services/notices/hosther-notices'
import { recordQuota } from '../services/mail/quota-history'
import { findLargest } from '../services/mail/storage'
import type { ScheduledSender } from '../services/compose/scheduled-sender'
import type { ReplyReminders } from '../services/compose/reply-reminders'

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
const accountEmailSchema = z.string().min(3).max(320)
const saveSchema = refSchema.extend({ attachmentId: z.number().int().min(0).max(10_000) })

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<Result<unknown>>

/** Features counted in the weekly statistics when their handler succeeds. */
const FEATURE_BY_CHANNEL: Partial<Record<string, StatsFeature>> = {
  [IPC.composeSchedule]: 'sendLater',
  [IPC.mailboxSetAutoreply]: 'vacation',
  [IPC.mailboxSetForwarding]: 'forwarding',
  [IPC.mailboxChangePassword]: 'changePassword',
  [IPC.mailLargest]: 'cleanup',
  [IPC.composeStorageRequest]: 'buySpace',
  [IPC.composeMigrationRequest]: 'migration',
  [IPC.mailboxRecoveryConfirm]: 'recoveryAddress',
  [IPC.authResetFinish]: 'passwordReset',
  [IPC.remindersFollowUp]: 'replyReminder',
  [IPC.mailShowRemoteImages]: 'showImages',
  [IPC.authAddAccount]: 'addMailbox',
  [IPC.authSwitchAccount]: 'switchMailbox',
  [IPC.supportContact]: 'support',
  [IPC.filesRemove]: 'removeFileLink'
}

function handle(channel: string, fn: Handler): void {
  const feature = FEATURE_BY_CHANNEL[channel]
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedRendererUrl(event.senderFrame?.url ?? '')) {
      logger.error('IPC from untrusted frame rejected', { channel })
      return { ok: false, code: 'UNKNOWN' }
    }
    try {
      const result = await fn(event, ...args)
      if (feature && (result as { ok?: unknown } | undefined)?.ok === true) countFeature(feature)
      return result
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
  handle(IPC.authAccounts, async () => ({ ok: true, data: session.accounts() }))
  handle(IPC.authAddAccount, async (_e, raw) => {
    const parsed = loginSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_EMAIL' }
    return session.addAccount(parsed.data.email, parsed.data.password)
  })
  handle(IPC.authSwitchAccount, async (_e, raw) => {
    const parsed = accountEmailSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'NOT_LOGGED_IN' }
    return session.switchAccount(parsed.data)
  })
  handle(IPC.mailListFolders, () => session.listFolders())

  handle(IPC.mailListMessages, async (_e, raw) => {
    const parsed = listSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    const { folder, beforeUid, query } = parsed.data
    if (query === undefined) return session.listMessages(folder, beforeUid)
    const phrase = normalizeQuery(query)
    if (!phrase) return { ok: true, data: { folder, messages: [], hasMore: false, query } }
    if (beforeUid === undefined) countFeature('search')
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
}

// ---- my mailbox (Hosther API) ------------------------------------------------------

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(1).max(128)
})

export function registerMailboxIpc(
  session: MailSession,
  api: HostherApiClient,
  hints: RecoveryHints
): void {
  handle(IPC.mailboxChangePassword, async (_e, raw) => {
    const parsed = changePasswordSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'PASSWORD_TOO_WEAK' }
    const res = await session.changePassword(
      api,
      parsed.data.currentPassword,
      parsed.data.newPassword
    )
    return res.ok ? { ok: true, data: null } : res
  })

  handle(IPC.mailboxGetSettings, async () => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const res = await api.getSettings(account.email, account.password)
    // Keeps the masked hint for "Nie pamiętam hasła" in step with the server.
    if (res.ok) await hints.set(account.email, res.data.recovery).catch(() => undefined)
    return res
  })

  handle(IPC.mailboxSetAutoreply, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = autoreplySchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    const a = { ...parsed.data, text: parsed.data.text.trim() }
    if (a.enabled && !a.text) return { ok: false, code: 'AUTOREPLY_EMPTY' }
    if (a.lastDay && a.lastDay < localToday()) return { ok: false, code: 'DATE_IN_PAST' }
    return api.setAutoreply(account.email, account.password, a)
  })

  handle(IPC.mailboxSetForwarding, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = forwardingSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_RECIPIENT' }
    // Typed again on purpose: checked here, so a wrong one never reaches the server.
    if (!sameSecret(parsed.data.password, account.password)) {
      return { ok: false, code: 'CURRENT_PASSWORD_WRONG' }
    }
    const addresses = [...new Set(parsed.data.addresses)]
    if (addresses.includes(account.email.toLowerCase())) {
      return { ok: false, code: 'FORWARD_TO_SELF' }
    }
    return api.setForwarding(account.email, account.password, addresses)
  })

  // ---- "Nie pamiętam hasła" (M10) ----

  handle(IPC.mailboxRecoveryStart, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = recoveryStartSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_EMAIL' }
    // Typed again on purpose, like forwarding: this address can take over the mailbox.
    if (!sameSecret(parsed.data.password, account.password)) {
      return { ok: false, code: 'CURRENT_PASSWORD_WRONG' }
    }
    if (parsed.data.address === account.email.toLowerCase()) {
      return { ok: false, code: 'RECOVERY_SAME_AS_MAILBOX' }
    }
    return api.recoveryStart(account.email, account.password, parsed.data.address)
  })

  handle(IPC.mailboxRecoveryConfirm, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const code = normalizeCode(raw)
    if (!code) return { ok: false, code: 'RESET_CODE_WRONG' }
    const res = await api.recoveryConfirm(account.email, account.password, code)
    if (!res.ok) return res
    await hints.set(account.email, res.data).catch(() => undefined)
    return { ok: true, data: { recovery: res.data } }
  })

  handle(IPC.mailboxRecoveryRemove, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = z.object({ password: z.string().min(1).max(1024) }).safeParse(raw)
    if (!parsed.success || !sameSecret(parsed.data.password, account.password)) {
      return { ok: false, code: 'CURRENT_PASSWORD_WRONG' }
    }
    const res = await api.recoveryRemove(account.email, account.password)
    if (res.ok) await hints.set(account.email, null).catch(() => undefined)
    return res
  })

  handle(IPC.authResetStart, async (_e, raw) => {
    const parsed = emailOnlySchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_EMAIL' }
    const res = await api.resetStart(parsed.data)
    if (!res.ok) return res
    return { ok: true, data: { hint: await hints.get(parsed.data).catch(() => null) } }
  })

  handle(IPC.authResetFinish, async (_e, raw) => {
    const parsed = resetFinishSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'INVALID_EMAIL' }
    const code = normalizeCode(parsed.data.code)
    if (!code) return { ok: false, code: 'RESET_CODE_WRONG' }
    const res = await api.resetFinish(parsed.data.email, code, parsed.data.newPassword)
    if (!res.ok) return res
    // Straight in with the new password: no second form to fill.
    return session.login(parsed.data.email, parsed.data.newPassword)
  })
}

const emailOnlySchema = z.string().trim().toLowerCase().max(254).pipe(z.email())

const recoveryStartSchema = z.object({
  address: emailOnlySchema,
  password: z.string().min(1).max(1024)
})

const resetFinishSchema = z.object({
  email: emailOnlySchema,
  code: z.string().max(20),
  newPassword: z.string().min(1).max(128)
})

const autoreplySchema = z.object({
  enabled: z.boolean(),
  text: z.string().max(MAX_AUTOREPLY),
  lastDay: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
})

const forwardingSchema = z.object({
  addresses: z.array(z.string().trim().toLowerCase().max(254).pipe(z.email())).max(MAX_FORWARDS),
  password: z.string().min(1).max(1024)
})

/** Today's date on this computer, YYYY-MM-DD. */
function localToday(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// ---- support ------------------------------------------------------------------

const typedEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email()).nullable()

export function registerSupportIpc(
  session: MailSession,
  compose: ComposeService,
  resolver: ServerResolver
): void {
  // The last report, reused by "Napisz e-mail" and "Zapisz diagnostykę" in the offline dialog.
  let last: CollectedReport | null = null

  handle(IPC.supportContact, async (_e, raw) => {
    const typed = typedEmailSchema.safeParse(raw ?? null)
    const account = session.currentAccount
    last = await collectReport(
      account,
      typed.success ? typed.data : null,
      resolver,
      session.accounts()
    )
    if (!account) {
      return { ok: true, data: { mode: 'offline', reason: 'notLoggedIn', report: last.text } }
    }
    if (!last.mailboxWorks) {
      return {
        ok: true,
        data: { mode: 'offline', reason: 'mailboxUnavailable', report: last.text }
      }
    }
    const res = await compose.startSupport({ filename: REPORT_FILENAME, text: last.text })
    if (!res.ok) return res
    return { ok: true, data: { mode: 'compose', init: res.data, report: last.text } }
  })

  handle(IPC.supportMailto, async () => {
    const body = last?.summary ?? 'Opisz, co się dzieje:'
    const query = `subject=${encodeURIComponent(SUPPORT_SUBJECT)}&body=${encodeURIComponent(body)}`
    await shell.openExternal(`mailto:${SUPPORT_EMAIL}?${query}`)
    return { ok: true, data: null }
  })

  handle(IPC.supportSaveReport, async (e) => {
    const report =
      last ??
      (last = await collectReport(session.currentAccount, null, resolver, session.accounts()))
    const win = BrowserWindow.fromWebContents(e.sender)
    const options = {
      title: 'Zapisz diagnostykę',
      defaultPath: join(app.getPath('downloads'), REPORT_FILENAME),
      filters: [{ name: 'Plik tekstowy', extensions: ['txt'] }]
    }
    const choice = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (choice.canceled || !choice.filePath) return { ok: true, data: { saved: false } }
    try {
      await writeFile(choice.filePath, report.text, 'utf8')
    } catch (err) {
      logger.warn('saving support report failed', err)
      return { ok: false, code: 'SAVE_FAILED' }
    }
    return { ok: true, data: { saved: true } }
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
  html: z.string().max(5 * 1024 * 1024),
  includeSignature: z.boolean(),
  remindDays: z.union([z.literal(0), ...REMIND_CHOICES.map((d) => z.literal(d))]).default(0)
})
const startSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('new'),
    to: z.array(z.string().trim().max(254).pipe(z.email())).max(100).optional()
  }),
  z.object({ mode: z.enum(['reply', 'replyAll', 'forward']), ref: refSchema })
])
const saveDraftSchema = z.object({
  composeId: composeIdSchema,
  fields: fieldsSchema,
  force: z.boolean()
})
const setFromSchema = z.object({ composeId: composeIdSchema, email: z.string().min(3).max(320) })
const sendSchema = z.object({ composeId: composeIdSchema, fields: fieldsSchema })
const scheduleSchema = z.object({
  composeId: composeIdSchema,
  fields: fieldsSchema,
  sendAt: z.iso.datetime({ offset: true })
})
const addPathsSchema = z.object({
  composeId: composeIdSchema,
  paths: z.array(z.string().min(1).max(4096)).max(50)
})
const templateFilesSchema = z.object({
  composeId: composeIdSchema,
  templateId: z.string().min(1).max(64)
})
const removeAttachmentSchema = z.object({
  composeId: composeIdSchema,
  id: z.number().int().min(0).max(100_000)
})
const settingsSchema = z.object({
  senderName: z.string().max(200),
  signatureHtml: z.string().max(600_000),
  signatureMode: z.enum(['simple', 'html']),
  fontFamily: z.enum(FONT_CHOICES),
  fontSize: z.number().refine((n) => (FONT_SIZES as readonly number[]).includes(n)),
  textSize: z.enum(['normal', 'large', 'xlarge']),
  theme: z.enum(['system', 'light', 'dark']),
  sortInvoices: z.boolean(),
  templates: z
    .array(
      z.object({
        id: z.string().max(64),
        name: z.string().max(200),
        html: z.string().max(40_000),
        subject: z.string().max(400),
        files: z
          .array(
            z.object({
              id: z.string().max(64),
              filename: z.string().max(300),
              size: z.number().int().min(0)
            })
          )
          .max(20)
      })
    )
    .max(50)
})
const textSizeSchema = z.enum(['normal', 'large', 'xlarge'])
const previewSchema = z.object({
  html: z.string().max(600_000),
  fontFamily: z.enum(FONT_CHOICES),
  fontSize: z.number().int().min(8).max(32)
})

export function registerComposeIpc(
  compose: ComposeService,
  session: MailSession,
  cache: MessageCache
): void {
  handle(IPC.composeStorageRequest, () => compose.startStorageRequest())
  handle(IPC.composeMigrationRequest, () => compose.startMigrationRequest())
  handle(IPC.settingsPreview, async (_e, raw) => {
    const p = previewSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const style = `font-family: ${fontStack(p.data.fontFamily).replace(/"/g, "'")}; font-size: ${p.data.fontSize}px`
    const render = await cache.renderHtml(`<div style="${style}">${p.data.html}</div>`, false)
    return { ok: true, data: `${MESSAGE_SCHEME}://message/${render.token}` }
  })

  handle(IPC.composeStart, async (_e, raw) => {
    const parsed = startSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.start(parsed.data)
  })

  handle(IPC.composeSetFrom, async (_e, raw) => {
    const parsed = setFromSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.setFrom(parsed.data.composeId, parsed.data.email)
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

  handle(IPC.composeConfirmLink, async (_e, raw) => {
    const parsed = removeAttachmentSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return compose.confirmLink(parsed.data.composeId, parsed.data.id)
  })

  // The template's kept copies, looked up here: the renderer only names the template.
  handle(IPC.composeAddTemplateFiles, async (_e, raw) => {
    const parsed = templateFilesSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const tpl = (await getSettings(account.email)).templates.find(
      (x) => x.id === parsed.data.templateId
    )
    if (!tpl) return { ok: false, code: 'TEMPLATE_FILE_MISSING' }
    const paths: string[] = []
    for (const f of tpl.files) {
      const found = await defaultTemplateFiles().find(f.id)
      if (!found) {
        logger.warn('template file missing', { templateFiles: tpl.files.length })
        return { ok: false, code: 'TEMPLATE_FILE_MISSING' }
      }
      paths.push(found.path)
    }
    return compose.addPaths(parsed.data.composeId, paths)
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

  handle(IPC.composeSchedule, async (_e, raw) => {
    const parsed = scheduleSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'SCHEDULE_INVALID' }
    const { composeId, fields, sendAt } = parsed.data
    return compose.schedule(composeId, fields, new Date(sendAt))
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

  handle(IPC.settingsTextSize, async (e, raw) => {
    const parsed = textSizeSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    e.sender.setZoomFactor(TEXT_ZOOM[parsed.data])
    return { ok: true, data: null }
  })

  handle(IPC.settingsTheme, async (_e, raw) => {
    const parsed = z.enum(['system', 'light', 'dark']).safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    await applyTheme(parsed.data)
    return { ok: true, data: null }
  })

  handle(IPC.settingsAddTemplateFiles, async (e) => {
    if (!session.currentAccount) return { ok: false, code: 'NOT_LOGGED_IN' }
    const win = BrowserWindow.fromWebContents(e.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Dołącz plik do szablonu',
      properties: ['openFile', 'multiSelections']
    }
    const choice = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (choice.canceled || choice.filePaths.length === 0) return { ok: true, data: [] }
    try {
      return { ok: true, data: await defaultTemplateFiles().store(choice.filePaths.slice(0, 10)) }
    } catch (err) {
      if (err instanceof AppError) return { ok: false, code: err.appCode }
      throw err
    }
  })

  handle(IPC.settingsPickImage, async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Wybierz obrazek do podpisu',
      properties: ['openFile'],
      filters: [{ name: 'Obrazki', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }]
    }
    const choice = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    const path = choice.filePaths[0]
    if (choice.canceled || !path) return { ok: true, data: null }
    return readSignatureImage(path)
  })
}

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp'
}

/** Reads a picked logo as a data: URL, checking type (by content) and size. */
async function readSignatureImage(path: string): Promise<Result<string>> {
  const type = IMAGE_TYPES[(path.split('.').pop() ?? '').toLowerCase()]
  if (!type) return { ok: false, code: 'IMAGE_INVALID' }
  const info = await stat(path).catch(() => null)
  if (!info || !info.isFile()) return { ok: false, code: 'IMAGE_INVALID' }
  if (info.size > MAX_SIGNATURE_IMAGE_BYTES) return { ok: false, code: 'IMAGE_TOO_LARGE' }
  const data = await readFile(path)
  if (!looksLikeImage(data)) return { ok: false, code: 'IMAGE_INVALID' }
  return { ok: true, data: `data:${type};base64,${data.toString('base64')}` }
}

/** Magic numbers of PNG, JPEG, GIF and WebP. */
function looksLikeImage(b: Buffer): boolean {
  const hex = b.subarray(0, 12).toString('hex')
  return (
    hex.startsWith('89504e47') ||
    hex.startsWith('ffd8ff') ||
    hex.startsWith('47494638') ||
    (hex.startsWith('52494646') && b.subarray(8, 12).toString('ascii') === 'WEBP')
  )
}

// ---- organizing: messages, folders, quota -------------------------------------

const uidsSchema = z.array(uidSchema).min(1).max(1000)
const messagesSchema = z.object({ folder: folderSchema, uids: uidsSchema })
const moveSchema = messagesSchema.extend({ to: folderSchema })
const flagSchema = messagesSchema.extend({
  flag: z.enum(['seen', 'flagged']),
  value: z.boolean()
})
const folderNameSchema = z.string().min(1).max(200)
const createFolderSchema = z.object({ parent: folderSchema.nullable(), name: folderNameSchema })
const renameFolderSchema = z.object({ path: folderSchema, name: folderNameSchema })

export function registerOrganizeIpc(session: MailSession): void {
  handle(IPC.mailMove, async (_e, raw) => {
    const p = moveSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const res = await session.withClient('move', async (c) => {
      await moveMessages(c, p.data.folder, p.data.uids, p.data.to)
      return null
    })
    if (res.ok) {
      session.notifyChanged(p.data.folder)
      session.notifyChanged(p.data.to)
    }
    return res
  })

  handle(IPC.mailSetFlag, async (_e, raw) => {
    const p = flagSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const res = await session.withClient('setFlag', async (c) => {
      await setFlag(c, p.data.folder, p.data.uids, p.data.flag, p.data.value)
      return null
    })
    if (res.ok) session.notifyChanged(p.data.folder)
    return res
  })

  handle(IPC.mailDelete, async (_e, raw) => {
    const p = messagesSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const res = await session.withClient('delete', (c) =>
      deleteMessages(c, p.data.folder, p.data.uids)
    )
    if (res.ok) {
      logger.info('messages deleted', { count: p.data.uids.length, permanent: res.data.permanent })
      session.notifyChanged(p.data.folder)
    }
    return res
  })

  handle(IPC.mailEmptyFolder, async (_e, raw) => {
    const p = folderSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const res = await session.withClient('emptyFolder', async (c) => {
      await emptyFolder(c, p.data)
      return null
    })
    if (res.ok) {
      logger.info('folder emptied')
      session.notifyChanged(p.data)
    }
    return res
  })

  handle(IPC.mailQuota, async () => {
    const res = await session.withClient('quota', (c) => getQuota(c))
    const account = session.currentAccount
    if (res.ok && res.data && account) {
      recordQuota(account.email, res.data.used).catch((err) =>
        logger.warn('recording quota failed', err)
      )
    }
    return res
  })
  handle(IPC.mailLargest, () => session.withClient('largest', (c) => findLargest(c)))

  const thenList = async (op: string, run: (c: ImapFlow) => Promise<unknown>) => {
    const res = await session.withClient(op, async (c) => {
      await run(c)
      return listFolders(c)
    })
    if (res.ok) logger.info(op)
    return res
  }

  handle(IPC.folderCreate, async (_e, raw) => {
    const p = createFolderSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'INVALID_FOLDER_NAME' }
    return thenList('folder created', (c) => createFolder(c, p.data.parent, p.data.name))
  })

  handle(IPC.folderRename, async (_e, raw) => {
    const p = renameFolderSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'INVALID_FOLDER_NAME' }
    return thenList('folder renamed', (c) => renameFolder(c, p.data.path, p.data.name))
  })

  handle(IPC.folderDelete, async (_e, raw) => {
    const p = folderSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return thenList('folder deleted', (c) => deleteFolder(c, p.data))
  })
}

// ---- contacts ------------------------------------------------------------------

const contactSchema = z.object({
  id: z.union([z.literal(''), z.uuid()]),
  name: z.string().max(200),
  emails: z.array(z.string().trim().max(254).pipe(z.email())).min(1).max(3),
  phone: z
    .string()
    .max(50)
    .regex(/^[0-9+()\-\s/.]*$/),
  company: z.string().max(200),
  note: z.string().max(2000),
  groupIds: z.array(z.uuid()).max(50)
})
const groupSchema = z.object({
  id: z.union([z.literal(''), z.uuid()]),
  name: z.string().trim().min(1).max(100)
})
const senderSchema = z.object({
  name: z.string().max(200),
  email: z.string().trim().max(254).pipe(z.email())
})
const emailSchema = z.string().trim().max(254).pipe(z.email())

export function registerContactsIpc(contacts: ContactsService, session: MailSession): void {
  /** Runs fn on the logged-in account's address book. */
  const withBook = async <T>(op: string, fn: (store: ContactStore) => Promise<T>) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' } as const
    try {
      return { ok: true, data: await fn(contacts.storeFor(account.email)) } as const
    } catch (err) {
      if (err instanceof AppError) return { ok: false, code: err.appCode } as const
      logger.error(`${op} failed`, err)
      return { ok: false, code: 'UNKNOWN' } as const
    }
  }

  handle(IPC.contactsList, () => withBook('contacts.list', (s) => s.get()))

  handle(IPC.contactsSave, async (_e, raw) => {
    const p = contactSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'CONTACT_INVALID' }
    return withBook('contacts.save', (s) => s.saveContact(p.data))
  })

  handle(IPC.contactsRemove, async (_e, raw) => {
    const p = z.uuid().safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('contacts.remove', (s) => s.removeContact(p.data))
  })

  handle(IPC.contactsAddSender, async (_e, raw) => {
    const p = senderSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'CONTACT_INVALID' }
    return withBook('contacts.addSender', async (s) => ({
      added: await s.addSender(p.data.name, p.data.email)
    }))
  })

  handle(IPC.contactsSuggest, async (_e, raw) => {
    const p = z.string().max(200).safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('contacts.suggest', async (s) => suggestRecipients(await s.get(), p.data))
  })

  handle(IPC.contactsCheckRecipients, async (_e, raw) => {
    const p = z.array(z.string().max(320)).max(200).safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    const own = session.currentAccount?.email ?? ''
    return withBook('contacts.checkRecipients', async (s) =>
      checkRecipients(p.data, [own, ...(await s.knownAddresses())])
    )
  })

  handle(IPC.groupsSave, async (_e, raw) => {
    const p = groupSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'CONTACT_INVALID' }
    return withBook('groups.save', (s) => s.saveGroup(p.data))
  })

  handle(IPC.groupsRemove, async (_e, raw) => {
    const p = z.uuid().safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('groups.remove', (s) => s.removeGroup(p.data))
  })

  handle(IPC.collectedRemove, async (_e, raw) => {
    const p = emailSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('collected.remove', (s) => s.removeCollected(p.data))
  })

  handle(IPC.trustedList, () =>
    withBook('trusted.list', async (s) => (await s.get()).trustedSenders)
  )

  handle(IPC.trustedAdd, async (_e, raw) => {
    const p = emailSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('trusted.add', (s) => s.trust(p.data))
  })

  handle(IPC.trustedRemove, async (_e, raw) => {
    const p = emailSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('trusted.remove', (s) => s.untrust(p.data))
  })

  handle(IPC.collectedPromote, async (_e, raw) => {
    const p = emailSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return withBook('collected.promote', (s) => s.promoteCollected(p.data))
  })
}

export function registerM12Ipc(
  session: MailSession,
  invoices: InvoiceSorter,
  scheduled: ScheduledSender
): void {
  handle(IPC.invoicesAnswerOffer, async (_e, raw) => {
    const p = z.boolean().safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return invoices.answerOffer(p.data)
  })

  handle(IPC.invoicesNotInvoice, async (_e, raw) => {
    const p = refSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    // The sender comes from the message itself, never from the window.
    const sender = await session.withClient('invoices.sender', async (c) => {
      const mail = await session.getOrFetch(c, p.data)
      const from = mail.from?.value[0]?.address ?? ''
      return from
    })
    if (!sender.ok) return sender
    return invoices.notInvoice(p.data, sender.data)
  })

  handle(IPC.scheduledSendNow, async (_e, raw) => {
    const p = refSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return scheduled.send(p.data)
  })

  handle(IPC.scheduledCancel, async (_e, raw) => {
    const p = refSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return scheduled.cancel(p.data)
  })
}

export function registerReminderIpc(reminders: ReplyReminders): void {
  const idSchema = z.string().trim().min(3).max(998)
  handle(IPC.remindersFollowUp, async (_e, raw) => {
    const p = idSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return reminders.followUp(p.data)
  })
  handle(IPC.remindersDismiss, async (_e, raw) => {
    const p = idSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return reminders.dismiss(p.data)
  })
}

export function registerNoticeIpc(notices: HostherNotices): void {
  const idSchema = z.string().regex(/^[0-9a-f]{16}$/)
  handle(IPC.noticesGet, async () => ({ ok: true, data: await notices.status() }))
  handle(IPC.noticesDismiss, async (_e, raw) => {
    const p = idSchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    return { ok: true, data: await notices.dismiss(p.data) }
  })
  handle(IPC.noticesOpenLink, async (_e, raw) => {
    const p = idSchema.safeParse(raw)
    const link = p.success ? notices.linkFor(p.data) : null
    if (!link) return { ok: false, code: 'UNKNOWN' }
    await shell.openExternal(link)
    return { ok: true, data: null }
  })
}

// ---- statistics and survey (M18) ----------------------------------------------------

const surveySchema = z.object({
  score: z.number().int().min(0).max(10),
  comment: z.string().max(5000),
  contact: z.boolean()
})

export function registerStatsIpc(stats: UsageStats, session: MailSession): void {
  const state = (): { ok: true; data: StatsState } => ({
    ok: true,
    data: { consent: stats.consent, surveyDue: stats.surveyDue }
  })
  handle(IPC.statsState, async () => state())
  handle(IPC.statsSetConsent, async (_e, raw) => {
    if (typeof raw !== 'boolean') return { ok: false, code: 'UNKNOWN' }
    await stats.setConsent(raw)
    logger.info('statistics consent', { yes: raw })
    return state()
  })
  handle(IPC.statsTrack, async (_e, raw) => {
    const p = z.enum(RENDERER_FEATURES).safeParse(raw)
    if (p.success) countFeature(p.data)
    return { ok: true, data: null }
  })
  handle(IPC.surveyLater, async () => {
    await stats.surveyLater()
    return state()
  })
  handle(IPC.surveyClose, async () => {
    await stats.surveyClose()
    return state()
  })
  handle(IPC.surveyAnswer, async (_e, raw) => {
    const p = surveySchema.safeParse(raw)
    if (!p.success) return { ok: false, code: 'UNKNOWN' }
    await stats.surveyAnswer(p.data, session.currentAccount?.email ?? null)
    return state()
  })
}

const fileIdSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/)

/** Large files of the shown mailbox on the Hosther server (M19). */
export function registerFilesIpc(session: MailSession, api: HostherApiClient): void {
  handle(IPC.filesList, async () => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    return api.filesList(account.email, account.password)
  })

  handle(IPC.filesRemove, async (_e, raw) => {
    const account = session.currentAccount
    if (!account) return { ok: false, code: 'NOT_LOGGED_IN' }
    const parsed = fileIdSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, code: 'UNKNOWN' }
    return api.fileRemove(account.email, account.password, parsed.data)
  })
}
