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

    // Unknown domain is rejected locally by the resolver, without any network call.
    await page.getByLabel('Adres e-mail').fill('jan@nie-hosther.example')
    await page.getByLabel('Hasło').fill('cokolwiek')
    await page.getByRole('button', { name: 'Zaloguj się' }).click()
    await expect(page.getByRole('alert')).toContainText('nie jest obsługiwany przez Hosther')
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
