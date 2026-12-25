import { expect, test } from '@playwright/test'
import { signIn } from './auth.ts'
import { testAccounts, testCategoryConfig, transaction, workbookFile } from '../src/test/workbook.ts'

test('requires login on deep links, persists sessions, and isolates account data', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.route('**/src/config/expense-categories.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testCategoryConfig)}`,
  }))
  await page.goto('/expenses')
  await expect(page.getByRole('heading', { name: 'Sign in to Money Manager' })).toBeVisible()
  await expect(page.getByLabel('Choose an Excel file')).toHaveCount(0)
  const alice = `alice-${crypto.randomUUID()}@example.com`
  await signIn(page, alice)
  const profileResponse = page.waitForResponse('http://127.0.0.1:8181/api/users/me')
  await page.getByRole('button', { name: 'Test API connection' }).click()
  const response = await profileResponse
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({
    email: alice, name: expect.any(String),
    userId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    preferredCurrency: 'USD', preferredLocale: 'en-US',
  })
  await expect(page.getByText(/API verified user:/)).toContainText(alice)
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'alice.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Income', 50)], undefined, 'xlsx')),
  })
  await page.getByLabel('Date range').selectOption('all')
  await page.reload()
  await expect(page.getByText(`Signed in as ${alice}`, { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('alice.xlsx - 1 transactions imported')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByLabel('Choose an Excel file')).toHaveCount(0)
  await expect(page.getByText(/alice.xlsx/)).toHaveCount(0)
  await expect(page.getByText(/API verified user:/)).toHaveCount(0)
  await signIn(page)
  await expect(page.getByLabel('Not imported')).toHaveCount(4)
  await expect(page.getByLabel('Date range')).toHaveValue('year')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await signIn(page, alice)
  await expect(page.getByRole('status')).toContainText('alice.xlsx - 1 transactions imported')
  await expect(page.getByLabel('Date range')).toHaveValue('all')
})

test('the Go API rejects requests without a valid Firebase ID token', async ({ request }) => {
  const missing = await request.get('http://127.0.0.1:8181/api/users/me')
  expect(missing.status()).toBe(401)
  const invalid = await request.get('http://127.0.0.1:8181/api/users/me', {
    headers: { Authorization: 'Bearer not-a-token' },
  })
  expect(invalid.status()).toBe(401)
})

test('updates preferences through authenticated cross-origin PATCH requests', async ({ page }) => {
  await page.goto('/')
  await signIn(page, `preferences-${crypto.randomUUID()}@example.com`)
  const profileResponse = page.waitForResponse('http://127.0.0.1:8181/api/users/me')
  await page.getByRole('button', { name: 'Test API connection' }).click()
  const response = await profileResponse
  const original = await response.json()
  const authorization = await response.request().headerValue('authorization')
  if (!authorization) throw new Error('Expected authenticated profile request')

  const result = await page.evaluate(async (token) => {
    const endpoint = 'http://127.0.0.1:8181/api/users/me'
    const updates = []
    for (const preferences of [{ preferredCurrency: 'INR' }, { preferredLocale: 'en-IN' }]) {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      })
      updates.push({ status: response.status, body: await response.text() })
    }
    const profile = await fetch(endpoint, { headers: { Authorization: token } })
    return { updates, status: profile.status, profile: await profile.json() }
  }, authorization)

  expect(result.updates).toEqual([{ status: 204, body: '' }, { status: 204, body: '' }])
  expect(result.status).toBe(200)
  expect(result.profile).toEqual({ ...original, preferredCurrency: 'INR', preferredLocale: 'en-IN' })
})
