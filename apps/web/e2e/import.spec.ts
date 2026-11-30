import { expect, test } from '@playwright/test'
import { testAccounts, testCategoryConfig, transaction, workbookFile } from '../src/test/workbook.ts'
import { signIn } from './auth.ts'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-21T12:00:00Z'))
  await page.route('**/src/config/expense-categories.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testCategoryConfig)}`,
  }))
  await page.goto('/')
  await signIn(page)
})

test('imports XLSX, validates accounts, replaces with XLS, and fits a mobile screen', async ({ page }) => {
  // Override only the editable config module; exercise the real XLS parser and UI.
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  const input = page.getByLabel('Choose an Excel file')
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(5)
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
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('5,500.00')
  await expect(page.getByRole('columnheader', { name: '% of income' })).toBeVisible()
  await expect(page.getByRole('row', { name: /Surplus/ }).getByRole('cell', { name: '55.00%' })).toBeVisible()
  const panel = page.getByRole('complementary', { name: 'Filters and file upload' })
  const summary = page.getByRole('region', { name: 'Summary' })
  await expect(panel.getByLabel('Date range')).toBeVisible()
  await expect(panel.getByLabel('Choose an Excel file')).toBeVisible()
  expect(await panel.evaluate((element) => element.getBoundingClientRect().left))
    .toBeGreaterThan(await summary.evaluate((element) => element.getBoundingClientRect().right))
  expect(await panel.getByLabel('Choose an Excel file').evaluate((element) => element.getBoundingClientRect().top))
    .toBeGreaterThan(await panel.getByRole('group', { name: 'Summary filters' }).evaluate((element) => element.getBoundingClientRect().bottom))
  await page.screenshot({ path: 'test-results/summary-desktop.png', fullPage: true })

  await input.setInputFiles({
    name: 'unknown.xls', mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(workbookFile([transaction('Unlisted Bank', 'Transfer-Out', 10, 'Unlisted Fund')])),
  })
  await expect(page.getByRole('alert')).toContainText('Unlisted Bank')
  await expect(page.getByRole('alert')).toContainText('Unlisted Fund')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('10,000.00')
  await page.reload()
  await expect(page.getByRole('status')).toContainText('money.xlsx - 4 transactions imported')
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('5,500.00')

  await input.setInputFiles({
    name: 'replacement.xls', mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Income', 50)])),
  })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('50.00')
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('0.00')
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await summary.evaluate((element) => element.getBoundingClientRect().top))
    .toBeGreaterThan(await panel.evaluate((element) => element.getBoundingClientRect().bottom))
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.getByRole('table').locator('..').evaluate((container) => container.scrollWidth <= container.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/summary-mobile.png', fullPage: true })
  await page.reload()
  await expect(page.getByRole('status')).toContainText('replacement.xls - 1 transactions imported')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('50.00')
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('50.00')
  await page.getByRole('button', { name: 'Clear saved data' }).click()
  await page.reload()
  await expect(page.getByLabel('Not imported')).toHaveCount(4)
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
  await expect(page.getByRole('alert')).toContainText('apps/web/src/config/accounts.json')
  await expect(page.getByLabel('Not imported')).toHaveCount(4)
})

