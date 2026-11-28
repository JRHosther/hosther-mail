import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Smoke test: the built app starts and shows the login screen.
// It never connects to a mail server.
test('app starts on the login screen with a hardened renderer', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'hosther-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`]
  })
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Zaloguj się do poczty' })).toBeVisible()
    await expect(page.getByLabel('Adres e-mail')).toBeVisible()
    await expect(page.getByLabel('Hasło')).toBeVisible()

    // The renderer must have no Node access.
    expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe(
      'undefined'
    )

    // An incomplete address is rejected on the login screen itself. This test must never
    // reach the network: any other address would be looked up and tried on the live
    // mail server (failed logins count towards fail2ban).
    await page.getByLabel('Adres e-mail').fill('jan')
    await page.getByLabel('Hasło').fill('cokolwiek')
    await page.getByRole('button', { name: 'Zaloguj się' }).click()
    await expect(page.getByRole('alert')).toContainText('nie wygląda na adres e-mail')
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
