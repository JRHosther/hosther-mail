// M17: moving old mail to Hosther is done by Hosther staff in Plesk. The app only
// prepares the request: a ready message to biuro@hosther.pl that the customer fills in
// and decides to send herself (like "Dokup miejsce").

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Shown in the message: what to type as the password, and what to do afterwards. */
export const MIGRATION_HINT =
  'Wskazówka: przy Gmailu wpisz hasło do aplikacji (zwykłe hasło nie zadziała). Po przeniesieniu poczty zmień hasła do obu skrzynek.'

/** The request with empty fields to fill in; the new mailbox's address is filled in already. */
export function migrationRequestText(email: string): { subject: string; html: string } {
  const field = (label: string, value = '') =>
    `<p><strong>${esc(label)}:</strong> ${esc(value)}</p>`
  const html = [
    '<p>Dzień dobry,</p>',
    '<p>proszę o przeniesienie poczty z mojej starej skrzynki do skrzynki w Hosther.</p>',
    '<p><strong>Stara skrzynka</strong></p>',
    field('Adres e-mail'),
    field('Firma (np. Gmail, Onet, WP, home.pl)'),
    field('Hasło'),
    '<p><strong>Nowa skrzynka w Hosther</strong></p>',
    field('Adres e-mail', email),
    field('Hasło'),
    field('Uwagi'),
    '<p>Pozdrawiam</p>',
    `<p><em>${esc(MIGRATION_HINT)}</em></p>`
  ].join('')
  return { subject: `Przeniesienie poczty do skrzynki ${email}`, html }
}
