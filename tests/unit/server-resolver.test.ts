import { describe, expect, it } from 'vitest'
import { addDay, apiBaseUrl, HostherApiClient } from '../../src/main/services/hosther-api/client'
import {
  ApiServerResolver,
  customerDomainServer,
  domainOf
} from '../../src/main/services/server-resolver'

type Reply = { status: number; body?: unknown } | Error

function fakeFetch(reply: Reply) {
  const calls: { url: string; init: Record<string, unknown> }[] = []
  const fn = async (url: string, init: Record<string, unknown>) => {
    calls.push({ url, init })
    if (reply instanceof Error) throw reply
    return { status: reply.status, json: async () => reply.body ?? {} }
  }
  return { fn, calls }
}

const SERVER = {
  imapHost: 'serwer.hosther.pl',
  imapPort: 993,
  smtpHost: 'serwer.hosther.pl',
  smtpPort: 465
}

describe('domainOf', () => {
  it('extracts the lower-cased domain', () => {
    expect(domainOf('Jan@Firma.PL')).toBe('firma.pl')
  })
  it('returns null for malformed addresses', () => {
    expect(domainOf('jan')).toBeNull()
    expect(domainOf('@firma.pl')).toBeNull()
    expect(domainOf('jan@')).toBeNull()
  })
})

describe('ApiServerResolver', () => {
  const make = (reply: Reply, allowed = ['serwer.hosther.pl']) => {
    const f = fakeFetch(reply)
    return { r: new ApiServerResolver('https://api.hosther.pl', f.fn, allowed), calls: f.calls }
  }

  it('asks the API with the ASCII domain and accepts an allowed server', async () => {
    const { r, calls } = make({ status: 200, body: { server: 'serwer.hosther.pl' } })
    expect(await r.lookup('jan@Żabka.pl')).toEqual({
      status: 'hosted',
      server: SERVER,
      addresses: []
    })
    expect(calls[0]?.url).toBe('https://api.hosther.pl/v1/resolve?domain=xn--abka-99a.pl')
  })

  it('reports domains the API does not know', async () => {
    const { r } = make({ status: 404 })
    expect(await r.lookup('jan@gmail.com')).toEqual({ status: 'notHosted' })
  })

  it('never connects to a server outside the built-in list', async () => {
    const { r } = make({ status: 200, body: { server: 'evil.example.com' } })
    expect(await r.lookup('jan@firma.pl')).toEqual({ status: 'unavailable', fallback: SERVER })
    const multi = make({ status: 200, body: { server: 'evil.example.com' } }, [
      'a.hosther.pl',
      'b.hosther.pl'
    ])
    expect(await multi.r.lookup('jan@firma.pl')).toEqual({ status: 'unavailable', fallback: null })
  })

  it('falls back to the single Hosther server when the API is down', async () => {
    expect(await make(new Error('ECONNREFUSED')).r.lookup('jan@firma.pl')).toEqual({
      status: 'unavailable',
      fallback: SERVER
    })
    expect(await make({ status: 503 }).r.lookup('jan@firma.pl')).toMatchObject({
      status: 'unavailable'
    })
  })

  it('restores a saved account without any network call', () => {
    const { r, calls } = make(new Error('offline'))
    expect(r.serverForAccount('jan@firma.pl')).toEqual(SERVER)
    expect(calls).toHaveLength(0)
  })

  it('does not ask about malformed addresses', async () => {
    const { r, calls } = make({ status: 200, body: { server: 'serwer.hosther.pl' } })
    expect(await r.lookup('jan@')).toEqual({ status: 'notHosted' })
    expect(calls).toHaveLength(0)
  })
})

describe('apiBaseUrl', () => {
  it('defaults to api.hosther.pl and accepts only https or local http overrides', () => {
    expect(apiBaseUrl(undefined)).toBe('https://api.hosther.pl')
    expect(apiBaseUrl('http://127.0.0.1:3000/')).toBe('http://127.0.0.1:3000')
    expect(apiBaseUrl('https://staging-api.hosther.pl')).toBe('https://staging-api.hosther.pl')
    expect(apiBaseUrl('http://evil.example.com')).toBe('https://api.hosther.pl')
    expect(apiBaseUrl('nonsense')).toBe('https://api.hosther.pl')
  })
})

describe('HostherApiClient.changePassword', () => {
  const client = (reply: Reply, online = true) => {
    const f = fakeFetch(reply)
    return { c: new HostherApiClient('https://api.hosther.pl', f.fn, () => online), calls: f.calls }
  }

  it('posts JSON to the password endpoint', async () => {
    const { c, calls } = client({ status: 200, body: { ok: true, settingsIntact: true } })
    expect(await c.changePassword('jan@firma.pl', 'Stare1!aa', 'Nowe2#bbb')).toEqual({
      ok: true,
      data: { settingsIntact: true }
    })
    expect(calls[0]?.url).toBe('https://api.hosther.pl/v1/mailbox/password')
    expect(calls[0]?.init.method).toBe('POST')
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      email: 'jan@firma.pl',
      currentPassword: 'Stare1!aa',
      newPassword: 'Nowe2#bbb'
    })
  })

  it('maps backend errors to plain-language codes', async () => {
    const code = async (reply: Reply, online = true) => {
      const res = await client(reply, online).c.changePassword('a@b.pl', 'x', 'y')
      return res.ok ? 'ok' : res.code
    }
    expect(await code({ status: 401, body: { error: 'AUTH_FAILED' } })).toBe(
      'CURRENT_PASSWORD_WRONG'
    )
    expect(await code({ status: 422, body: { error: 'WEAK_PASSWORD' } })).toBe('PASSWORD_TOO_WEAK')
    expect(await code({ status: 422, body: { error: 'SAME_PASSWORD' } })).toBe('PASSWORD_SAME')
    expect(await code({ status: 429, body: { error: 'RATE_LIMITED' } })).toBe('TOO_MANY_ATTEMPTS')
    expect(await code({ status: 503, body: { error: 'UNAVAILABLE' } })).toBe('PANEL_UNAVAILABLE')
    expect(await code(new Error('ECONNREFUSED'))).toBe('PANEL_UNAVAILABLE')
    expect(await code(new Error('ENOTFOUND'), false)).toBe('OFFLINE')
  })
})