test('selects months, calendar years, and inclusive custom ranges on mobile', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'dated.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 100, 'General', '31-12-2025 23:59:59'),
      transaction('Bank', 'Income', 200, 'General', '01-01-2026 00:00:00'),
      transaction('Bank', 'Expense', 20, 'General', '31-01-2026 23:59:59'),
      transaction('Bank', 'Transfer-Out', 50, 'Investments', '31-01-2026 23:59:59'),
      transaction('Investments', 'Transfer-Out', 10, 'Bank', '01-02-2026 00:00:00'),
    ], undefined, 'xlsx')),
  })
  const selector = page.getByLabel('Date range')
  await expect(selector).toHaveValue('year')
  await expect(page.getByLabel('Year (January-December)')).toHaveValue('2026')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('200.00')
  await page.getByRole('button', { name: 'Previous date window' }).click()
  await expect(page.getByLabel('Year (January-December)')).toHaveValue('2025')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('100.00')
  await page.getByRole('button', { name: 'Next date window' }).click()
  await expect(page.getByLabel('Year (January-December)')).toHaveValue('2026')
  await selector.selectOption('month')
  await page.getByRole('button', { name: 'Previous date window' }).click()
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2026-01')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('200.00')
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('50.00')
  await expect(page.getByRole('row', { name: /Expense/ })).toContainText('20.00')
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('130.00')
  await expect(page.getByRole('row', { name: /Investment/ }).getByRole('cell', { name: '25.00%' })).toBeVisible()
  await selector.selectOption('year')
  await page.getByLabel('Year (January-December)').selectOption('2025')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('100.00')

  await selector.selectOption('custom')
  await page.getByLabel('Start date', { exact: true }).fill('2026-01-31')
  await page.getByLabel('End date (inclusive)').fill('2026-01-31')
  await page.getByRole('button', { name: 'Next date window' }).click()
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2026-02-01')
  await expect(page.getByLabel('End date (inclusive)')).toHaveValue('2026-02-01')
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('10.00')
  await page.getByRole('button', { name: 'Previous date window' }).click()
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2026-01-31')
  await expect(page.getByRole('cell', { name: 'N/A' })).toHaveCount(4)
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText(/-\D*70\.00/)
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('50.00')
  await expect(page.getByRole('row', { name: /Expense/ })).toContainText('20.00')
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/date-range-mobile.png', fullPage: true })
  await page.getByLabel('End date (inclusive)').fill('2026-01-30')
  await expect(page.getByRole('alert')).toContainText('Start date must be on or before end date.')
  await expect(page.getByLabel('Select a valid date range')).toHaveCount(4)
  await page.getByLabel('Start date', { exact: true }).fill('2026-01-29')
  await expect(page.getByText('No transactions in this period.')).toBeVisible()
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('0.00')
  await selector.selectOption('all')
  await expect(page.getByRole('button', { name: 'Previous date window' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Next date window' })).toBeDisabled()
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('300.00')
  await page.reload()
  await expect(selector).toHaveValue('all')
  await expect(page.getByRole('row', { name: /Income/ })).toContainText('300.00')
})

test('toggles monthly and annual EMA from the generic filters panel', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'ema.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 100, 'General', '01-10-2026'),
      transaction('Bank', 'Income', 300, 'General', '01-11-2026'),
    ], undefined, 'xlsx')),
  })
  const panel = page.getByRole('complementary', { name: 'Filters and file upload' })
  const toggle = panel.getByRole('switch', { name: 'Exponential moving average (EMA)' })
  await toggle.check()
  await expect(panel.getByLabel('Decay rate')).toHaveValue('0.2')
  await expect(page.getByRole('row', { name: /^Income / })).toContainText('1,680.00')
  await panel.getByLabel('Date range').selectOption('month')
  await expect(page.getByRole('row', { name: /^Income / })).toContainText('140.00')
  await panel.getByLabel('Decay rate').fill('0.5')
  await expect(page.getByRole('row', { name: /^Income / })).toContainText('200.00')
  await panel.getByRole('button', { name: 'Next date window' }).click()
  await expect(page.getByText('EMA is unavailable for future periods.')).toBeVisible()
  await panel.getByLabel('Date range').selectOption('all')
  await expect(toggle).toBeDisabled()
  await expect(toggle).not.toBeChecked()
  await expect(page.getByRole('row', { name: /^Income / })).toContainText('400.00')
})

