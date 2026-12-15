import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/main/services/diagnostics/logger', () => ({
  logger: { warn: () => undefined, info: () => undefined, error: () => undefined }
}))
const { SentLinks, uploadLinkFile } = await import('../../src/main/services/compose/file-links')
const { fileLinksBlock, findFileLinkIds, parseFileLinksHeader, formatBytes } =
  await import('../../src/main/services/compose/file-links-html')
const { HostherApiClient } = await import('../../src/main/services/hosther-api/client')
type Api = InstanceType<typeof HostherApiClient>

const dir = mkdtempSync(join(tmpdir(), 'hm-links-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const ID = 'abcdefghijklmnopqrstuvwxyz012345'
const who = { email: 'ania@firma.pl', password: 'x' }
const noPause = async () => undefined

/** A fake backend keeping the uploaded bytes; `script` can break chosen chunk calls. */
function fakeApi(opts: { script?: ('fail' | 'lost')[]; start?: string } = {}) {
  let stored = Buffer.alloc(0)
  const calls: string[] = []
  const script = [...(opts.script ?? [])]
  const api = {
    fileLinkPrefix: 'https://api.hosther.pl/plik/',
    fileStart: async () =>
      opts.start
        ? { ok: false, code: opts.start }
        : {
            ok: true,
            data: { id: ID, uploadKey: 'k', url: `https://api.hosther.pl/plik/${ID}`, chunkSize: 4 }
          },
    fileChunk: async (_id: string, _k: string, offset: number, data: Uint8Array) => {
      calls.push(`chunk@${offset}`)
      const step = script.shift()
      if (step === 'fail') return { ok: false, failed: true }
      if (offset !== stored.length) return { ok: false, received: stored.length }
      stored = Buffer.concat([stored, Buffer.from(data)])
      // 'lost': the server kept the chunk but the answer never came.
      if (step === 'lost') return { ok: false, failed: true }
      return { ok: true, received: stored.length }
    },
    fileStatus: async () => {
      calls.push('status')
      return { ok: false, received: stored.length }
    },
    fileRemove: async () => {
      calls.push('remove')
      return { ok: true, data: null }
    },
    filesSent: vi.fn<() => Promise<unknown>>(async () => ({ ok: true, data: [] }))
  }
  return { api: api as unknown as Api, raw: api, calls, stored: () => stored }
}

function file(content: string) {
  const path = join(dir, `f${Math.random()}.bin`)
  writeFileSync(path, content)
  return { path, filename: 'film.mp4', size: Buffer.byteLength(content) }
}

describe('uploadLinkFile', () => {
  it('uploads in chunks and reports progress', async () => {
    const f = fakeApi()
    const progress: number[] = []
    const res = await uploadLinkFile(
      f.api,
      who,
      file('0123456789'),
      (n) => progress.push(n),
      new AbortController().signal,
      noPause
    )
    expect(res).toEqual({ ok: true, data: { id: ID, url: `https://api.hosther.pl/plik/${ID}` } })
    expect(f.stored().toString()).toBe('0123456789')
    expect(progress).toEqual([4, 8, 10])
  })

  it('a lost answer or a broken connection resumes where the server stopped', async () => {
    const f = fakeApi({ script: ['ok' as never, 'lost', 'fail'] })
    const res = await uploadLinkFile(
      f.api,
      who,
      file('0123456789'),
      () => undefined,
      new AbortController().signal,
      noPause
    )
    expect(res.ok).toBe(true)
    expect(f.stored().toString()).toBe('0123456789') // nothing twice
    expect(f.calls).toContain('status')
  })

  it('gives up after many failures in a row; full space is said plainly', async () => {
    const f = fakeApi({ script: Array(20).fill('fail') })
    const res = await uploadLinkFile(
      f.api,
      who,
      file('abc'),
      () => undefined,
      new AbortController().signal,
      noPause
    )
    expect(res).toEqual({ ok: false, code: 'LINK_UPLOAD_FAILED' })
    const full = fakeApi({ start: 'LINK_MAILBOX_FULL' })
    expect(
      await uploadLinkFile(
        full.api,
        who,
        file('abc'),
        () => undefined,
        new AbortController().signal,
        noPause
      )
    ).toEqual({ ok: false, code: 'LINK_MAILBOX_FULL' })
    const other = fakeApi({ start: 'PANEL_UNAVAILABLE' })
    expect(
      await uploadLinkFile(
        other.api,
        who,
        file('abc'),
        () => undefined,
        new AbortController().signal,
        noPause
      )
    ).toEqual({ ok: false, code: 'LINK_UPLOAD_FAILED' })
  })

  it('cancelling removes what was uploaded', async () => {
    const f = fakeApi()
    const abort = new AbortController()
    const res = await uploadLinkFile(
      f.api,
      who,
      file('0123456789'),
      () => abort.abort(),
      abort.signal,
      noPause
    )
    expect(res).toEqual({ ok: false, code: 'CANCELLED' })
    expect(f.calls.at(-1)).toBe('remove')
  })
})

describe('SentLinks', () => {
  it('marks at once, or keeps the note and sends it later', async () => {
    const f = fakeApi()
    f.raw.filesSent
      .mockResolvedValueOnce({ ok: false, code: 'OFFLINE' } as never)
      .mockResolvedValue({ ok: true, data: [] } as never)
    const file = join(dir, 'pending.json')
    const sent = new SentLinks(file, f.api, () => who)
    await sent.markSent('ania@firma.pl', [ID])
    expect(f.raw.filesSent).toHaveBeenCalledTimes(1)
    const again = new SentLinks(file, f.api, () => who) // after a restart
    await again.retry()
    expect(f.raw.filesSent).toHaveBeenCalledTimes(2)
    await again.retry()
    expect(f.raw.filesSent).toHaveBeenCalledTimes(2) // nothing left
  })
})

describe('link block and finding links', () => {
  it('shows names escaped, sizes and the Polish end date', () => {
    const html = fileLinksBlock(
      [
        {
          url: `https://api.hosther.pl/plik/${ID}`,
          filename: 'Film <wesele>.mp4',
          size: 350 * 1024 * 1024
        }
      ],
      new Date('2026-12-22T10:00:00Z')
    )
    expect(html).toContain('Film &lt;wesele&gt;.mp4')
    expect(html).toContain('(350 MB)')
    expect(html).toContain('22 grudnia 2026')
    expect(html).toContain('Plik do pobrania')
    expect(formatBytes(1536 * 1024)).toBe('1,5 MB')
  })

  it('reads ids from the header and from a body, only after our prefix', () => {
    expect(parseFileLinksHeader(`${ID}, zle, ${ID.replace('a', 'b')}`)).toEqual([
      ID,
      ID.replace('a', 'b')
    ])
    const body = `<a href="https://api.hosther.pl/plik/${ID}">x</a> https://evil.pl/plik/${'z'.repeat(32)}`
    expect(findFileLinkIds(body, 'https://api.hosther.pl/plik/')).toEqual([ID])
  })
})

describe('API client file calls', () => {
  it('maps full space and sends chunks as bytes with the key in headers', async () => {
    const seen: { url: string; headers: Record<string, string>; body: unknown }[] = []
    const client = new HostherApiClient(
      'https://api.hosther.pl',
      async (url, init) => {
        seen.push({ url, headers: init.headers, body: init.body })
        if (url.endsWith('/v1/files/start')) {
          return { status: 507, json: async () => ({ error: 'SERVER_FILES_FULL' }) }
        }
        return { status: 409, json: async () => ({ error: 'WRONG_OFFSET', received: 4 }) }
      },
      () => true
    )
    expect(await client.fileStart('a@b.pl', 'x', 'f.bin', 10)).toEqual({
      ok: false,
      code: 'LINK_SERVER_FULL'
    })
    expect(await client.fileChunk(ID, 'k', 0, new Uint8Array([1, 2]))).toEqual({
      ok: false,
      received: 4
    })
    expect(seen[1]!.headers['X-Upload-Key']).toBe('k')
    expect(seen[1]!.headers['Content-Type']).toBe('application/octet-stream')
    expect(seen[1]!.body).toBeInstanceOf(Uint8Array)
    expect(client.fileLinkPrefix).toBe('https://api.hosther.pl/plik/')
  })
})
