import { BrowserWindow, dialog, protocol, session, shell, type WebContents } from 'electron'
import { MESSAGE_SCHEME } from '@shared/ipc'
import { logger } from '../diagnostics/logger'
import { assessLink } from './links'
import type { MessageCache } from './message-cache'

const MESSAGE_PREFIX = `${MESSAGE_SCHEME}://message/`
const LINK_PREFIX = `${MESSAGE_SCHEME}://link/`

/** Must run before app 'ready'. */
export function registerMessageScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MESSAGE_SCHEME, privileges: { standard: true, secure: true } }
  ])
}

function messageCsp(allowRemoteImages: boolean): string {
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `img-src data:${allowRemoteImages ? ' https: http:' : ''}`,
    'font-src data:',
    "form-action 'none'",
    "base-uri 'none'",
    // CSP-level sandbox on top of the iframe's sandbox attribute: no scripts, no popups.
    'sandbox'
  ].join('; ')
}

/** Serves sanitized message bodies at hosther-msg://message/<token>. */
export function handleMessageProtocol(cache: MessageCache): void {
  session.defaultSession.protocol.handle(MESSAGE_SCHEME, (request) => {
    if (!request.url.startsWith(MESSAGE_PREFIX)) {
      // Link URLs are intercepted in will-frame-navigate; nothing to show here.
      return new Response(null, { status: 204 })
    }
    const token = request.url.slice(MESSAGE_PREFIX.length).split(/[/?#]/)[0] ?? ''
    const render = cache.getRender(token)
    if (!render) return new Response('', { status: 404 })
    return new Response(render.html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': messageCsp(render.allowRemoteImages),
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-store'
      }
    })
  })
}

export function isMessageUrl(url: string): boolean {
  return url.startsWith(MESSAGE_PREFIX)
}

export function isLinkUrl(url: string): boolean {
  return url.startsWith(LINK_PREFIX)
}

/**
 * A link inside a message was clicked: confirm with the user, warn about
 * deceptive links, and open only http/https/mailto in the system browser.
 */
export async function handleLinkClick(
  url: string,
  contents: WebContents,
  cache: MessageCache
): Promise<void> {
  const [token, index] = url.slice(LINK_PREFIX.length).split('/')
  const link = token ? cache.getRender(token)?.links[Number(index)] : undefined
  if (!link) return

  const check = assessLink(link.href, link.text)
  if (!check.openable) return

  const isMail = link.href.startsWith('mailto:')
  const warnings: string[] = []
  if (check.mismatch) {
    warnings.push(
      `Uwaga: tekst linku wskazuje na „${check.shownHost}”, ale link naprawdę prowadzi do „${check.realHost}”. ` +
        'Tak często wyglądają próby wyłudzenia danych.'
    )
  }
  if (check.punycode) {
    warnings.push('Uwaga: adres zawiera nietypowe znaki, które mogą udawać znaną stronę.')
  }
  const suspicious = warnings.length > 0
  const shownAddress = link.href.length > 300 ? `${link.href.slice(0, 300)}…` : link.href

  const win = BrowserWindow.fromWebContents(contents)
  const options: Electron.MessageBoxOptions = {
    type: suspicious ? 'warning' : 'question',
    title: 'Hosther Mail',
    message: isMail ? 'Napisać wiadomość na ten adres?' : 'Otworzyć stronę w przeglądarce?',
    detail: [shownAddress, ...warnings].join('\n\n'),
    buttons: [isMail ? 'Otwórz' : 'Otwórz stronę', 'Anuluj'],
    defaultId: suspicious ? 1 : 0,
    cancelId: 1,
    noLink: true
  }
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options)
  if (response !== 0) return

  // No URL in the log: links are part of message content.
  logger.info('opening link from message', { suspicious })
  await shell.openExternal(link.href)
}