test('charts the complete workbook monthly with rolling and EMA values and percentage tooltips', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  const rows = Array.from({ length: 15 }, (_, index) => {
    const date = new Date(Date.UTC(2025, index, 1))
    const day = `01-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${date.getUTCFullYear()}`
    return [
      transaction('Bank', 'Income', (index + 1) * 100, 'General', day),
      transaction('Bank', 'Expense', 10, 'General', day),
      transaction('Bank', 'Transfer-Out', 20, 'Investments', day),
    ]
  }).flat()
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'history.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile(rows, undefined, 'xlsx')),
  })
  const history = page.getByRole('region', { name: 'Monthly history' })
  const chart = history.getByLabel('Monthly income, investment, expense, and surplus', { exact: true })
  const tooltip = history.getByRole('status')
  expect(await history.evaluate((element) => element.getBoundingClientRect().top))
    .toBeGreaterThan(await page.getByRole('table').evaluate((element) => element.getBoundingClientRect().bottom))
  await chart.focus()
  await chart.press('End')
  await expect(tooltip).toContainText('Mar 2026')
  await expect(tooltip).toContainText('11,400.00 (100.00%)')
  await expect(tooltip).toContainText('120.00 (1.05%)')
  await expect(tooltip).toContainText('240.00 (2.11%)')
  await expect(tooltip).toContainText('11,040.00 (96.84%)')
  await chart.press('Home')
  await expect(tooltip).toContainText('Jan 2025')
  await expect(tooltip).toContainText('100.00 (100.00%)')
  await page.screenshot({ path: 'test-results/monthly-history.png', fullPage: true })

  await page.getByLabel('Year (January-December)').selectOption('2025')
  await chart.focus()
  await chart.press('End')
  await expect(tooltip).toContainText('Mar 2026')
  await expect(tooltip).toContainText('11,400.00 (100.00%)')
  await page.getByLabel('Date range').selectOption('custom')
  await page.getByLabel('Start date', { exact: true }).fill('2026-02-01')
  await page.getByLabel('End date (inclusive)').fill('2026-02-15')
  await chart.focus()
  await chart.press('End')
  await expect(tooltip).toContainText('Mar 2026')
  await expect(tooltip).toContainText('1,500.00 (100.00%)')

  await page.getByLabel('Date range').selectOption('month')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).check()
  await chart.focus()
  await chart.press('End')
  await expect(tooltip).toContainText('1,117.59 (100.00%)')
  await page.getByLabel('Date range').selectOption('year')
  await chart.focus()
  await chart.press('End')
  await expect(tooltip).toContainText('13,411.11 (100.00%)')

  await page.setViewportSize({ width: 375, height: 812 })
  await expect(chart).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'zero-income.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Expense', 5)], undefined, 'xlsx')),
  })
  await chart.focus()
  await chart.press('Home')
  await expect(tooltip).toContainText('60.00 (N/A)')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).uncheck()
  await chart.focus()
  await chart.press('Home')
  await expect(tooltip).toContainText('5.00 (N/A)')
})

test('opens the expense type breakdown with shared filters, percentages, and chart rules', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'expenses.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
      transaction('Bank', 'Expense', 100, 'Groceries', '02-01-2026'),
      transaction('Investments', 'Expense', 200, 'Rent', '03-01-2026'),
      transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
      transaction('Bank', 'Expense', 100, 'Groceries', '02-02-2026'),
      transaction('Bank', 'Expense', 50, 'Dining', '03-02-2026'),
    ], undefined, 'xlsx')),
  })
  await page.getByLabel('Date range').selectOption('month')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).check()
  await page.getByLabel('Decay rate').fill('0.5')
  await page.getByRole('link', { name: 'Expense', exact: true }).click()
  await expect(page).toHaveURL(/\/expenses$/)
  await expect(page.getByRole('region', { name: 'Expense breakdown', exact: true })).toBeVisible()
  await expect(page.getByLabel('Date range')).toHaveValue('month')
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2026-02')
  await expect(page.getByRole('switch', { name: 'Exponential moving average (EMA)' })).toBeChecked()
  await expect(page.getByLabel('Decay rate')).toHaveValue('0.5')
  await expect(page.getByRole('row', { name: /^Needs / })).toContainText('200.00')
  await expect(page.getByRole('row', { name: /^Needs / }).getByRole('cell', { name: '20.00%' })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Wants / })).toContainText('25.00')
  await expect(page.getByRole('row', { name: /^Wants / }).getByRole('cell', { name: '2.50%' })).toBeVisible()
  const history = page.getByRole('region', { name: 'Expense category history' })
  const chart = history.getByLabel('Monthly expenses by category type', { exact: true })
  await chart.focus()
  await chart.press('End')
  await expect(history.getByRole('status')).toContainText('200.00 (20.00%)')
  await expect(history.getByRole('status')).toContainText('25.00 (2.50%)')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).uncheck()
  await page.getByLabel('Date range').selectOption('year')
  await chart.focus()
  await chart.press('End')
  await expect(history.getByRole('status')).toContainText('400.00 (20.00%)')
  await expect(history.getByRole('status')).toContainText('50.00 (2.50%)')
  await page.screenshot({ path: 'test-results/expense-breakdown.png', fullPage: true })
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByLabel('Date range')).toHaveValue('year')
  await expect(page.getByRole('switch', { name: 'Exponential moving average (EMA)' })).not.toBeChecked()
  await expect(page.getByRole('row', { name: /^Expense / })).toContainText('450.00')
  await page.goBack()
  await page.reload()
  await expect(page).toHaveURL(/\/expenses$/)
  await expect(page.getByRole('row', { name: /^Needs / })).toContainText('400.00')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('revalidates expense mappings on restore and preserves valid data after unknown-category imports', async ({ page }) => {
  let categories: { categoryTypes: Record<string, string[]> } = { categoryTypes: { Needs: ['Groceries'] } }
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.route('**/src/config/expense-categories.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(categories)}`,
  }))
  await page.goto('/expenses')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'groceries.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Expense', 25, 'Groceries')], undefined, 'xlsx')),
  })
  await expect(page.getByRole('row', { name: /^Needs / })).toContainText('25.00')
  await expect(page.getByRole('row', { name: /^Needs / }).getByRole('cell', { name: 'N/A' })).toBeVisible()
  categories = { categoryTypes: {} }
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Unlisted expense category: "Groceries"')
  categories = { categoryTypes: { Essentials: ['Groceries'] } }
  await page.reload()
  await expect(page.getByRole('row', { name: /^Essentials / })).toContainText('25.00')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'unknown.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Expense', 50, 'Dining')], undefined, 'xlsx')),
  })
  await expect(page.getByRole('alert')).toContainText('Unlisted expense category: "Dining"')
  await expect(page.getByRole('row', { name: /^Essentials / })).toContainText('25.00')
  await page.reload()
  await expect(page.getByRole('row', { name: /^Essentials / })).toContainText('25.00')
})

