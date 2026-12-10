import { simpleParser } from 'mailparser'
import { describe, expect, it } from 'vitest'
import { mentionsAttachment } from '@shared/attachment-hint'
import { mapSmtpError } from '../../src/main/errors/map-smtp-error'
import { buildMime, envelopeRecipients, newMessageId } from '../../src/main/services/compose/mime'
import {
  htmlToText,
  sanitizeOutgoingHtml,
  splitQuote
} from '../../src/main/services/compose/outgoing-html'
import {
  buildQuote,
  forwardSubject,
  replyRecipients,
  replySubject,
  threadHeaders,
  type OriginalMessage
} from '../../src/main/services/compose/reply'

const addr = (address: string, name = '') => ({ name, address })

const original: OriginalMessage = {
  messageId: '<orig@firma.pl>',
  references: ['<root@firma.pl>'],
  subject: 'Oferta',
  from: [addr('jan@firma.pl', 'Jan Kowalski')],
  replyTo: [],
  to: [addr('ja@hosther.pl'), addr('anna@firma.pl')],
  cc: [addr('Szef@Firma.pl'), addr('ja@hosther.pl')],
  date: new Date(2026, 10, 26, 14, 5),
  html: '<p>Treść</p>'
}

describe('replyRecipients', () => {
  it('replies to the sender only', () => {
    expect(replyRecipients(original, 'ja@hosther.pl', false)).toEqual({
      to: ['jan@firma.pl'],
      cc: []
    })
  })

  it('reply-all adds To and Cc without me and without duplicates', () => {
    expect(replyRecipients(original, 'JA@hosther.pl', true)).toEqual({
      to: ['jan@firma.pl'],
      cc: ['anna@firma.pl', 'Szef@Firma.pl']
    })
  })

  it('uses Reply-To when present', () => {
    const r = replyRecipients(
      { ...original, replyTo: [addr('biuro@firma.pl')] },
      'ja@hosther.pl',
      false
    )
    expect(r.to).toEqual(['biuro@firma.pl'])
  })

  it('replying to my own sent message writes to its recipients', () => {
    const sent = { ...original, from: [addr('ja@hosther.pl')], to: [addr('klient@x.pl')], cc: [] }
    expect(replyRecipients(sent, 'ja@hosther.pl', false).to).toEqual(['klient@x.pl'])
  })
})

describe('subjects and threading', () => {
  it('adds Re:/Fwd: only once', () => {
    expect(replySubject('Oferta')).toBe('Re: Oferta')
    expect(replySubject('RE: Oferta')).toBe('RE: Oferta')
    expect(replySubject('Odp: Oferta')).toBe('Odp: Oferta')
    expect(forwardSubject('Oferta')).toBe('Fwd: Oferta')
    expect(forwardSubject('PD: Oferta')).toBe('PD: Oferta')
  })

  it('builds In-Reply-To and References', () => {
    expect(threadHeaders(original)).toEqual({
      inReplyTo: '<orig@firma.pl>',
      references: ['<root@firma.pl>', '<orig@firma.pl>']
    })
  })
})

describe('buildQuote', () => {
  it('escapes header data and wraps a reply in a blockquote', () => {
    const q = buildQuote('reply', { ...original, from: [addr('x@y.pl', '<b>Zły</b>')] }, '<p>a</p>')
    expect(q).toContain('&lt;b&gt;Zły&lt;/b&gt;')
    expect(q).toContain('<blockquote')
    expect(q).toContain('class="hm-quote"')
    expect(q).toContain('napisał(a):')
  })

  it('forward has a header block and no blockquote', () => {
    const q = buildQuote('forward', original, '<p>a</p>')
    expect(q).toContain('Przekazana wiadomość')
    expect(q).toContain('Temat: Oferta')
    expect(q).not.toContain('<blockquote')
  })
})

describe('sanitizeOutgoingHtml', () => {
  it('removes active content and bad links, keeps good links', async () => {
    const out = await sanitizeOutgoingHtml(
      '<p onclick="x()">Hi <a href="javascript:alert(1)">a</a> <a href="https://hosther.pl" target="_blank">b</a></p><script>x</script>',
      'hosther.pl'
    )
    expect(out.html).not.toMatch(/onclick|javascript:|<script|target=/)
    expect(out.html).toContain('href="https://hosther.pl"')
  })

  it('turns data: images into inline cid attachments', async () => {
    const out = await sanitizeOutgoingHtml(
      '<p><img src="data:image/png;base64,iVBORw0KGgo="></p>',
      'hosther.pl'
    )
    expect(out.inline).toHaveLength(1)
    expect(out.inline[0]?.contentType).toBe('image/png')
    expect(out.html).toContain(`src="cid:${out.inline[0]?.cid}"`)
  })

  it('keeps the quoted original style blocks', async () => {
    const out = await sanitizeOutgoingHtml(
      '<html><head><style>p{color:red}</style></head><body><p>x</p></body></html>',
      'hosther.pl'
    )
    expect(out.html).toContain('p{color:red}')
  })
})

