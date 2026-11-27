// Words that suggest the writer meant to attach a file ("w załączniku", "załączam", "attached"...).
const HINT = /(za[łl][aą]cz|w\s+za[łl]\.|attach)/i

/** True when the user's own text mentions an attachment. Quoted text is not passed in. */
export function mentionsAttachment(text: string): boolean {
  return HINT.test(text)
}
