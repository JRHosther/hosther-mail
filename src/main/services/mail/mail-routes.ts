import { app } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { logger } from '../diagnostics/logger'

/**
 * Which name the app connects to for an account, when it is not the Hosther server's
 * own name (a network that lets only the customer's domain through), and the server
 * addresses that name was checked against. No secrets: kept as plain JSON.
 */
export interface MailRoute {
  host: string
  addresses: string[]
}

type Routes = Record<string, MailRoute>

function routesPath(): string {
  return join(app.getPath('userData'), 'mail-routes.json')
}

async function readRoutes(): Promise<Routes> {
  try {
    const raw = JSON.parse(await readFile(routesPath(), 'utf8')) as unknown
    return raw && typeof raw === 'object' ? (raw as Routes) : {}
  } catch {
    return {}
  }
}

async function writeRoutes(routes: Routes): Promise<void> {
  try {
    await writeFile(routesPath(), JSON.stringify(routes), 'utf8')
  } catch (err) {
    logger.warn('saving mail route failed', err)
  }
}

export async function loadRoute(email: string): Promise<MailRoute | null> {
  const r = (await readRoutes())[email.toLowerCase()]
  return r && typeof r.host === 'string' && Array.isArray(r.addresses) ? r : null
}

export async function saveRoute(email: string, route: MailRoute): Promise<void> {
  const routes = await readRoutes()
  routes[email.toLowerCase()] = route
  await writeRoutes(routes)
}

export async function clearRoute(email: string): Promise<void> {
  const routes = await readRoutes()
  if (!(email.toLowerCase() in routes)) return
  delete routes[email.toLowerCase()]
  await writeRoutes(routes)
}
