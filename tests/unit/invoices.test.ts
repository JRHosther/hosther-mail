import { describe, expect, it } from 'vitest'
import { attachmentsOf, looksLikeInvoice } from '../../src/main/services/mail/invoices'

const pdf = (filename: string) => ({ filename, type: 'application/pdf' })
const facts = (
  subject: string,
  attachments = [pdf('dokument.pdf')],
  fromAddress = 'biuro@sklep.pl'
) => ({
  subject,
  fromAddress,
  attachments
})

describe('looksLikeInvoice', () => {
  it.each([
    'Faktura VAT 12/2026',
    'Faktura nr FV/2026/12/045',
    'FV 123/12/2026',
    'Przesyłamy fakturę za grudzień',
    'Rachunek za usługi',
    'Invoice #4411',
    'e-Faktura od PGE'
  ])('subject "%s" with a PDF is an invoice', (subject) => {
    expect(looksLikeInvoice(facts(subject))).toBe(true)
  })

  it('an invoice word in the file name counts too', () => {
    expect(looksLikeInvoice(facts('Dokumenty do zamówienia 4411', [pdf('Faktura_4411.pdf')]))).toBe(
      true
    )
    expect(
      looksLikeInvoice(facts('Zamówienie', [{ filename: 'FV_2026_12.xml', type: 'text/xml' }]))
    ).toBe(true)
  })

  it('invoicing systems count without an attachment (download link)', () => {
    expect(looksLikeInvoice(facts('Nowa faktura do pobrania', [], 'noreply@fakturownia.pl'))).toBe(
      true
    )
  })

  it.each([
    ['no attachment', facts('Faktura za grudzień', [])],
    [
      'a picture, not a document',
      facts('Faktura', [{ filename: 'faktura.jpg', type: 'image/jpeg' }])
    ],
    ['asking for an invoice', facts('Prośba o fakturę', [pdf('zamowienie.pdf')])],
    ['a conversation about it', facts('Re: Faktura 12/2026')],
    ['a reply in Polish clients', facts('Odp: Faktura 12/2026')],
    ['an ordinary PDF', facts('Oferta na wesele', [pdf('oferta.pdf')])],
    [
      '"profaktura"-free words like "manufaktura" still need a document',
      facts('Manufaktura czekolady — nowości', [])
    ],
    ['an invoicing system without the word', facts('Witamy w systemie', [], 'noreply@ifirma.pl')]
  ])('%s is not an invoice', (_name, f) => {
    expect(looksLikeInvoice(f)).toBe(false)
  })
})

describe('attachmentsOf', () => {
  it('lists attached files from a nested body structure, skipping inline images', () => {
    const tree = {
      type: 'multipart/mixed',
      childNodes: [
        {
          type: 'multipart/related',
          childNodes: [
            { type: 'text/html' },
            { type: 'image/png', disposition: 'inline', parameters: { name: 'logo.png' } }
          ]
        },
        {
          type: 'application/pdf',
          disposition: 'attachment',
          dispositionParameters: { filename: 'FV_1.pdf' }
        },
        { type: 'application/octet-stream', parameters: { name: 'umowa.pdf' } }
      ]
    }
    expect(attachmentsOf(tree)).toEqual([
      { filename: 'FV_1.pdf', type: 'application/pdf' },
      { filename: 'umowa.pdf', type: 'application/octet-stream' }
    ])
  })
  it('handles a message without structure', () => {
    expect(attachmentsOf(undefined)).toEqual([])
  })
})
