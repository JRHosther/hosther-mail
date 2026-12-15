import { describe, expect, it } from 'vitest'
import {
  assessMessage,
  claimedBrand,
  listMarker,
  lookalikeOf,
  registrableDomain,
  type MessageFacts
} from '../../src/main/services/mail/phishing'
import { deliveringIp } from '../../src/main/services/mail/sender-auth'

const facts = (over: Partial<MessageFacts>): MessageFacts => ({
  fromName: '',
  fromAddress: 'jan@firma.pl',
  links: [],
  auth: { dmarc: 'unknown' },
  ...over
})

describe('registrableDomain', () => {
  it.each([
    ['mail.pko.pl', 'pko.pl'],
    ['www.allegro.com.pl', 'allegro.com.pl'],
    ['secure.example.co.uk', 'example.co.uk'],
    ['inpost.pl', 'inpost.pl']
  ])('%s -> %s', (host, reg) => expect(registrableDomain(host)).toBe(reg))
})

describe('claimedBrand', () => {
  it('finds a brand in the display name', () => {
    expect(claimedBrand('PKO Bank Polski')?.name).toMatch(/PKO/)
    expect(claimedBrand('InPost – Twoja paczka')?.name).toBe('InPost')
  })
  it('ignores ordinary names and partial words', () => {
    expect(claimedBrand('Anna Kowalska')).toBeNull()
    // "ING" only as a whole word: not in "Marketing"
    expect(claimedBrand('Dział Marketingu')).toBeNull()
  })
})

describe('lookalikeOf', () => {
  it('catches one-letter changes and brand-with-extras domains', () => {
    expect(lookalikeOf('allegr0.pl')?.brand.name).toBe('Allegro')
    expect(lookalikeOf('inpost-paczka.com')?.brand.name).toBe('InPost')
  })
  it('leaves the real domains and short names alone', () => {
    expect(lookalikeOf('allegro.pl')).toBeNull()
    expect(lookalikeOf('mail.allegro.pl')).toBeNull()
    expect(lookalikeOf('plas.pl')).toBeNull()
  })
})

describe('listMarker', () => {
  it('marks a brand name sent from a foreign domain', () => {
    expect(listMarker('PKO Bank Polski', 'alert@pko-secure.xyz')).toBe('danger')
  })
  it('does not mark the brand itself', () => {
    expect(listMarker('PKO Bank Polski', 'powiadomienia@pkobp.pl')).toBeNull()
  })
  it('does not mark a hotel mailbox named after a brand (booking@hotel)', () => {
    expect(listMarker('Recepcja', 'booking@hotelmaraton.pl')).toBeNull()
  })
  it('never marks mail from the own domain', () => {
    expect(listMarker('Booking.com', 'rezerwacje@hotelmaraton.pl', 'hotelmaraton.pl')).toBeNull()
  })
  it('marks punycode senders as caution', () => {
    expect(listMarker('', 'info@xn--pko-7na.pl')).toBe('warn')
  })
})

describe('assessMessage', () => {
  it('ordinary mail gets no warning', () => {
    expect(assessMessage(facts({}))).toBeNull()
  })

  it('DMARC failure with a reject policy is a red warning', () => {
    const w = assessMessage(facts({ auth: { dmarc: 'fail', policy: 'reject' } }))
    expect(w?.level).toBe('danger')
  })

  it('DMARC failure with policy none is not a warning', () => {
    expect(assessMessage(facts({ auth: { dmarc: 'fail', policy: 'none' } }))).toBeNull()
  })

  it('a link shown as a bank but going elsewhere is red, even when authenticated', () => {
    const w = assessMessage(
      facts({
        auth: { dmarc: 'pass' },
        links: [{ href: 'https://pko-logowanie.top/x', text: 'www.pkobp.pl' }]
      })
    )
    expect(w?.level).toBe('danger')
    expect(w?.reasons[0]).toContain('pko-logowanie.top')
  })

  it('an ordinary mismatch or a shortener only counts when the sender is not verified', () => {
    const links = [
      { href: 'https://click.newsletter.com/a', text: 'www.sklep.pl' },
      { href: 'https://bit.ly/abc', text: 'kliknij' }
    ]
    expect(assessMessage(facts({ auth: { dmarc: 'pass' }, links }))).toBeNull()
    const w = assessMessage(facts({ links }))
    expect(w?.level).toBe('warn')
    expect(w?.reasons).toHaveLength(2)
  })

  it('links to Hosther never warn (e.g. a large-file link named after the file)', () => {
    const links = [
      {
        href: 'https://api.hosther.pl/plik/Ab3dEfGh1jKlMn0pQrStUvWxYz012345',
        text: 'd6f40194-be54.mov'
      },
      { href: 'https://hosther.pl/kontakt/', text: 'www.sklep.pl' }
    ]
    expect(assessMessage(facts({ links }))).toBeNull()
    // only the real host counts: a look-alike is still caught
    const fake = [{ href: 'https://hosther.pl.evil.top/plik/x', text: 'hosther.pl' }]
    expect(assessMessage(facts({ links: fake }))).not.toBeNull()
  })

  it('a link to a bare IP address is red', () => {
    const w = assessMessage(
      facts({ links: [{ href: 'http://45.10.20.30/login', text: 'Zaloguj' }] })
    )
    expect(w?.level).toBe('danger')
  })

  it('reply-to on another domain is caution unless verified', () => {
    const f = { fromAddress: 'biuro@firma.pl', replyTo: 'firma.pl@gmail.com' }
    expect(assessMessage(facts(f))?.level).toBe('warn')
    expect(assessMessage(facts({ ...f, auth: { dmarc: 'pass' } }))).toBeNull()
    expect(
      assessMessage(facts({ fromAddress: 'a@firma.pl', replyTo: 'b@mail.firma.pl' }))
    ).toBeNull()
  })

  it('gives at most three reasons, strongest first', () => {
    const w = assessMessage(
      facts({
        fromName: 'mBank',
        fromAddress: 'x@mbank-alert.ru',
        replyTo: 'y@gmail.com',
        links: [
          { href: 'https://bit.ly/a', text: 'tu' },
          { href: 'http://1.2.3.4/', text: 'tu' },
          { href: 'https://evil.example/', text: 'www.mbank.pl' }
        ]
      })
    )
    expect(w?.level).toBe('danger')
    expect(w?.reasons).toHaveLength(3)
    expect(w?.reasons.join(' ')).not.toContain('skracacz')
  })
})

describe('deliveringIp', () => {
  it('takes the first public address, skipping local filter hops', () => {
    const src = [
      'Received: from localhost (localhost [127.0.0.1]) by serwer.hosther.pl; Mon, 1 Dec 2026',
      'Received: from mail-out.example.com (mail-out.example.com [203.0.113.7])',
      '\tby serwer.hosther.pl with ESMTPS; Mon, 1 Dec 2026',
      'Received: from [10.0.0.5] by mail-out.example.com; Mon, 1 Dec 2026',
      'Subject: hej',
      '',
      'Received: from body [198.51.100.1]'
    ].join('\r\n')
    expect(deliveringIp(src)).toBe('203.0.113.7')
  })
  it('returns undefined without Received headers', () => {
    expect(deliveringIp('Subject: x\r\n\r\nbody')).toBeUndefined()
  })
})
