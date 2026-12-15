import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { maskAddress, RecoveryHints } from '../../src/main/services/auth/recovery-hints'
import { HostherApiClient } from '../../src/main/services/hosther-api/client'
import { normalizeCode } from '../../src/shared/reset-code'

function client(status: number, body: Record<string, unknown> = {}) {
  const calls: { url: string; body: unknown }[] = []
  const fn = async (url: string, init: { body: string | Uint8Array }) => {
    calls.push({ url, body: JSON.parse(String(init.body)) })
    return { status, json: async () => body }
  }
  return { c: new HostherApiClient('https://api.hosther.pl', fn, () => true), calls }
}

describe('reset code', () => {
  it('accepts six digits, also typed with spaces or a dash', () => {
    expect(normalizeCode('123456')).toBe('123456')
    expect(normalizeCode(' 123 456 ')).toBe('123456')
    expect(normalizeCode('123-456')).toBe('123456')
  })

  it('rejects anything else', () => {
    expect(normalizeCode('12345')).toBeNull()
    expect(normalizeCode('1234567')).toBeNull()
    expect(normalizeCode('12a456')).toBeNull()
    expect(normalizeCode(123456)).toBeNull()
  })
})

describe('recovery hint', () => {
  it('masks all but the first letter, keeping the domain', () => {
    expect(maskAddress('jan.kowalski@gmail.com')).toBe('j***@gmail.com')
    expect(maskAddress('a@wp.pl')).toBe('a***@wp.pl')
    expect(maskAddress('bez-malpy')).toBe('***')
  })

  it('remembers only the masked address, per mailbox', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'hm-hints-')), 'recovery-hints.json')
    const hints = new RecoveryHints(file)
    expect(await hints.get('Biuro@Firma.pl')).toBeNull()
    await hints.set('Biuro@Firma.pl', 'jan.kowalski@gmail.com')
    expect(await hints.get('biuro@firma.pl')).toBe('j***@gmail.com')
    expect(readFileSync(file, 'utf8')).not.toContain('kowalski')
    await hints.set('biuro@firma.pl', null)
    expect(await hints.get('biuro@firma.pl')).toBeNull()
  })
})

describe('backend client (M10)', () => {
  it('maps a wrong or expired code to its own message', async () => {
    const { c, calls } = client(422, { error: 'WRONG_CODE' })
    expect(await c.resetFinish('biuro@firma.pl', '123456', 'Nowe-Haslo-1!')).toEqual({
      ok: false,
      code: 'RESET_CODE_WRONG'
    })
    expect(calls[0]).toEqual({
      url: 'https://api.hosther.pl/v1/reset/finish',
      body: { email: 'biuro@firma.pl', code: '123456', newPassword: 'Nowe-Haslo-1!' }
    })
  })

  it('maps "reset off" and "same as the mailbox"', async () => {
    expect(await client(503, { error: 'RESET_OFF' }).c.resetStart('a@b.pl')).toEqual({
      ok: false,
      code: 'RESET_OFF'
    })
    expect(
      await client(422, { error: 'RECOVERY_SELF' }).c.recoveryStart('a@b.pl', 'pw', 'a@b.pl')
    ).toEqual({ ok: false, code: 'RECOVERY_SAME_AS_MAILBOX' })
  })

  it('reads the recovery address with the mailbox settings', async () => {
    const { c } = client(200, {
      autoresponder: { enabled: false, text: '' },
      forwarding: { enabled: false, addresses: [] },
      recovery: 'zapas@gmail.com'
    })
    const res = await c.getSettings('biuro@firma.pl', 'pw')
    expect(res.ok && res.data.recovery).toBe('zapas@gmail.com')
    const none = await client(200, {}).c.getSettings('biuro@firma.pl', 'pw')
    expect(none.ok && none.data.recovery).toBeNull()
  })

  it('returns the confirmed address', async () => {
    const { c } = client(200, { ok: true, recovery: 'zapas@gmail.com' })
    expect(await c.recoveryConfirm('biuro@firma.pl', 'pw', '123456')).toEqual({
      ok: true,
      data: 'zapas@gmail.com'
    })
  })
})
