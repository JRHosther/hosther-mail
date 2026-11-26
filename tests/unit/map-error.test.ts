import { describe, expect, it } from 'vitest'
import { mapImapError } from '../../src/main/errors/map-error'

describe('mapImapError', () => {
  it('detects authentication failure', () => {
    expect(mapImapError({ authenticationFailed: true }, true)).toBe('AUTH_FAILED')
    expect(mapImapError({ serverResponseCode: 'AUTHENTICATIONFAILED' }, true)).toBe('AUTH_FAILED')
  })

  it('detects server throttling', () => {
    expect(mapImapError({ code: 'ETHROTTLE' }, true)).toBe('TOO_MANY_ATTEMPTS')
  })

  it('detects certificate problems', () => {
    expect(mapImapError({ code: 'CERT_HAS_EXPIRED' }, true)).toBe('TLS_ERROR')
    expect(mapImapError({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, true)).toBe('TLS_ERROR')
    expect(mapImapError({ tlsFailed: true }, true)).toBe('TLS_ERROR')
  })

  it('reports offline before generic network errors', () => {
    expect(mapImapError({ code: 'ENOTFOUND' }, false)).toBe('OFFLINE')
    expect(mapImapError({ code: 'CONNECT_TIMEOUT' }, false)).toBe('OFFLINE')
  })

  it('maps timeouts and unreachable servers when online', () => {
    expect(mapImapError({ code: 'CONNECT_TIMEOUT' }, true)).toBe('TIMEOUT')
    expect(mapImapError({ code: 'ECONNREFUSED' }, true)).toBe('SERVER_UNREACHABLE')
    expect(mapImapError({ code: 'ENOTFOUND' }, true)).toBe('SERVER_UNREACHABLE')
  })

  it('falls back to UNKNOWN', () => {
    expect(mapImapError(new Error('weird'), true)).toBe('UNKNOWN')
    expect(mapImapError(null, true)).toBe('UNKNOWN')
  })
})
