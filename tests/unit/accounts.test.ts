import { beforeEach, describe, expect, it, vi } from 'vitest'

// Several mailboxes in one program (M16): add, limit, switch, log out, saved state.

/** email -> what logging in does */
let behaviour: Record<string, 'ok' | 'auth'> = {}
let unseen: Record<string, number> = {}
type Stored = { accounts: { email: string; password: string }[]; active: string } | null
let saved: Stored = null
let stored: Stored = null
let cleared = 0

vi.mock('electron', () => ({
  app: { getPath: () => '.' },
  dialog: {},
  net: { isOnline: () => true }
}))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined },
  registerSecret: () => undefined,
  forgetSecrets: () => undefined
}))
vi.mock('../../src/main/services/auth/credential-store', () => ({
  loadAccounts: async () => stored,
  saveAccounts: async (s: Stored) => {
    saved = JSON.parse(JSON.stringify(s))
    return true
  },
  clearAccounts: async () => {
    cleared++
    saved = null
  }
}))
vi.mock('../../src/main/services/mail/mail-routes', () => ({
  loadRoute: async () => null,
  saveRoute: async () => undefined,
  clearRoute: async () => undefined
}))
const watched: string[] = []
vi.mock('../../src/main/services/mail/inbox-watcher', () => ({
  InboxWatcher: class {
    start(a: { email: string }) {
      watched.push(a.email)
    }
    stop() {}
    wake() {}
  }
}))
vi.mock('../../src/main/services/mail/imap-client', () => ({
  createImapClient: (_server: unknown, email: string) => ({
    usable: true,
    on: () => undefined,
    logout: async () => undefined,
    close: () => undefined,
    status: async () => ({ unseen: unseen[email] ?? 0 }),
    connect: async () => {
      if ((behaviour[email] ?? 'ok') === 'auth') {
        throw Object.assign(new Error('auth'), { authenticationFailed: true })
      }
    }
  }),
  fetchMessageSource: async () => undefined,
  listFolders: async () => [],
  listMessages: async () => undefined,
  markSeen: async () => undefined
}))

const { MailSession } = await import('../../src/main/services/mail/mail-session')

const HOSTHER = {
  imapHost: 'serwer.hosther.pl',
  imapPort: 993,
  smtpHost: 'serwer.hosther.pl',
  smtpPort: 465
} as const

function setup() {
  const resolver = {
    lookup: async () => ({ status: 'hosted' as const, server: HOSTHER, addresses: [] }),
    serverForAccount: () => HOSTHER
  }
  const cache = { clear: vi.fn<() => void>() }
  const events = {
    changed: () => undefined,
    connection: () => undefined,
    sessionExpired: vi.fn<(info: { email: string; next: string | null }) => void>(),
    accounts: vi.fn<(list: unknown[]) => void>()
  }
  const starts = vi.fn<() => void>()
  const leaves = vi.fn<() => void>()
  const s = new MailSession(resolver, cache as never, events)
  s.onSessionStart(starts)
  s.onLogout(leaves)
  return { s, cache, events, starts, leaves }
}

beforeEach(() => {
  behaviour = {}
  unseen = {}
  saved = null
  stored = null
  cleared = 0
  watched.length = 0
})

