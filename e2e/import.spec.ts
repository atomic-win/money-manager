import { expect, test } from '@playwright/test'
import { testAccounts, transaction, workbookFile } from '../src/test/workbook.ts'

test('imports XLSX, validates accounts, replaces with XLS, and fits a mobile screen', async ({ page }) => {
  // Override only the editable config module; exercise the real XLS parser and UI.
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  const input = page.getByLabel('Choose an Excel file')
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(4)
  await input.setInputFiles({
    name: 'money.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 10000),
      transaction('Bank', 'Expense', 2000),
      transaction('Bank', 'Transfer-Out', 3000, 'Investments'),
      transaction('Investments', 'Transfer-Out', 500, 'Bank'),
    ], undefined, 'xlsx')),
  })
  await expect(page.getByRole('status')).toContainText('4 transactions imported')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('10,000.00')
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('2,500.00')
  await expect(page.getByRole('row', { name: /Expense/ })).toContainText('2,000.00')
  await page.screenshot({ path: 'test-results/summary-desktop.png', fullPage: true })

  await input.setInputFiles({
    name: 'unknown.xls', mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(workbookFile([transaction('Unlisted Bank', 'Transfer-Out', 10, 'Unlisted Fund')])),
  })
  await expect(page.getByRole('alert')).toContainText('Unlisted Bank')
  await expect(page.getByRole('alert')).toContainText('Unlisted Fund')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('10,000.00')

  await input.setInputFiles({
    name: 'replacement.xls', mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Income', 50)])),
  })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('50.00')
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('0.00')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/summary-mobile.png', fullPage: true })
  await page.reload()
  await expect(page.getByLabel('Not imported')).toHaveCount(3)
})

test('the empty account config produces actionable errors', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default { defaultAccounts: [], investmentAccounts: [] }',
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'money.xls', mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(workbookFile([transaction('Amazon Pay', 'Income', 50)])),
  })
  await expect(page.getByRole('alert')).toContainText('Unlisted account: "Amazon Pay"')
  await expect(page.getByRole('alert')).toContainText('src/config/accounts.json')
  await expect(page.getByLabel('Not imported')).toHaveCount(3)
})
