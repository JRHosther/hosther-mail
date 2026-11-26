import { describe, expect, it } from 'vitest'
import { assessLink } from '../../src/main/services/mail/links'

describe('assessLink', () => {
  it('flags text that names a different site than the target', () => {
    const r = assessLink('https://evil.example/login', 'www.mbank.pl')
    expect(r.mismatch).toBe(true)
    expect(r.shownHost).toBe('mbank.pl')
    expect(r.realHost).toBe('evil.example')
  })

  it('flags full URLs in text that point elsewhere', () => {
    expect(assessLink('https://evil.example', 'https://hosther.pl/panel').mismatch).toBe(true)
  })

  it('accepts matching hosts, www and subdomains', () => {
    expect(assessLink('https://www.hosther.pl/x', 'hosther.pl').mismatch).toBe(false)
    expect(assessLink('https://panel.hosther.pl/', 'hosther.pl').mismatch).toBe(false)
    expect(assessLink('https://hosther.pl/', 'HOSTHER.PL').mismatch).toBe(false)
  })

  it('does not flag ordinary link text', () => {
    expect(assessLink('https://hosther.pl/faktura', 'Zobacz fakturę').mismatch).toBe(false)
    expect(assessLink('https://hosther.pl/', '').mismatch).toBe(false)
  })

  it('does not treat a subdomain look-alike as matching', () => {
    // "mbank.pl.evil.example" does not end with ".mbank.pl"
    expect(assessLink('https://mbank.pl.evil.example/', 'mbank.pl').mismatch).toBe(true)
  })

  it('detects punycode hosts', () => {
    expect(assessLink('https://xn--mbnk-qqa.pl/', 'kliknij').punycode).toBe(true)
  })

  it('only allows http, https and mailto', () => {
    expect(assessLink('https://a.pl', 'x').openable).toBe(true)
    expect(assessLink('mailto:jan@a.pl', 'x').openable).toBe(true)
    expect(assessLink('file:///C:/x', 'x').openable).toBe(false)
    expect(assessLink('javascript:alert(1)', 'x').openable).toBe(false)
    expect(assessLink('not a url', 'x').openable).toBe(false)
  })
})