test('drills through categories and subcategories and lists actual selected-window transactions', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.route('**/src/config/expense-categories.json*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default { categoryTypes: { Needs: ["Home / food", "Groceries", "Rent"] } }',
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'details.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
      transaction('Bank', 'Expense', 100, 'Home / food', '15-01-2026 08:00:00', { subcategory: 'Fresh / fruit', note: 'January grocery' }),
      transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
      transaction('Bank', 'Expense', 150, 'Home / food', '10-02-2026 09:30:45', { subcategory: 'Fresh / fruit', note: 'Morning grocery' }),
      transaction('Bank', 'Expense', 150, 'Home / food', '10-02-2026 09:30:45', { subcategory: 'Fresh / fruit', note: 'Morning grocery' }),
      transaction('Bank', 'Expense', 50, 'Home / food', '20-02-2026 14:45:30', {
        subcategory: 'Fresh / fruit', note: 'Late grocery', tag: 'weekly', description: 'Fruit order', originalAmount: 12.5, currency: 'USD',
      }),
      transaction('Bank', 'Expense', 75, 'Home / food', '28-02-2026', { subcategory: 'Vegetables' }),
      transaction('Bank', 'Expense', 25, 'Home / food', '26-02-2026', { note: 'No subcategory' }),
      transaction('Bank', 'Expense', 999, 'Groceries', '10-02-2026', { subcategory: 'Fresh / fruit', note: 'Different category' }),
    ], undefined, 'xlsx')),
  })
  await page.getByLabel('Date range').selectOption('month')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).check()
  await page.getByLabel('Decay rate').fill('0.5')
  await page.getByRole('link', { name: 'Expense', exact: true }).click()
  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(breadcrumbs.getByRole('listitem')).toHaveText(['Overview', 'Expenses'])
  await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText('Expenses')
  await page.getByRole('table').getByRole('link', { name: 'Needs', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Categories in Needs', exact: true })).toBeVisible()
  await expect(breadcrumbs.getByRole('listitem')).toHaveText(['Overview', 'Expenses', 'Needs'])
  await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText('Needs')
  await expect(breadcrumbs.getByRole('link', { name: 'Needs', exact: true })).toHaveCount(0)
  await page.getByRole('table').getByRole('link', { name: 'Home / food', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Subcategories in Home / food', exact: true })).toBeVisible()
  await expect(breadcrumbs.getByRole('listitem')).toHaveText(['Overview', 'Expenses', 'Needs', 'Home / food'])
  await page.getByRole('table').getByRole('link', { name: 'Fresh / fruit', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Subcategory: Fresh / fruit', exact: true })).toBeVisible()
  await expect(breadcrumbs.getByRole('listitem')).toHaveText(['Overview', 'Expenses', 'Needs', 'Home / food', 'Fresh / fruit'])
  await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText('Fresh / fruit')
  await expect(breadcrumbs.getByRole('link', { name: 'Fresh / fruit', exact: true })).toHaveCount(0)
  expect(new URL(page.url()).pathname).toContain('Home%20%2F%20food')
  await expect(page.getByLabel('Date range')).toHaveValue('month')
  await expect(page.getByLabel('Decay rate')).toHaveValue('0.5')
  await expect(page.getByRole('row', { name: /^Fresh \/ fruit / })).toContainText('225.00')
  const list = page.getByRole('region', { name: 'Transactions', exact: true })
  const chart = page.getByRole('region', { name: 'Subcategory history', exact: true })
  expect(await list.evaluate((element) => element.getBoundingClientRect().top))
    .toBeGreaterThan(await chart.evaluate((element) => element.getBoundingClientRect().bottom))
  await expect(list.getByRole('row')).toHaveCount(4)
  const latest = list.getByRole('row').nth(1)
  await expect(latest).toContainText('20-02-2026 14:45:30')
  await expect(latest).toContainText('Bank')
  await expect(latest).toContainText('Late grocery')
  await expect(latest).toContainText('50.00')
  await expect(latest).toContainText('weekly')
  await expect(latest).toContainText('Fruit order')
  await expect(latest).toContainText('12.5 USD')
  await expect(list.getByText('Morning grocery', { exact: true })).toHaveCount(2)
  await expect(list.getByText('Different category', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/subcategory-transactions.png', fullPage: true })
  await page.getByRole('button', { name: 'Previous date window' }).click()
  await expect(list.getByRole('row')).toHaveCount(2)
  await expect(list).toContainText('January grocery')
  await page.getByRole('button', { name: 'Next date window' }).click()
  await page.getByLabel('Date range').selectOption('custom')
  await page.getByLabel('Start date', { exact: true }).fill('2026-02-10')
  await page.getByLabel('End date (inclusive)').fill('2026-02-10')
  await expect(list.getByRole('row')).toHaveCount(3)
  await expect(list.getByText('Morning grocery', { exact: true })).toHaveCount(2)
  await page.getByLabel('End date (inclusive)').fill('2026-02-09')
  await expect(list).toContainText('Transactions unavailable: Start date must be on or before end date.')
  await page.getByLabel('End date (inclusive)').fill('2026-02-10')
  await breadcrumbs.getByRole('link', { name: 'Home / food', exact: true }).click()
  await page.getByRole('table').getByRole('link', { name: 'Unspecified', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Subcategory: Unspecified', exact: true })).toBeVisible()
  await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText('Unspecified')
  await expect(list).toContainText('No transactions for this subcategory in the selected date range.')
  await page.getByLabel('Date range').selectOption('month')
  await expect(list).toContainText('No subcategory')
  await page.reload()
  await expect(list).toContainText('No subcategory')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goto('/expenses/Needs/Missing')
  await expect(page.getByRole('alert')).toContainText('not present in the imported workbook')
})

test('persists filters across reload, replacement uploads, and clearing workbook data', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'first.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 100, 'Salary', '01-01-2026'),
      transaction('Bank', 'Income', 200, 'Salary', '10-02-2026'),
    ], undefined, 'xlsx')),
  })
  await page.getByLabel('Date range').selectOption('month')
  await page.getByRole('switch', { name: 'Exponential moving average (EMA)' }).check()
  await page.getByLabel('Decay rate').fill('0.35')
  await page.reload()
  await expect(page.getByLabel('Date range')).toHaveValue('month')
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2026-02')
  await expect(page.getByRole('switch', { name: 'Exponential moving average (EMA)' })).toBeChecked()
  await expect(page.getByLabel('Decay rate')).toHaveValue('0.35')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'replacement.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([transaction('Bank', 'Income', 300, 'Salary', '01-03-2026')], undefined, 'xlsx')),
  })
  await expect(page.getByLabel('Date range')).toHaveValue('month')
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2026-02')
  await expect(page.getByRole('switch', { name: 'Exponential moving average (EMA)' })).toBeChecked()
  await expect(page.getByLabel('Decay rate')).toHaveValue('0.35')
  await page.getByLabel('Date range').selectOption('custom')
  await page.getByLabel('Start date', { exact: true }).fill('2026-03-01')
  await page.getByLabel('End date (inclusive)').fill('2026-03-15')
  await page.reload()
  await expect(page.getByLabel('Date range')).toHaveValue('custom')
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2026-03-01')
  await expect(page.getByLabel('End date (inclusive)')).toHaveValue('2026-03-15')
  await page.getByRole('button', { name: 'Clear saved data' }).click()
  await page.reload()
  await expect(page.getByLabel('Not imported')).toHaveCount(4)
  await expect(page.getByLabel('Date range')).toHaveValue('custom')
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2026-03-01')
  await expect(page.getByLabel('End date (inclusive)')).toHaveValue('2026-03-15')
})