describe('several mailboxes', () => {
  it('adds a second mailbox, shows it and keeps the first logged in', async () => {
    const { s, starts, leaves } = setup()
    expect(await s.login('anna@firma.pl', 'a')).toEqual({
      ok: true,
      data: { loggedIn: true, email: 'anna@firma.pl' }
    })
    expect(await s.addAccount('kontakt@firma.pl', 'k')).toMatchObject({ ok: true })
    expect(s.currentAccount?.email).toBe('kontakt@firma.pl')
    expect(s.accountEmails).toEqual(['anna@firma.pl', 'kontakt@firma.pl'])
    expect(saved).toEqual({
      accounts: [
        { email: 'anna@firma.pl', password: 'a' },
        { email: 'kontakt@firma.pl', password: 'k' }
      ],
      active: 'kontakt@firma.pl'
    })
    expect(starts).toHaveBeenCalledTimes(2)
    expect(leaves).toHaveBeenCalledTimes(1)
    expect(watched).toEqual(['anna@firma.pl', 'kontakt@firma.pl'])
  })

  it('refuses the same mailbox twice and a sixth one, before going to the server', async () => {
    const { s } = setup()
    for (const n of [1, 2, 3, 4, 5]) await s.addAccount(`u${n}@firma.pl`, 'x')
    expect(await s.addAccount('U1@firma.pl', 'x')).toEqual({ ok: false, code: 'ACCOUNT_EXISTS' })
    behaviour['u6@firma.pl'] = 'auth'
    expect(await s.addAccount('u6@firma.pl', 'x')).toEqual({ ok: false, code: 'ACCOUNT_LIMIT' })
    expect(s.accountEmails).toHaveLength(5)
  })

  it('a wrong password for a new mailbox changes nothing', async () => {
    const { s } = setup()
    await s.login('anna@firma.pl', 'a')
    behaviour['kontakt@firma.pl'] = 'auth'
    expect(await s.addAccount('kontakt@firma.pl', 'zle')).toEqual({
      ok: false,
      code: 'AUTH_FAILED'
    })
    expect(s.currentAccount?.email).toBe('anna@firma.pl')
    expect(s.accountEmails).toEqual(['anna@firma.pl'])
  })

  it('switches between mailboxes and remembers the shown one', async () => {
    const { s, cache } = setup()
    await s.login('anna@firma.pl', 'a')
    await s.addAccount('kontakt@firma.pl', 'k')
    cache.clear.mockClear()
    expect(await s.switchAccount('ANNA@firma.pl')).toMatchObject({
      ok: true,
      data: { email: 'anna@firma.pl' }
    })
    expect(s.currentAccount?.email).toBe('anna@firma.pl')
    expect(saved?.active).toBe('anna@firma.pl')
    expect(cache.clear).toHaveBeenCalled()
    expect(await s.switchAccount('obcy@firma.pl')).toEqual({ ok: false, code: 'NOT_LOGGED_IN' })
  })

  it('logging out of the shown mailbox shows the next one; the last one ends at login', async () => {
    const { s } = setup()
    await s.login('anna@firma.pl', 'a')
    await s.addAccount('kontakt@firma.pl', 'k')
    expect(await s.logout()).toEqual({
      ok: true,
      data: { loggedIn: true, email: 'anna@firma.pl' }
    })
    expect(saved?.accounts.map((a) => a.email)).toEqual(['anna@firma.pl'])
    expect(cleared).toBe(0)
    expect(await s.logout()).toEqual({ ok: true, data: { loggedIn: false } })
    expect(s.hasAccounts).toBe(false)
    expect(cleared).toBe(1)
  })

  it('restores every saved mailbox and shows the one shown last', async () => {
    stored = {
      accounts: [
        { email: 'anna@firma.pl', password: 'a' },
        { email: 'kontakt@firma.pl', password: 'k' }
      ],
      active: 'kontakt@firma.pl'
    }
    const { s } = setup()
    const [first, second] = await Promise.all([s.getSession(), s.getSession()])
    expect(first).toEqual({ ok: true, data: { loggedIn: true, email: 'kontakt@firma.pl' } })
    expect(second).toEqual(first)
    expect(s.accountEmails).toEqual(['anna@firma.pl', 'kontakt@firma.pl'])
  })

  it('counts unread mail of every mailbox for the switcher', async () => {
    unseen = { 'anna@firma.pl': 3, 'kontakt@firma.pl': 0 }
    const { s, events } = setup()
    await s.login('anna@firma.pl', 'a')
    await s.addAccount('kontakt@firma.pl', 'k')
    await vi.waitFor(() =>
      expect(s.accounts()).toEqual([
        { email: 'anna@firma.pl', unread: 3, active: false },
        { email: 'kontakt@firma.pl', unread: 0, active: true }
      ])
    )
    expect(events.accounts).toHaveBeenCalled()
  })

  it('a mailbox whose password stopped working is logged out; the window is told', async () => {
    const { s, events } = setup()
    await s.login('anna@firma.pl', 'a')
    await s.addAccount('kontakt@firma.pl', 'k')
    behaviour['kontakt@firma.pl'] = 'auth'
    // Its connection drops; the next operation has to log in again and fails.
    ;(s as unknown as { conns: { client: unknown }[] }).conns[1]!.client = null
    expect(await s.withClient('listFolders', async () => 1)).toEqual({
      ok: false,
      code: 'SESSION_EXPIRED'
    })
    expect(events.sessionExpired).toHaveBeenCalledWith({
      email: 'kontakt@firma.pl',
      next: 'anna@firma.pl'
    })
    expect(s.currentAccount?.email).toBe('anna@firma.pl')
    expect(saved?.accounts.map((a) => a.email)).toEqual(['anna@firma.pl'])
  })
})
