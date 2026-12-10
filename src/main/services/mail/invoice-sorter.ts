import { app } from 'electron'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImapFlow } from 'imapflow'
import type { Result } from '@shared/errors'
import type { MessageRef } from '@shared/ipc'
import { AppError } from '../../errors/app-error'
import { logger } from '../diagnostics/logger'
import { getSettings } from '../settings'
import { attachmentsOf, looksLikeInvoice, type StructureNode } from './invoices'
import type { ActiveAccount, MailSession } from './mail-session'
import { ensureFolder, moveMessages } from './organize'
import { listMarker } from './phishing'
import { SORTED_KEYWORD } from './sorted-keyword'

export const INVOICE_FOLDER = 'Faktury'
/** How far back the one-time offer looks (newest messages in Inbox). */
const OLD_SCAN_LIMIT = 3000
const LOCK_TIMEOUT = 30_000

interface AccountState {
  uidValidity: string
  /** Highest Inbox UID already looked at */
  lastUid: number
  /** The one-time question about older invoices was answered */
  offered: boolean
  /** "To nie faktura": senders never sorted again (sha256 of the address, not the address) */
  notInvoice: string[]
}

type StateFile = Record<string, AccountState>

export interface SorterEvents {
  /** New invoices were moved (count) */
  sorted(count: number): void
  /** First run: older invoices are waiting in Inbox (count) */
  found(count: number): void
}

function statePath(): string {
  return join(app.getPath('userData'), 'invoice-state.json')
}

const hashOf = (address: string) =>
  createHash('sha256').update(address.trim().toLowerCase()).digest('hex')

/**
 * Moves incoming invoices from Inbox to "Faktury" while the program runs. Looks only
 * at mail newer than what it has already seen; older mail is touched only after the
 * user agrees to the one-time offer.
 */
export class InvoiceSorter {
  private running = false
  private again = false

  constructor(
    private readonly mail: MailSession,
    private readonly events: SorterEvents
  ) {}

  /** Called after login and whenever Inbox changes. Never throws. */
  run(): void {
    if (this.running) {
      this.again = true
      return
    }
    this.running = true
    void this.pass()
      .catch((err) => logger.warn('invoice sorting failed', err))
      .finally(() => {
        this.running = false
        if (this.again) {
          this.again = false
          this.run()
        }
      })
  }

  private async pass(): Promise<void> {
    const res = await this.mail.withClient('invoices.sort', async (client, account) => {
      const enabled = (await getSettings(account.email)).sortInvoices
      const states = await readState()
      const key = account.email.toLowerCase()
      const status = await client.status('INBOX', { uidValidity: true, uidNext: true })
      if (!status) return 0
      const uidValidity = String(status.uidValidity ?? '')
      const top = (status.uidNext ?? 1) - 1
      const st = states[key]

      if (!st || st.uidValidity !== uidValidity) {
        // First run (or the server renumbered Inbox): start from now, offer the rest once.
        states[key] = {
          uidValidity,
          lastUid: top,
          offered: st?.offered ?? false,
          notInvoice: st?.notInvoice ?? []
        }
        await writeState(states)
        if (enabled && !states[key].offered) {
          const old = await this.findInvoices(client, account, states[key], `1:${top}`)
          if (old.length > 0) this.events.found(old.length)
        }
        return 0
      }
      if (top <= st.lastUid) return 0

      const found = enabled
        ? await this.findInvoices(client, account, st, `${st.lastUid + 1}:*`)
        : []
      st.lastUid = top
      await writeState(states)
      if (found.length > 0) await this.move(client, found)
      return found.length
    })
    if (res.ok && res.data > 0) {
      logger.info('invoices sorted', { count: res.data })
      this.events.sorted(res.data)
    }
  }

