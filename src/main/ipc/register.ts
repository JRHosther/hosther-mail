import { dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import type { Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { logger } from '../services/diagnostics/logger'
import type { MailSession } from '../services/mail/mail-session'
import { isTrustedRendererUrl } from '../window'

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email()),
  password: z.string().min(1).max(1024)
})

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
  handle(IPC.mailListInbox, () => session.listInbox())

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
