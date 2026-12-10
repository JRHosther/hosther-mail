// Recognizes mail carrying an invoice, from what IMAP gives without downloading the
// message: subject, sender and the attachment list (BODYSTRUCTURE). Pure functions.
// A miss only leaves an invoice in Inbox; a false hit hides a message, so the rules
// are strict: an invoice word AND a document, or an invoicing system's own mail.

/** Attachment as seen in the body structure. */
export interface AttachmentInfo {
  filename: string
  /** MIME type, lowercase, e.g. application/pdf */
  type: string
}

export interface InvoiceFacts {
  subject: string
  fromAddress: string
  attachments: AttachmentInfo[]
}

/** "faktura", "fakturę", "FV 12/2026", "FV_12", "rachunek", "invoice", "e-faktura", KSeF. */
const INVOICE_WORD =
  /(faktur|fakt\.\s*vat|\bfv\b|\bfv[\s_\-/]*\d|\bf-?vat\b|rachun|invoice|\brechnung|\bksef\b)/i

/** Asking for an invoice or talking about one, not sending it. */
const NOT_SENDING =
  /(pro[sś]b[aęy]|prosz[eę]|zapytanie|brak faktury|nie otrzyma|reklamacj|przypomnienie o p[lł]atno)/i

/** Systems that send invoices on behalf of companies (their mail still needs the word). */
const INVOICING_DOMAINS = [
  'fakturownia.pl',
  'ifirma.pl',
  'wfirma.pl',
  'infakt.pl',
  'faktura.pl',
  'fakturaxl.pl',
  'saldeosmart.pl',
  'comarch.pl',
  'subiekt123.pl',
  'symfonia.pl',
  'zoho.com',
  'stripe.com',
  'paddle.com'
]

function isDocument(a: AttachmentInfo): boolean {
  const name = a.filename.toLowerCase()
  return (
    a.type === 'application/pdf' ||
    a.type === 'application/xml' ||
    a.type === 'text/xml' ||
    /\.(pdf|xml)$/.test(name)
  )
}

function fromInvoicingSystem(address: string): boolean {
  const domain = address.toLowerCase().split('@')[1] ?? ''
  return INVOICING_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
}

export function looksLikeInvoice(m: InvoiceFacts): boolean {
  const subject = m.subject
  if (/^\s*(re|odp|aw)\s*:/i.test(subject)) return false // a conversation, not a delivery
  if (NOT_SENDING.test(subject)) return false
  const docs = m.attachments.filter(isDocument)
  const wordInSubject = INVOICE_WORD.test(subject)
  if (docs.length > 0 && (wordInSubject || docs.some((d) => INVOICE_WORD.test(d.filename)))) {
    return true
  }
  return wordInSubject && fromInvoicingSystem(m.fromAddress)
}

/** The subset of imapflow's MessageStructureObject used here. */
export interface StructureNode {
  type?: string
  disposition?: string
  dispositionParameters?: Record<string, string>
  parameters?: Record<string, string>
  childNodes?: StructureNode[]
}

/** Files attached to a message, from its BODYSTRUCTURE (inline images are skipped). */
export function attachmentsOf(node: StructureNode | undefined): AttachmentInfo[] {
  if (!node) return []
  if (node.childNodes && node.childNodes.length > 0) return node.childNodes.flatMap(attachmentsOf)
  const filename = node.dispositionParameters?.filename ?? node.parameters?.name ?? ''
  const type = (node.type ?? '').toLowerCase()
  const attached = node.disposition?.toLowerCase() === 'attachment'
  if (!filename && !attached) return []
  if (type.startsWith('image/') && !attached) return []
  return [{ filename, type }]
}
