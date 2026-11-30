import { expect, type Page } from '@playwright/test'

export async function signIn(page: Page, email = `test-${crypto.randomUUID()}@example.com`) {
  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  const popup = await popupPromise
  await popup.waitForLoadState()
  await popup.getByRole('button', { name: 'Add new account' }).click()
  await popup.locator('#email-input').fill(email)
  await popup.getByRole('button', { name: 'Sign in with Google.com' }).click()
  await expect(page.getByText(`Signed in as ${email}`, { exact: true })).toBeVisible()
}
