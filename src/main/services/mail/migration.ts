// M17: moving old mail to Hosther is done by Hosther staff in Plesk. The app only
// prepares the request: a ready message to biuro@hosther.pl that the customer fills in
// and decides to send herself (like "Dokup miejsce").

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The request with empty fields to fill in; the new mailbox's address is filled in already. */
export function migrationRequestText(email: string): { subject: string; html: string } {
  const field = (label: string, value = '') =>
    `<p><strong>${esc(label)}:</strong> ${esc(value)}</p>`
  const html = [
    '<p>Dzień dobry,</p>',
    '<p>proszę o przeniesienie poczty z mojej starej skrzynki do skrzynki w Hosther.</p>',
    '<p><strong>Stara skrzynka</strong></p>',
    field('Adres e-mail'),
    field('Firma (np. home.pl, LH.pl, cyber_Folks)'),
    field('Hasło'),
    '<p><strong>Nowa skrzynka w Hosther</strong></p>',
    field('Adres e-mail', email),
    field('Hasło'),
    field('Uwagi'),
    '<p>Pozdrawiam</p>'
  ].join('')
  return { subject: `Przeniesienie poczty do skrzynki ${email}`, html }
}
