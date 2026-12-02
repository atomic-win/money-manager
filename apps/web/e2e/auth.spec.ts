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
    id: expect.any(String), email: alice, name: expect.any(String),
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