describe('HostherApiClient: autoreply and forwarding', () => {
  const settingsReply = (endDate: string | null) => ({
    status: 200,
    body: {
      ok: true,
      autoresponder: { enabled: true, text: 'Urlop', endDate },
      forwarding: { enabled: true, addresses: ['a@gmail.com'] },
      settingsIntact: true
    }
  })

  it('sends Plesk the day after the last reply day, and shows it back as the last day', async () => {
    const f = fakeFetch(settingsReply('2027-01-01'))
    const c = new HostherApiClient('https://api.hosther.pl', f.fn, () => true)
    const res = await c.setAutoreply('jan@firma.pl', 'pw', {
      enabled: true,
      text: 'Urlop',
      lastDay: '2026-12-31'
    })
    expect(JSON.parse(String(f.calls[0]?.init.body))).toMatchObject({ endDate: '2027-01-01' })
    expect(res).toEqual({
      ok: true,
      data: {
        autoreply: { enabled: true, text: 'Urlop', lastDay: '2026-12-31' },
        forwarding: ['a@gmail.com'],
        recovery: null
      }
    })
  })

  it('reads settings, treating disabled forwarding as none', async () => {
    const f = fakeFetch({
      status: 200,
      body: {
        autoresponder: { enabled: false, text: '', endDate: null },
        forwarding: { enabled: false, addresses: ['stary@gmail.com'] }
      }
    })
    const res = await new HostherApiClient('https://api.hosther.pl', f.fn, () => true).getSettings(
      'jan@firma.pl',
      'pw'
    )
    expect(res).toEqual({
      ok: true,
      data: {
        autoreply: { enabled: false, text: '', lastDay: null },
        forwarding: [],
        recovery: null
      }
    })
  })

  it('maps settings errors', async () => {
    const c = (reply: Reply) =>
      new HostherApiClient('https://api.hosther.pl', fakeFetch(reply).fn, () => true)
    const r1 = await c({ status: 422, body: { error: 'FORWARD_TO_SELF' } }).setForwarding(
      'a@b.pl',
      'pw',
      ['a@b.pl']
    )
    const r2 = await c({ status: 422, body: { error: 'INVALID_DATE' } }).setAutoreply(
      'a@b.pl',
      'pw',
      {
        enabled: true,
        text: 'x',
        lastDay: '2020-01-01'
      }
    )
    expect(r1).toEqual({ ok: false, code: 'FORWARD_TO_SELF' })
    expect(r2).toEqual({ ok: false, code: 'DATE_IN_PAST' })
  })

  it('adds days across month and year ends', () => {
    expect(addDay('2026-12-31')).toBe('2027-01-01')
    expect(addDay('2028-03-01', -1)).toBe('2028-02-29')
  })
})

describe('customer domain as a route to the Hosther server', () => {
  const HOSTHER = ['49.13.223.223']
  const dns = (map: Record<string, string[]>) => async (h: string) => {
    if (!map[h]) throw new Error('ENOTFOUND')
    return map[h]
  }

  it('reads the server addresses from the lookup answer, valid IPs only', async () => {
    const f = fakeFetch({
      status: 200,
      body: { server: 'serwer.hosther.pl', addresses: ['49.13.223.223', 'nonsense', 7] }
    })
    const r = new ApiServerResolver('https://api.hosther.pl', f.fn)
    expect(await r.lookup('jan@hotel.pl')).toMatchObject({ addresses: ['49.13.223.223'] })
  })

  it('uses the domain name when it leads to the Hosther server', async () => {
    const s = await customerDomainServer(
      'Marketing@Hotel.pl',
      HOSTHER,
      dns({ 'hotel.pl': ['49.13.223.223'] })
    )
    expect(s).toEqual({ imapHost: 'hotel.pl', imapPort: 993, smtpHost: 'hotel.pl', smtpPort: 465 })
  })

  it('never when the domain leads elsewhere, does not resolve, or addresses are unknown', async () => {
    expect(
      await customerDomainServer('a@hotel.pl', HOSTHER, dns({ 'hotel.pl': ['1.2.3.4'] }))
    ).toBeNull()
    expect(await customerDomainServer('a@hotel.pl', HOSTHER, dns({}))).toBeNull()
    expect(
      await customerDomainServer('a@hotel.pl', [], dns({ 'hotel.pl': ['49.13.223.223'] }))
    ).toBeNull()
  })

  it('never for the Hosther server name itself or malformed addresses', async () => {
    const any = dns({ 'serwer.hosther.pl': HOSTHER })
    expect(await customerDomainServer('a@serwer.hosther.pl', HOSTHER, any)).toBeNull()
    expect(await customerDomainServer('a@', HOSTHER, any)).toBeNull()
  })
})
