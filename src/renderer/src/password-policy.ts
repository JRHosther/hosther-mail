/**
 * Mirrors Plesk's "strong" policy so most mistakes are caught before sending:
 * 14+ characters, or 8+ with lower and upper case, a digit and a special character.
 * The server has the final word.
 */
export function meetsPasswordPolicy(pw: string): boolean {
  if (pw.length >= 14) return true
  return (
    pw.length >= 8 &&
    /\p{Ll}/u.test(pw) &&
    /\p{Lu}/u.test(pw) &&
    /\d/.test(pw) &&
    /[^\p{L}\d]/u.test(pw)
  )
}
