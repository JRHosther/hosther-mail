import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { fontStack } from '@shared/fonts'
import {
  MAX_SIGNATURE_IMAGE_BYTES,
  prepareSignatureHtml,
  splitQuote,
  type ImageFetcher
} from '../../src/main/services/compose/outgoing-html'

const dir = mkdtempSync(join(tmpdir(), 'hm-settings-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined }
}))
const { getSettings, normalizeSettings, saveSettings } =
  await import('../../src/main/services/settings')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const fetcher =
  (map: Record<string, { contentType: string; data: Buffer } | null>): ImageFetcher =>
  async (url) =>
    map[url] ?? null

describe('prepareSignatureHtml', () => {
  it('embeds remote https logos so recipients see them at once', async () => {
    const out = await prepareSignatureHtml(
      '<p>Jan</p><img src="https://cdn.hosther.pl/logo.png" alt="Logo">',
      fetcher({ 'https://cdn.hosther.pl/logo.png': { contentType: 'image/png', data: PNG } })
    )
    expect(out.html).toContain(`src="data:image/png;base64,${PNG.toString('base64')}"`)
    expect(out.html).not.toContain('cdn.hosther.pl')
    expect(out.droppedImages).toBe(0)
  })

  it('drops images it cannot embed: http, too large, not an image, unreachable', async () => {
    const big = Buffer.alloc(MAX_SIGNATURE_IMAGE_BYTES + 1)
    const out = await prepareSignatureHtml(
      '<img src="http://x.pl/a.png"><img src="https://x.pl/big.png"><img src="https://x.pl/page"><img src="https://x.pl/404.png">',
      fetcher({
        'https://x.pl/big.png': { contentType: 'image/png', data: big },
        'https://x.pl/page': { contentType: 'text/html', data: Buffer.from('<html>') }
      })
    )
    expect(out.html).not.toContain('<img')
    expect(out.droppedImages).toBe(4)
  })

  it('keeps small embedded images, removes scripts and keeps tables and styles', async () => {
    const small = `data:image/png;base64,${PNG.toString('base64')}`
    const out = await prepareSignatureHtml(
      `<table style="color:#123"><tr><td><img src="${small}"></td><td onclick="x()">Jan<script>alert(1)</script></td></tr></table><a href="javascript:x()">a</a><a href="https://hosther.pl" target="_blank">b</a>`,
      fetcher({})
    )
    expect(out.html).toContain('<table')
    expect(out.html).toContain('color:#123')
    expect(out.html).toContain(small)
    expect(out.html).not.toMatch(/script|onclick|javascript:|target=/)
    expect(out.html).toContain('href="https://hosther.pl"')
  })
})

describe('splitQuote with signature and font wrapper', () => {
  it('recovers text, signature and quote from a saved draft', async () => {
    const html =
      '<div class="hm-font" style="font-family: Arial"><p>Treść</p><br><div class="hm-signature"><p>Jan</p></div></div>' +
      '<div class="hm-quote"><p>Stara</p></div>'
    const parts = await splitQuote(html)
    expect(parts.body).toBe('<p>Treść</p><br>')
    expect(parts.signature).toBe('<p>Jan</p>')
    expect(parts.quote).toContain('Stara')
  })

  it('a draft without signature reports none', async () => {
    expect((await splitQuote('<p>x</p>')).signature).toBeNull()
  })
})

describe('settings', () => {
  it('fills defaults and rejects unknown fonts and sizes', () => {
    const s = normalizeSettings({
      fontFamily: 'Comic Sans' as never,
      fontSize: 99,
      textSize: 'huge' as never
    })
    expect(s).toMatchObject({
      fontFamily: 'Arial',
      fontSize: 14,
      textSize: 'normal',
      signatureMode: 'simple',
      templates: []
    })
  })

  it('reads older templates without a subject or files', () => {
    const s = normalizeSettings({
      templates: [{ id: 'a', name: 'Stary', html: '<p>x</p>' }] as never
    })
    expect(s.templates[0]).toEqual({
      id: 'a',
      name: 'Stary',
      html: '<p>x</p>',
      subject: '',
      files: []
    })
  })

  it('saves per account: header-safe name, cleaned templates with ids', async () => {
    const saved = await saveSettings(
      'Jan@Hosther.pl',
      {
        ...normalizeSettings({}),
        senderName: 'Jan\r\nBcc: x@y.pl',
        fontFamily: 'Georgia',
        fontSize: 16,
        templates: [
          {
            id: '',
            name: '  Podziękowanie ',
            html: '<p>Dziękuję!</p><img src="x"><script>x</script>',
            subject: ' Cennik\r\nBcc: x@y.pl ',
            files: [{ id: 'not-ours', filename: '../../evil.exe', size: 1 }]
          },
          { id: '', name: '   ', html: '<p>bez nazwy</p>', subject: '', files: [] }
        ]
      },
      fetcher({})
    )
    expect(saved.senderName).toBe('Jan Bcc: x@y.pl')
    expect(saved.templates).toHaveLength(1)
    expect(saved.templates[0]).toMatchObject({ name: 'Podziękowanie', html: '<p>Dziękuję!</p>' })
    expect(saved.templates[0]!.id).toMatch(/^[0-9a-f-]{36}$/)
    // A one-line subject; files only by our own ids, whatever the renderer sent.
    expect(saved.templates[0]).toMatchObject({ subject: 'Cennik Bcc: x@y.pl', files: [] })
    expect((await getSettings('jan@hosther.pl')).fontFamily).toBe('Georgia')
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toContain('jan@hosther.pl')
  })
})

describe('fontStack', () => {
  it('gives fallbacks for every font', () => {
    expect(fontStack('Times New Roman')).toBe("'Times New Roman', Times, serif")
  })
})
