import { beforeEach, describe, expect, it, vi } from 'vitest'

// Login falls back to the customer's own domain name when the Hosther server's name
// cannot be reached (a company network letting only known names through).

const connects: string[] = []
/** host -> what connecting there does */
let behaviour: Record<string, 'ok' | 'timeout' | 'auth'> = {}
let routes: Record<string, { host: string; addresses: string[] }> = {}
let dnsAnswers: Record<string, string[]> = {}

vi.mock('electron', () => ({
  app: { getPath: () => '.' },
  dialog: {},
  net: { isOnline: () => true }
}))
vi.mock('node:dns/promises', () => ({
  lookup: async (host: string) => {
    const found = dnsAnswers[host]
    if (!found) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
    return found.map((address) => ({ address, family: 4 }))
  }
}))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined },
  registerSecret: () => undefined,
  forgetSecrets: () => undefined
}))
vi.mock('../../src/main/services/auth/credential-store', () => ({
  loadAccounts: async () => null,
  saveAccounts: async () => true,
  clearAccounts: async () => undefined
}))
vi.mock('../../src/main/services/mail/mail-routes', () => ({
  loadRoute: async (email: string) => routes[email] ?? null,
  saveRoute: async (email: string, r: { host: string; addresses: string[] }) => {
    routes[email] = r
  },
  clearRoute: async (email: string) => {
    delete routes[email]
  }
}))
vi.mock('../../src/main/services/mail/inbox-watcher', () => ({
  InboxWatcher: class {
    start() {}
    stop() {}
    wake() {}
  }
}))
vi.mock('../../src/main/services/mail/imap-client', () => ({
  createImapClient: (server: { imapHost: string }) => ({
    on: () => undefined,
    logout: async () => undefined,
    close: () => undefined,
    connect: async () => {
      connects.push(server.imapHost)
      const b = behaviour[server.imapHost] ?? 'timeout'
      if (b === 'timeout') throw Object.assign(new Error('timed out'), { code: 'CONNECT_TIMEOUT' })
      if (b === 'auth') throw Object.assign(new Error('auth'), { authenticationFailed: true })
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
const IP = '49.13.223.223'

function session(lookup: 'hosted' | 'unavailable' = 'hosted') {
  const resolver = {
    lookup: async () =>
      lookup === 'hosted'
        ? { status: 'hosted' as const, server: HOSTHER, addresses: [IP] }
        : { status: 'unavailable' as const, fallback: HOSTHER },
    serverForAccount: () => HOSTHER
  }
  const cache = { clear: () => undefined } as never
  const events = {
    changed: () => undefined,
    connection: () => undefined,
    sessionExpired: () => undefined,
    accounts: () => undefined
  }
  return new MailSession(resolver, cache, events)
}

beforeEach(() => {
  connects.length = 0
  behaviour = {}
  routes = {}
  dnsAnswers = { 'hotel.pl': [IP] }
})

describe('login route', () => {
  it('uses the Hosther server when it answers, and forgets an old route', async () => {
    behaviour = { 'serwer.hosther.pl': 'ok' }
    routes['jan@hotel.pl'] = { host: 'hotel.pl', addresses: [IP] }
    const s = session()
    expect(await s.login('jan@hotel.pl', 'pw')).toMatchObject({ ok: true })
    expect(connects).toEqual(['serwer.hosther.pl'])
    expect(s.currentAccount?.server.imapHost).toBe('serwer.hosther.pl')
    expect(routes['jan@hotel.pl']).toBeUndefined()
  })

  it('falls back to the customer domain when the server name is blocked, and remembers it', async () => {
    behaviour = { 'serwer.hosther.pl': 'timeout', 'hotel.pl': 'ok' }
    const s = session()
    expect(await s.login('jan@hotel.pl', 'pw')).toMatchObject({ ok: true })
    expect(connects).toEqual(['serwer.hosther.pl', 'hotel.pl'])
    expect(s.currentAccount?.server).toMatchObject({ imapHost: 'hotel.pl', smtpHost: 'hotel.pl' })
    expect(routes['jan@hotel.pl']).toEqual({ host: 'hotel.pl', addresses: [IP] })
  })

  it('never tries a second time after a wrong password (no extra failed logins)', async () => {
    behaviour = { 'serwer.hosther.pl': 'auth', 'hotel.pl': 'ok' }
    expect(await session().login('jan@hotel.pl', 'zle')).toEqual({ ok: false, code: 'AUTH_FAILED' })
    expect(connects).toEqual(['serwer.hosther.pl'])
  })

  it('does not use a domain that leads to another server', async () => {
    dnsAnswers = { 'hotel.pl': ['1.2.3.4'] }
    behaviour = { 'serwer.hosther.pl': 'timeout', 'hotel.pl': 'ok' }
    expect(await session().login('jan@hotel.pl', 'pw')).toEqual({ ok: false, code: 'TIMEOUT' })
    expect(connects).toEqual(['serwer.hosther.pl'])
  })

  it('reports a wrong password found on the second route', async () => {
    behaviour = { 'serwer.hosther.pl': 'timeout', 'hotel.pl': 'auth' }
    expect(await session().login('jan@hotel.pl', 'zle')).toEqual({ ok: false, code: 'AUTH_FAILED' })
  })

  it('with the lookup service down, uses the addresses remembered from an earlier login', async () => {
    routes['jan@hotel.pl'] = { host: 'hotel.pl', addresses: [IP] }
    behaviour = { 'serwer.hosther.pl': 'timeout', 'hotel.pl': 'ok' }
    expect(await session('unavailable').login('jan@hotel.pl', 'pw')).toMatchObject({ ok: true })
    expect(connects).toEqual(['serwer.hosther.pl', 'hotel.pl'])
  })
})
