// Words that suggest the writer meant to attach a file ("w załączniku", "dołączam",
// "przesyłam fakturę", "w pliku", "attached"...). Imperatives such as "dołącz do nas"
// are left out on purpose: they are invitations, not attachments.
const FILE_WORDS =
  '(plik|skan|zdj[eę][cć]|fot(k|o)|dokument|faktur|umow|ofert|cennik|pdf|prezentacj|zestawieni|raport|rachun|projekt|wycen|cv\\b)'

const HINTS: RegExp[] = [
  /za[łl][aą]cz/i,
  /w\s+za[łl]\./i,
  /do[łl][aą]cz(am|y[łl][aey]m|on[aeyo]?)\b/i,
  new RegExp(
    `(prze|wy)?(sy[łl]am|sy[łl]a[łl][aey]m|kazuj[eę])\\s+(\\S+\\s+){0,2}${FILE_WORDS}`,
    'i'
  ),
  /\bw\s+(pliku|plikach|pdf|pdf-ie|skanie)\b/i,
  /\bskan(y|u|em|ie)?\b/i,
  /\b(attach|enclosed|please find)/i
]

/** True when the user's own text mentions an attachment. Quoted text is not passed in. */
export function mentionsAttachment(text: string): boolean {
  return HINTS.some((h) => h.test(text))
}