  /** Inbox messages in the range that look like invoices (newest OLD_SCAN_LIMIT at most). */
  private async findInvoices(
    client: ImapFlow,
    account: ActiveAccount,
    st: AccountState,
    range: string
  ): Promise<number[]> {
    const own = account.email.toLowerCase()
    const ownDomain = own.split('@')[1] ?? ''
    const skip = new Set(st.notInvoice)
    const lock = await client.getMailboxLock('INBOX', {
      readOnly: true,
      acquireTimeout: LOCK_TIMEOUT
    })
    try {
      if (!client.mailbox || client.mailbox.exists === 0) return []
      let uids = ((await client.search({ uid: range }, { uid: true })) || []).sort((a, b) => a - b)
      uids = uids.filter((u) => u > 0).slice(-OLD_SCAN_LIMIT)
      if (uids.length === 0) return []
      const out: number[] = []
      for await (const msg of client.fetch(
        uids.join(','),
        { uid: true, envelope: true, flags: true, bodyStructure: true },
        { uid: true }
      )) {
        if (msg.flags?.has(SORTED_KEYWORD)) continue
        const from = msg.envelope?.from?.[0]
        const address = (from?.address ?? '').toLowerCase()
        if (!address || address === own || skip.has(hashOf(address))) continue
        // A fake "invoice to pay" must stay visible with its warning, not look filed.
        if (listMarker(from?.name ?? '', address, ownDomain)) continue
        const facts = {
          subject: msg.envelope?.subject ?? '',
          fromAddress: address,
          attachments: attachmentsOf(msg.bodyStructure as StructureNode | undefined)
        }
        if (looksLikeInvoice(facts)) out.push(msg.uid)
      }
      return out
    } finally {
      lock.release()
    }
  }

  private async move(client: ImapFlow, uids: number[]): Promise<void> {
    const folder = await ensureFolder(client, INVOICE_FOLDER)
    const lock = await client.getMailboxLock('INBOX', { acquireTimeout: LOCK_TIMEOUT })
    try {
      // Best effort: a server without custom keywords still gets the move.
      await client
        .messageFlagsAdd(uids.join(','), [SORTED_KEYWORD], { uid: true })
        .catch(() => false)
    } finally {
      lock.release()
    }
    await moveMessages(client, 'INBOX', uids, folder)
    this.mail.notifyChanged('INBOX')
    this.mail.notifyChanged(folder)
  }

  /** The answer to the one-time offer: move the older invoices now, or leave them. */
  answerOffer(moveOld: boolean): Promise<Result<{ moved: number }>> {
    return this.mail.withClient('invoices.offer', async (client, account) => {
      const states = await readState()
      const st = states[account.email.toLowerCase()]
      if (!st) return { moved: 0 }
      st.offered = true
      await writeState(states)
      if (!moveOld || st.lastUid < 1) return { moved: 0 }
      const old = await this.findInvoices(client, account, st, `1:${st.lastUid}`)
      if (old.length > 0) await this.move(client, old)
      logger.info('older invoices moved', { count: old.length })
      return { moved: old.length }
    })
  }

  /** "To nie faktura": back to Inbox, and this sender is never sorted again. */
  notInvoice(ref: MessageRef, sender: string): Promise<Result<null>> {
    return this.mail.withClient('invoices.notInvoice', async (client, account) => {
      if (!sender.includes('@')) throw new AppError('MESSAGE_NOT_FOUND')
      const states = await readState()
      const st = states[account.email.toLowerCase()]
      if (st && !st.notInvoice.includes(hashOf(sender))) {
        st.notInvoice.push(hashOf(sender))
        await writeState(states)
      }
      await moveMessages(client, ref.folder, [ref.uid], 'INBOX')
      this.mail.notifyChanged(ref.folder)
      this.mail.notifyChanged('INBOX')
      return null
    })
  }
}

async function readState(): Promise<StateFile> {
  try {
    const parsed = JSON.parse(await readFile(statePath(), 'utf8')) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const out: StateFile = {}
    for (const [k, v] of Object.entries(parsed as Record<string, Partial<AccountState>>)) {
      if (!v || typeof v.uidValidity !== 'string' || typeof v.lastUid !== 'number') continue
      out[k] = {
        uidValidity: v.uidValidity,
        lastUid: v.lastUid,
        offered: v.offered === true,
        notInvoice: Array.isArray(v.notInvoice)
          ? v.notInvoice.filter((x): x is string => typeof x === 'string')
          : []
      }
    }
    return out
  } catch {
    return {}
  }
}

async function writeState(state: StateFile): Promise<void> {
  await writeFile(statePath(), JSON.stringify(state), 'utf8')
}
