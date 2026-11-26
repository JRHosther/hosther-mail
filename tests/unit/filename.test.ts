import { describe, expect, it } from 'vitest'
import { FALLBACK_NAME, safeFilename } from '../../src/main/services/mail/filename'

describe('safeFilename', () => {
  it('keeps normal names, including Polish letters', () => {
    expect(safeFilename('Faktura 11-2026.pdf')).toBe('Faktura 11-2026.pdf')
    expect(safeFilename('Zażółć gęślą jaźń.docx')).toBe('Zażółć gęślą jaźń.docx')
  })

  it('strips path parts from either separator', () => {
    expect(safeFilename('../../Windows/System32/evil.dll')).toBe('evil.dll')
    expect(safeFilename('C:\\Users\\x\\Startup\\run.bat')).toBe('run.bat')
  })

  it('replaces reserved and control characters', () => {
    expect(safeFilename('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt')
    expect(safeFilename('a\u0000b\u001fc.txt')).toBe('a_b_c.txt')
  })

  it('handles Windows device names and trailing dots', () => {
    expect(safeFilename('CON')).toBe('_CON')
    expect(safeFilename('nul.txt')).toBe('_nul.txt')
    expect(safeFilename('raport.pdf. . ')).toBe('raport.pdf')
  })

  it('falls back when nothing is left', () => {
    expect(safeFilename(undefined)).toBe(FALLBACK_NAME)
    expect(safeFilename('')).toBe(FALLBACK_NAME)
    expect(safeFilename('...')).toBe(FALLBACK_NAME)
  })

  it('shortens very long names and keeps the extension', () => {
    const out = safeFilename(`${'a'.repeat(400)}.pdf`)
    expect(out.length).toBeLessThanOrEqual(150)
    expect(out.endsWith('.pdf')).toBe(true)
  })
})
