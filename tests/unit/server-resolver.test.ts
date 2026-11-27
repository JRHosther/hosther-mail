import { describe, expect, it } from 'vitest'
import {
  domainOf,
  parseServerMap,
  StaticServerResolver
} from '../../src/main/services/server-resolver'

describe('parseServerMap', () => {
  it('parses entries and normalizes case and whitespace', () => {
    const { map, invalid } = parseServerMap(
      ' Firma.PL = srv1.hosther.pl , sklep.pl=srv2.hosther.pl'
    )
    expect(invalid).toEqual([])
    expect(map.get('firma.pl')).toBe('srv1.hosther.pl')
    expect(map.get('sklep.pl')).toBe('srv2.hosther.pl')
  })

  it('rejects entries that are not plain hostnames', () => {
    const { map, invalid } = parseServerMap(
      'a.pl=evil.com:25,b.pl=https://x.pl,c.pl,d.pl=x.pl=y.pl,e.pl=-bad.pl'
    )
    expect(map.size).toBe(0)
    expect(invalid).toHaveLength(5)
  })

  it('handles empty and missing input', () => {
    expect(parseServerMap(undefined).map.size).toBe(0)
    expect(parseServerMap('').map.size).toBe(0)
  })
})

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

describe('StaticServerResolver', () => {
  const resolver = new StaticServerResolver(new Map([['firma.pl', 'srv1.hosther.pl']]))

  it('resolves known domains to TLS port 993', async () => {
    expect(await resolver.resolve('jan@firma.pl')).toEqual({
      imapHost: 'srv1.hosther.pl',
      imapPort: 993,
      smtpHost: 'srv1.hosther.pl',
      smtpPort: 465
    })
  })

  it('returns null for domains outside Hosther', async () => {
    expect(await resolver.resolve('jan@gmail.com')).toBeNull()
  })
})
