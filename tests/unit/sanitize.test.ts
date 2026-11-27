import { describe, expect, it } from 'vitest'
import { sanitizeEmailHtml } from '../../src/main/services/mail/sanitize'

const opts = (allowRemoteImages = false) => ({
  allowRemoteImages,
  linkUrl: (i: number) => `hosther-msg://link/tok/${i}`
})

async function clean(html: string, allow = false) {
  return sanitizeEmailHtml(html, opts(allow))
}

describe('sanitizeEmailHtml: active content', () => {
  const attacks: [string, string][] = [
    ['script tag', '<p>hi</p><script>alert(1)</script>'],
    ['img onerror', '<img src="x" onerror="alert(1)">'],
    ['javascript link', '<a href="javascript:alert(1)">klik</a>'],
    ['entity-encoded javascript link', '<a href="jav&#x09;ascript:alert(1)">klik</a>'],
    ['svg onload', '<svg onload="alert(1)"><circle/></svg>'],
    ['iframe', '<iframe src="https://evil.example"></iframe>'],
    ['object', '<object data="https://evil.example/x.swf"></object>'],
    ['embed', '<embed src="https://evil.example/x">'],
    ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.example">'],
    ['base tag', '<base href="https://evil.example/">'],
    ['form', '<form action="https://evil.example"><input name="pass"></form>'],
    ['body onload', '<body onload="alert(1)">x</body>'],
    ['math', '<math><mtext><script>alert(1)</script></mtext></math>'],
    ['link stylesheet', '<link rel="stylesheet" href="https://evil.example/s.css">']
  ]

  it.each(attacks)('removes %s', async (_name, input) => {
    const out = (await clean(input)).html.toLowerCase()
    expect(out).not.toMatch(/<script|onerror|onload|javascript:|<iframe|<object|<embed/)
    expect(out).not.toMatch(/<form|<input|<base|http-equiv|<svg|<link /)
    expect(out).not.toContain('evil.example')
  })
})

describe('sanitizeEmailHtml: images', () => {
  it('blocks remote images by default and counts them', async () => {
    const r = await clean(
      '<img src="https://tracker.example/p.gif"><img src="http://x.example/a.png">'
    )
    expect(r.blockedImages).toBe(2)
    expect(r.html).not.toContain('tracker.example')
    expect(r.html).toContain('data-hm-blocked')
  })

  it('keeps remote images when allowed', async () => {
    const r = await clean('<img src="https://cdn.example/logo.png">', true)
    expect(r.blockedImages).toBe(0)
    expect(r.html).toContain('https://cdn.example/logo.png')
  })

  it('keeps embedded data: images', async () => {
    const r = await clean('<img src="data:image/png;base64,iVBORw0KGgo=">')
    expect(r.html).toContain('data:image/png;base64')
    expect(r.blockedImages).toBe(0)
  })

  it('drops srcset and remote backgrounds', async () => {
    const r = await clean(
      '<img src="data:image/png;base64,AA==" srcset="https://t.example/a.png 2x"><td background="https://t.example/b.png">x</td>'
    )
    expect(r.html).not.toContain('t.example')
  })

  it('counts remote CSS images for the banner', async () => {
    const r = await clean('<div style="background:url(https://t.example/bg.png)">x</div>')
    expect(r.blockedImages).toBe(1)
  })
})

describe('sanitizeEmailHtml: links', () => {
  it('rewrites web and mailto links to internal URLs and records them', async () => {
    const r = await clean(
      '<a href="https://bank.example/login" target="_blank">Bank</a> <a href="mailto:a@b.pl">x</a>'
    )
    expect(r.links).toEqual([
      { href: 'https://bank.example/login', text: 'Bank' },
      { href: 'mailto:a@b.pl', text: 'x' }
    ])
    expect(r.html).toContain('href="hosther-msg://link/tok/0"')
    expect(r.html).toContain('href="hosther-msg://link/tok/1"')
    expect(r.html).not.toContain('target=')
  })

  it('removes links with other protocols', async () => {
    const r = await clean('<a href="file:///C:/Windows">x</a><a href="ftp://x.example">y</a>')
    expect(r.links).toHaveLength(0)
    expect(r.html).not.toMatch(/file:|ftp:/)
  })

  it('keeps in-page anchors untouched', async () => {
    const r = await clean('<a href="#sec">x</a>')
    expect(r.html).toContain('href="#sec"')
    expect(r.links).toHaveLength(0)
  })
})

describe('sanitizeEmailHtml: document shape', () => {
  it('keeps the email style block and adds the base style first', async () => {
    const r = await clean(
      '<html><head><style>p{color:red}</style></head><body><p>x</p></body></html>'
    )
    expect(r.html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(r.html).toContain('p{color:red}')
    expect(r.html.indexOf('overflow-wrap')).toBeLessThan(r.html.indexOf('p{color:red}'))
  })

  it('wraps fragments in a full document', async () => {
    const r = await clean('just text')
    expect(r.html).toMatch(/<html>.*<body>just text<\/body><\/html>/s)
  })
})
