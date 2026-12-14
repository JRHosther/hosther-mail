import { describe, expect, it } from 'vitest'
import { migrationRequestText } from '../../src/main/services/mail/migration'

describe('migrationRequestText', () => {
  it('has empty fields to fill in and the new mailbox filled in', () => {
    const { subject, html } = migrationRequestText('ania@sklep-ani.pl')
    expect(subject).toBe('Przeniesienie poczty do skrzynki ania@sklep-ani.pl')
    expect(html).toContain('<strong>Stara skrzynka</strong>')
    expect(html).toContain('<strong>Adres e-mail:</strong> ania@sklep-ani.pl')
    expect(html.match(/<strong>Hasło:<\/strong> <\/p>/g)).toHaveLength(2)
    expect(html).toContain('<strong>Uwagi:</strong> </p>')
    expect(html).toContain('Firma (np. home.pl, LH.pl, cyber_Folks):')
    expect(html).not.toContain('Wskazówka')
  })

  it('escapes the address', () => {
    expect(migrationRequestText('<x>@b.pl').html).not.toContain('<x>')
  })
})
