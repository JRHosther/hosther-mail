import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'hm-tplfiles-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))
vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined }
}))
const { TemplateFiles, MAX_FILES_PER_TEMPLATE, MAX_TEMPLATE_FILES_BYTES } =
  await import('../../src/main/services/template-files')
const { getSettings, normalizeSettings, saveSettings } =
  await import('../../src/main/services/settings')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function source(name: string, content = 'PDF'): string {
  const p = join(dir, name)
  writeFileSync(p, content)
  return p
}

describe('TemplateFiles', () => {
  it('keeps its own copy, so the template works when the original is gone', async () => {
    const files = new TemplateFiles(join(dir, 'a'))
    const original = source('cennik.pdf', 'cennik 2026')
    const [f] = await files.store([original])
    expect(f).toMatchObject({ filename: 'cennik.pdf', size: 11 })
    rmSync(original)
    const found = await files.find(f!.id)
    expect(found?.filename).toBe('cennik.pdf')
    expect(readFileSync(found!.path, 'utf8')).toBe('cennik 2026')
  })

  it('refuses ids that are not its own (no paths from the renderer)', async () => {
    const files = new TemplateFiles(join(dir, 'b'))
    expect(await files.find('../a')).toBeNull()
    expect(await files.find('00000000-0000-0000-0000-000000000000')).toBeNull()
  })

  it('a file too large for one message is refused', async () => {
    const files = new TemplateFiles(join(dir, 'c'))
    const big = join(dir, 'big.bin')
    writeFileSync(big, Buffer.alloc(0))
    const { truncateSync } = await import('node:fs')
    truncateSync(big, MAX_TEMPLATE_FILES_BYTES + 1)
    await expect(files.store([big])).rejects.toMatchObject({ appCode: 'ATTACHMENT_TOO_LARGE' })
    await expect(files.store([join(dir, 'missing.pdf')])).rejects.toMatchObject({
      appCode: 'ATTACHMENT_READ_FAILED'
    })
  })

  it('verify takes names and sizes from disk, drops repeats and missing copies', async () => {
    const files = new TemplateFiles(join(dir, 'd'))
    const [f] = await files.store([source('oferta.pdf', 'abc')])
    const list = await files.verify([
      { id: f!.id },
      { id: f!.id },
      { id: '11111111-1111-1111-1111-111111111111' }
    ])
    expect(list).toEqual([{ id: f!.id, filename: 'oferta.pdf', size: 3 }])
    const many = await files.store(Array.from({ length: 12 }, (_, i) => source(`p${i}.txt`)))
    expect(await files.verify(many)).toHaveLength(MAX_FILES_PER_TEMPLATE)
  })

  it('prune removes unused copies only after a day', async () => {
    let now = Date.now()
    const files = new TemplateFiles(join(dir, 'e'), () => now)
    const [kept, unused] = await files.store([source('k.pdf'), source('u.pdf')])
    await files.prune(new Set([kept!.id]))
    expect(await files.find(unused!.id)).not.toBeNull() // just added: not yet
    now += 25 * 60 * 60 * 1000
    const old = new Date(now - 25 * 60 * 60 * 1000)
    utimesSync(join(dir, 'e', unused!.id), old, old)
    await files.prune(new Set([kept!.id]))
    expect(await files.find(unused!.id)).toBeNull()
    expect(await files.find(kept!.id)).not.toBeNull()
  })
})

describe('templates with files in settings', () => {
  it('saves the subject and the verified file list', async () => {
    const files = new TemplateFiles(join(dir, 'f'))
    const [f] = await files.store([source('Cennik 2026.pdf', 'x')])
    const saved = await saveSettings(
      'ania@firma.pl',
      {
        ...normalizeSettings({}),
        templates: [
          {
            id: '',
            name: 'Cennik',
            html: '<p>W załączniku cennik.</p>',
            subject: 'Cennik Hosther',
            files: [{ id: f!.id, filename: 'podmieniona.exe', size: 999 }]
          }
        ]
      },
      async () => null,
      files
    )
    expect(saved.templates[0]).toMatchObject({
      subject: 'Cennik Hosther',
      files: [{ id: f!.id, filename: 'Cennik 2026.pdf', size: 1 }]
    })
    expect((await getSettings('ania@firma.pl')).templates[0]!.files).toHaveLength(1)
    expect(existsSync(join(dir, 'f', f!.id))).toBe(true)
  })
})