test('applies the inclusive global data start to charts and drill-down transactions and restores excluded history', async ({ page }) => {
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(testAccounts)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'cutoff.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 100, 'Salary', '01-01-2026'),
      transaction('Bank', 'Expense', 20, 'Groceries', '09-01-2026 23:59:59', { subcategory: 'Fruit', note: 'Before cutoff' }),
      transaction('Bank', 'Income', 50, 'Salary', '10-01-2026 00:00:00'),
      transaction('Bank', 'Expense', 10, 'Groceries', '10-01-2026 00:00:00', { subcategory: 'Fruit', note: 'At cutoff' }),
      transaction('Bank', 'Income', 200, 'Salary', '01-02-2026'),
      transaction('Bank', 'Expense', 40, 'Groceries', '02-02-2026', { subcategory: 'Fruit', note: 'After cutoff' }),
    ], undefined, 'xlsx')),
  })
  await page.getByLabel('Data start date', { exact: true }).fill('2026-01-10')
  await expect(page.getByRole('row', { name: /^Income / })).toContainText('250.00')
  const history = page.getByRole('region', { name: 'Monthly history', exact: true })
  const chart = history.getByLabel('Monthly income, investment, expense, and surplus', { exact: true })
  await chart.focus()
  await chart.press('Home')
  await expect(history.getByRole('status')).toContainText('Jan 2026')
  await expect(history.getByRole('status')).toContainText('50.00 (100.00%)')
  await expect(history.getByRole('status')).toContainText('10.00 (20.00%)')
  await page.getByRole('link', { name: 'Expense', exact: true }).click()
  await page.getByRole('table').getByRole('link', { name: 'Needs', exact: true }).click()
  await page.getByRole('table').getByRole('link', { name: 'Groceries', exact: true }).click()
  await page.getByRole('table').getByRole('link', { name: 'Fruit', exact: true }).click()
  const list = page.getByRole('region', { name: 'Transactions', exact: true })
  await expect(list.getByRole('row')).toHaveCount(3)
  await expect(list.getByText('At cutoff', { exact: true })).toBeVisible()
  await expect(list.getByText('Before cutoff', { exact: true })).toHaveCount(0)
  await page.getByLabel('Data start date', { exact: true }).fill('2026-02-01')
  await expect(list.getByRole('row')).toHaveCount(2)
  const detailHistory = page.getByRole('region', { name: 'Subcategory history', exact: true })
  const detailChart = detailHistory.getByLabel('Monthly expenses by subcategory', { exact: true })
  await detailChart.focus()
  await detailChart.press('Home')
  await expect(detailHistory.getByRole('status')).toContainText('Feb 2026')
  await expect(detailHistory.getByRole('status')).toContainText('40.00 (20.00%)')
  await page.reload()
  await expect(page.getByLabel('Data start date', { exact: true })).toHaveValue('2026-02-01')
  await expect(list.getByRole('row')).toHaveCount(2)
  await page.getByLabel('Data start date', { exact: true }).fill('')
  await expect(list.getByRole('row')).toHaveCount(4)
  await expect(list.getByText('Before cutoff', { exact: true })).toBeVisible()
})

test('revalidates saved data using the current account configuration on reload', async ({ page }) => {
  let config = testAccounts
  await page.route('**/src/config/accounts.json*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `export default ${JSON.stringify(config)}`,
  }))
  await page.goto('/')
  await page.getByLabel('Choose an Excel file').setInputFiles({
    name: 'saved.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookFile([
      transaction('Bank', 'Income', 100),
      transaction('Bank', 'Transfer-Out', 50, 'Investments'),
    ], undefined, 'xlsx')),
  })
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('50.00')
  config = { defaultAccounts: ['Bank', 'Investments'], investmentAccounts: [] }
  await page.reload()
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('0.00')
  await expect(page.getByRole('row', { name: /Surplus/ })).toContainText('100.00')
  config = { defaultAccounts: ['Bank'], investmentAccounts: [] }
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Unlisted account: "Investments"')
  await expect(page.getByLabel('Not imported')).toHaveCount(4)
  config = testAccounts
  await page.reload()
  await expect(page.getByRole('row', { name: /Investment/ })).toContainText('50.00')
})