describe('htmlToText', () => {
  it('renders paragraphs, lists, links and quotes as text', async () => {
    const text = await htmlToText(
      '<p>Dzień dobry,</p><ul><li>jeden</li><li>dwa</li></ul><p>Zobacz <a href="https://hosther.pl/x">tutaj</a>.</p>' +
        '<blockquote><p>Stara treść</p></blockquote>'
    )
    expect(text).toBe(
      'Dzień dobry,\n- jeden\n- dwa\nZobacz tutaj (https://hosther.pl/x).\n> Stara treść'
    )
  })
})

describe('splitQuote', () => {
  it('separates the editable text from the quote', async () => {
    const quote = buildQuote('reply', original, '<p>Stara</p>')
    const { body, quote: q } = await splitQuote(`<p>Nowa</p>${quote}`)
    expect(body).toBe('<p>Nowa</p>')
    expect(q).toContain('Stara')
  })

  it('returns everything as body when there is no quote', async () => {
    expect(await splitQuote('<p>x</p>')).toEqual({ body: '<p>x</p>', quote: null, signature: null })
  })
})

describe('buildMime', () => {
  const msg = {
    from: { name: 'Jędrzej Ryster', address: 'ja@hosther.pl' },
    to: ['jan@firma.pl'],
    cc: [],
    bcc: ['ukryty@firma.pl'],
    subject: 'Zażółć gęślą jaźń',
    html: '<p>Cześć</p>',
    text: 'Cześć',
    inReplyTo: '<orig@firma.pl>',
    references: ['<root@firma.pl>', '<orig@firma.pl>'],
    attachments: [
      { filename: 'Faktura ąę.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF') }
    ],
    inline: [],
    messageId: newMessageId('ja@hosther.pl'),
    date: new Date('2026-11-27T10:00:00Z')
  }

  it('produces a message that parses back with Polish text intact', async () => {
    const parsed = await simpleParser(await buildMime(msg, false))
    expect(parsed.subject).toBe('Zażółć gęślą jaźń')
    expect(parsed.from?.value[0]?.name).toBe('Jędrzej Ryster')
    expect(parsed.inReplyTo).toBe('<orig@firma.pl>')
    expect(parsed.attachments[0]?.filename).toBe('Faktura ąę.pdf')
    expect(parsed.messageId).toBe(msg.messageId)
  })

  it('hides Bcc from the sent message but keeps it in the saved copy', async () => {
    expect((await buildMime(msg, false)).toString()).not.toMatch(/^bcc:/im)
    expect((await buildMime(msg, true)).toString()).toMatch(/^bcc: ukryty@firma\.pl/im)
  })

  it('envelope includes every recipient once', () => {
    expect(
      envelopeRecipients({ to: ['a@x.pl'], cc: ['A@x.pl', 'b@x.pl'], bcc: ['c@x.pl'] })
    ).toEqual(['a@x.pl', 'b@x.pl', 'c@x.pl'])
  })
})

describe('mapSmtpError', () => {
  it('maps the common SMTP failures', () => {
    expect(mapSmtpError({ code: 'EAUTH', responseCode: 535 }, true)).toBe('SMTP_AUTH_FAILED')
    expect(mapSmtpError({ code: 'EENVELOPE', responseCode: 550, command: 'RCPT TO' }, true)).toBe(
      'RECIPIENT_REJECTED'
    )
    expect(mapSmtpError({ code: 'EMESSAGE', responseCode: 552 }, true)).toBe('SEND_TOO_LARGE')
    expect(mapSmtpError({ code: 'EMESSAGE', responseCode: 451 }, true)).toBe('SEND_TEMPORARY')
    expect(mapSmtpError({ code: 'ETIMEDOUT' }, true)).toBe('TIMEOUT')
    expect(mapSmtpError({ code: 'ECONNECTION' }, false)).toBe('OFFLINE')
    expect(mapSmtpError({ code: 'ESOCKET', cause: { code: 'CERT_HAS_EXPIRED' } }, true)).toBe(
      'TLS_ERROR'
    )
  })
})

describe('mentionsAttachment', () => {
  it.each(['W załączniku przesyłam fakturę', 'Załączam ofertę', 'zalaczam plik', 'see attached'])(
    'detects "%s"',
    (t) => expect(mentionsAttachment(t)).toBe(true)
  )
  it.each([
    'Dołączam umowę do podpisu',
    'dołączyłam zdjęcia z wizyty',
    'Przesyłam fakturę za listopad',
    'wysyłam Pani skan dowodu',
    'Przekazuję raport miesięczny',
    'Wszystko jest w pliku',
    'cennik w PDF',
    'please find the offer enclosed'
  ])('detects "%s"', (t) => expect(mentionsAttachment(t)).toBe(true))
  it.each([
    'Dzień dobry, dziękuję za spotkanie.',
    'Dołącz do nas na spotkaniu w piątek!',
    'Przesyłam serdeczne pozdrowienia',
    'Wysyłam potwierdzenie rezerwacji telefonicznie jutro'
  ])('ignores "%s"', (t) => expect(mentionsAttachment(t)).toBe(false))
})
