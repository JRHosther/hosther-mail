import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  DEFAULT_FONT,
  DEFAULT_FONT_SIZE,
  FONT_CHOICES,
  FONT_SIZES,
  type FontChoice,
  type TextSize
} from '@shared/fonts'
import type { ReplyTemplate, Settings, TemplateFile } from '@shared/ipc'
import {
  MAX_SIGNATURE_IMAGE_BYTES,
  prepareSignatureHtml,
  sanitizeOutgoingHtml,
  type ImageFetcher
} from './compose/outgoing-html'
import { logger } from './diagnostics/logger'
import { TemplateFiles } from './template-files'

const DEFAULTS: Settings = {
  senderName: '',
  signatureHtml: '',
  signatureMode: 'simple',
  fontFamily: DEFAULT_FONT,
  fontSize: DEFAULT_FONT_SIZE,
  textSize: 'normal',
  theme: 'system',
  templates: [],
  sortInvoices: true
}
const MAX_SIGNATURE = 400_000 // embedded logos are base64
const MAX_TEMPLATES = 50
const MAX_TEMPLATE_HTML = 20_000
const MAX_TEMPLATE_SUBJECT = 200

let templateFiles: TemplateFiles | null = null
/** The store for files kept with templates (created on first use). */
export function defaultTemplateFiles(): TemplateFiles {
  templateFiles ??= new TemplateFiles()
  return templateFiles
}

type Store = Record<string, Partial<Settings>>

function filePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

async function readStore(): Promise<Store> {
  try {
    const parsed = JSON.parse(await readFile(filePath(), 'utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {}
  } catch {
    return {}
  }
}

const isFont = (v: unknown): v is FontChoice => FONT_CHOICES.includes(v as FontChoice)
const isSize = (v: unknown): v is number => FONT_SIZES.includes(v as (typeof FONT_SIZES)[number])
const isTextSize = (v: unknown): v is TextSize => v === 'normal' || v === 'large' || v === 'xlarge'
const isTemplateFile = (f: unknown): f is TemplateFile =>
  !!f &&
  typeof (f as TemplateFile).id === 'string' &&
  typeof (f as TemplateFile).filename === 'string' &&
  typeof (f as TemplateFile).size === 'number'

/** Fills in defaults and drops anything malformed (e.g. a hand-edited settings file). */
export function normalizeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    senderName: typeof s?.senderName === 'string' ? s.senderName : DEFAULTS.senderName,
    signatureHtml: typeof s?.signatureHtml === 'string' ? s.signatureHtml : DEFAULTS.signatureHtml,
    signatureMode: s?.signatureMode === 'html' ? 'html' : 'simple',
    fontFamily: isFont(s?.fontFamily) ? s.fontFamily : DEFAULTS.fontFamily,
    fontSize: isSize(s?.fontSize) ? s.fontSize : DEFAULTS.fontSize,
    textSize: isTextSize(s?.textSize) ? s.textSize : DEFAULTS.textSize,
    theme: s?.theme === 'light' || s?.theme === 'dark' ? s.theme : 'system',
    templates: Array.isArray(s?.templates)
      ? s.templates
          .filter(
            (t): t is ReplyTemplate =>
              !!t &&
              typeof t.id === 'string' &&
              typeof t.name === 'string' &&
              typeof t.html === 'string'
          )
          .map((t) => ({
            id: t.id,
            name: t.name,
            html: t.html,
            // Older templates had neither.
            subject: typeof t.subject === 'string' ? t.subject : '',
            files: Array.isArray(t.files) ? t.files.filter(isTemplateFile) : []
          }))
      : [],
    sortInvoices: typeof s?.sortInvoices === 'boolean' ? s.sortInvoices : DEFAULTS.sortInvoices
  }
}

/** Per-account settings. Not sensitive (no passwords, no mail), stored as plain JSON. */
export async function getSettings(account: string): Promise<Settings> {
  return normalizeSettings((await readStore())[account.toLowerCase()])
}

/** Downloads an image for a signature: https only, size-limited, with a timeout. */
export const fetchSignatureImage: ImageFetcher = async (url) => {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000) })
  if (!res.ok) return null
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0]!.trim()
  const length = Number(res.headers.get('content-length') ?? 0)
  if (length > MAX_SIGNATURE_IMAGE_BYTES) return null
  const data = Buffer.from(await res.arrayBuffer())
  return { contentType, data }
}

export async function saveSettings(
  account: string,
  input: Settings,
  fetchImage: ImageFetcher = fetchSignatureImage,
  files: TemplateFiles = defaultTemplateFiles()
): Promise<Settings> {
  const base = normalizeSettings(input)
  // Header-safe name: no line breaks, bounded length.
  const senderName = base.senderName
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 100)
  const signature = await prepareSignatureHtml(
    base.signatureHtml.slice(0, MAX_SIGNATURE),
    fetchImage
  )
  if (signature.droppedImages > 0) {
    logger.info('signature images dropped', { count: signature.droppedImages })
  }
  const templates: ReplyTemplate[] = []
  for (const t of base.templates.slice(0, MAX_TEMPLATES)) {
    const name = t.name.replace(/\s+/g, ' ').trim().slice(0, 100)
    if (!name) continue
    const cleaned = await sanitizeOutgoingHtml(t.html.slice(0, MAX_TEMPLATE_HTML), 'local', {
      images: 'drop'
    })
    // Header-safe like the sender name; it becomes the message subject.
    const subject = t.subject
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, MAX_TEMPLATE_SUBJECT)
    templates.push({
      id: t.id || randomUUID(),
      name,
      html: cleaned.html,
      subject,
      files: await files.verify(t.files)
    })
  }
  const settings: Settings = { ...base, senderName, signatureHtml: signature.html, templates }
  const store = await readStore()
  store[account.toLowerCase()] = settings
  await writeFile(filePath(), JSON.stringify(store, null, 2), 'utf8')
  logger.info('settings saved')
  const used = new Set<string>()
  for (const acc of Object.values(store)) {
    for (const t of normalizeSettings(acc).templates) for (const f of t.files) used.add(f.id)
  }
  await files.prune(used)
  return settings
}
