import { describe, expect, it } from 'vitest'
import { checkRecipients } from '../../src/main/services/contacts/typos'
import { replaceAddress } from '../../src/renderer/src/recipients'

const known = ['anna.kowalska@hotelmaraton.pl', 'recepcja@hotelmaraton.pl', 'jan@firma.pl']
const one = (email: string, list = known) => checkRecipients([email], list)[0]!

describe('checkRecipients', () => {
  it('known addresses pass, case-insensitively', () => {
    expect(one('Jan@Firma.pl')).toEqual({ email: 'Jan@Firma.pl', status: 'known' })
  })

  it('catches popular-domain typos', () => {
    expect(one('ola@gmial.com')).toMatchObject({ status: 'typo', suggestion: 'ola@gmail.com' })
    expect(one('ola@gmail.con')).toMatchObject({ status: 'typo', suggestion: 'ola@gmail.com' })
    expect(one('ola@wp.ppl')).toMatchObject({ status: 'typo', suggestion: 'ola@wp.pl' })
    expect(one('ola@onet.pll')).toMatchObject({ status: 'typo', suggestion: 'ola@onet.pl' })
  })

  it('catches typos in a known domain and a known name', () => {
    expect(one('ola@hotelmaratn.pl')).toMatchObject({
      status: 'typo',
      suggestion: 'ola@hotelmaraton.pl'
    })
    expect(one('anna.kowlaska@hotelmaraton.pl')).toMatchObject({
      status: 'typo',
      suggestion: 'anna.kowalska@hotelmaraton.pl'
    })
  })

  it('does not confuse real, different domains', () => {
    expect(one('ola@wp.pl').status).toBe('new')
    expect(one('ola@op.pl').status).toBe('new')
    expect(one('ola@o2.pl').status).toBe('new')
    expect(one('ola@interia.eu').status).toBe('new')
    expect(one('ola@firma.com').status).toBe('new')
  })

  it('short names are not treated as typos of each other', () => {
    expect(one('jas@firma.pl').status).toBe('new')
  })

  it('an unknown address is simply new', () => {
    expect(one('kontakt@nowyklient.pl')).toEqual({ email: 'kontakt@nowyklient.pl', status: 'new' })
  })
})

describe('replaceAddress', () => {
  it('replaces in place and keeps order', () => {
    expect(
      replaceAddress(['a@x.pl', 'ola@gmial.com', 'b@x.pl'], 'ola@gmial.com', 'ola@gmail.com')
    ).toEqual(['a@x.pl', 'ola@gmail.com', 'b@x.pl'])
  })
  it('does not create a duplicate', () => {
    expect(
      replaceAddress(['ola@gmail.com', 'OLA@gmial.com'], 'ola@gmial.com', 'ola@gmail.com')
    ).toEqual(['ola@gmail.com'])
  })
  it('returns the same list when the address is absent', () => {
    const list = ['a@x.pl']
    expect(replaceAddress(list, 'b@x.pl', 'c@x.pl')).toBe(list)
  })
})
