import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { createAppRouter } from './router'
import { transaction, workbookFile } from '@/test/workbook'
import { WORKBOOK_STORAGE_KEY as WORKBOOK_KEY } from '@/lib/workbook-storage'
import { FILTER_STORAGE_KEY as FILTER_KEY } from '@/lib/filter-storage'

const WORKBOOK_STORAGE_KEY = `${WORKBOOK_KEY}:test-user`
const FILTER_STORAGE_KEY = `${FILTER_KEY}:test-user`

vi.mock('@/components/auth-gate', () => ({
  AuthGate: ({ children }: { children: (uid: string) => ReactNode }) => children('test-user'),
}))

let testRouter: ReturnType<typeof createAppRouter>

function App() {
  return <RouterProvider router={testRouter} />
}

beforeEach(async () => {
  localStorage.removeItem(WORKBOOK_STORAGE_KEY)
  localStorage.removeItem(FILTER_STORAGE_KEY)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 21, 12))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  testRouter = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }))
  await testRouter.load()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.removeItem('other-app:test')
})

vi.mock('@/config/accounts.json', () => ({
  default: { defaultAccounts: ['Bank'], investmentAccounts: ['Investments'] },
}))

vi.mock('@/config/expense-categories.json', () => ({
  default: { categoryTypes: { Everyday: ['General'], Needs: ['Groceries', 'Rent'], Wants: ['Dining'] } },
}))

function xls(name: string, rows: unknown[][]) {
  const isXlsx = /\.xlsx$/i.test(name)
  const data = workbookFile(rows, undefined, isXlsx ? 'xlsx' : 'biff8')
  const file = new File([data], name, {
    type: isXlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.ms-excel',
  })
  Object.defineProperty(file, 'arrayBuffer', { value: async () => data })
  return file
}

it.each(['xls', 'xlsx', 'XLSX'])('imports %s files into four rows and replaces rather than accumulates totals', async (extension) => {
  const user = userEvent.setup()
  render(<App />)
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(5)
  expect(screen.getAllByLabelText('Not imported')).toHaveLength(4)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls(`first.${extension}`, [transaction('Bank', 'Income', 50)]))
  expect(await screen.findByText(`first.${extension} - 1 transactions imported.`)).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  await user.upload(input, xls(`second.${extension}`, [transaction('Bank', 'Expense', 20)]))
  expect(await screen.findByText(`second.${extension} - 1 transactions imported.`)).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('20.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent(/-\D*20\.00/)
})

it('lists missing accounts and preserves the previous successful summary after failure', async () => {
  const user = userEvent.setup()
  render(<App />)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls('valid.xls', [transaction('Bank', 'Income', 50)]))
  await screen.findByText('valid.xls - 1 transactions imported.')
  await user.upload(input, xls('invalid.xls', [transaction('Missing Bank', 'Transfer-Out', 100, 'Missing Fund')]))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Missing Bank')
  expect(alert).toHaveTextContent('Missing Fund')
  expect(alert).toHaveTextContent('previous successful upload')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  await user.upload(input, xls('valid.xls', [transaction('Bank', 'Income', 75)]))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('75.00')
})

it('filters all four totals by month, calendar year, and inclusive custom dates', async () => {
  const user = userEvent.setup()
  render(<App />)
  expect(screen.getByLabelText('Date range')).toBeDisabled()
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('dated.xlsx', [
    transaction('Bank', 'Income', 100, 'General', '31-12-2025 23:59:59'),
    transaction('Bank', 'Income', 200, 'General', '01-01-2026 00:00:00'),
    transaction('Bank', 'Expense', 20, 'General', '31-01-2026 23:59:59'),
    transaction('Bank', 'Transfer-Out', 50, 'Investments', '31-01-2026 23:59:59'),
    transaction('Investments', 'Transfer-Out', 10, 'Bank', '01-02-2026 00:00:00'),
  ]))
  const selector = screen.getByLabelText('Date range')
  expect(selector).toHaveValue('year')
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2026')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('200.00')
  await user.selectOptions(selector, 'all')
  expect(selector).toHaveValue('all')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('300.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('240.00')
  expect(within(screen.getByRole('row', { name: /Investment/ })).getByRole('cell', { name: '13.33%' })).toBeInTheDocument()

  await user.selectOptions(selector, 'month')
  expect(screen.getByLabelText('Month')).toHaveValue('2026-02')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-01' } })
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('200.00')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('50.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('20.00')

  await user.selectOptions(selector, 'year')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('140.00')
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2026')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('40.00')
  expect(within(screen.getByRole('row', { name: /Investment/ })).getByRole('cell', { name: '20.00%' })).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Year (January-December)'), '2025')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('100.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('100.00')

  await user.selectOptions(selector, 'custom')
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-01-31' } })
  fireEvent.change(screen.getByLabelText('End date (inclusive)'), { target: { value: '2026-01-31' } })
  expect(screen.getByText('2 transactions in the selected period.')).toBeInTheDocument()
  expect(screen.getAllByRole('cell', { name: 'N/A' })).toHaveLength(4)
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent(/-\D*70\.00/)
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('50.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('20.00')

  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-02-01' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Start date must be on or before end date.')
  expect(screen.queryAllByRole('cell', { name: 'N/A' })).toHaveLength(0)
  expect(screen.getAllByLabelText('Select a valid date range')).toHaveLength(4)
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose both a valid start date and end date.')

  await user.selectOptions(selector, 'month')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a valid month.')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-03' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByText('No transactions in this period.')).toBeInTheDocument()
  expect(screen.getAllByRole('cell', { name: 'N/A' })).toHaveLength(4)
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('0.00')

  await user.selectOptions(selector, 'all')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('300.00')
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(5)
})

it('navigates years, months, and equal-length custom windows and disables unavailable actions', async () => {
  const user = userEvent.setup()
  render(<App />)
  const previous = screen.getByRole('button', { name: 'Previous date window' })
  const next = screen.getByRole('button', { name: 'Next date window' })
  expect(previous).toBeDisabled()
  expect(next).toBeDisabled()
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('windows.xlsx', [
    transaction('Bank', 'Income', 10, 'General', '30-11-2026'),
    transaction('Bank', 'Income', 20, 'General', '01-12-2026'),
    transaction('Bank', 'Income', 80, 'General', '01-01-2027'),
  ]))
  await user.click(previous)
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2025')
  expect(screen.getByText('No transactions in this period.')).toBeInTheDocument()
  await user.click(next)
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('30.00')
  await user.click(next)
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2027')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('80.00')
  await user.click(next)
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2028')

  const selector = screen.getByLabelText('Date range')
  await user.selectOptions(selector, 'month')
  await user.click(previous)
  expect(screen.getByLabelText('Month')).toHaveValue('2026-12')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('20.00')
  await user.click(next)
  expect(screen.getByLabelText('Month')).toHaveValue('2027-01')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('80.00')

  await user.selectOptions(selector, 'custom')
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-25' } })
  fireEvent.change(screen.getByLabelText('End date (inclusive)'), { target: { value: '2026-12-31' } })
  await user.click(next)
  expect(screen.getByLabelText('Start date')).toHaveValue('2027-01-01')
  expect(screen.getByLabelText('End date (inclusive)')).toHaveValue('2027-01-07')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('80.00')
  await user.click(previous)
  expect(screen.getByLabelText('Start date')).toHaveValue('2026-12-25')
  expect(screen.getByLabelText('End date (inclusive)')).toHaveValue('2026-12-31')
  fireEvent.change(screen.getByLabelText('End date (inclusive)'), { target: { value: '2026-12-24' } })
  expect(previous).toBeDisabled()
  expect(next).toBeDisabled()

  await user.selectOptions(selector, 'all')
  expect(previous).toBeDisabled()
  expect(next).toBeDisabled()
  await user.selectOptions(selector, 'month')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '9999-12' } })
  expect(previous).toBeEnabled()
  expect(next).toBeDisabled()
})

it('switches between normal totals and monthly EMA with a configurable decay rate', async () => {
  const user = userEvent.setup()
  render(<App />)
  const toggle = screen.getByRole('switch', { name: 'Exponential moving average (EMA)' })
  expect(toggle).toBeDisabled()
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('ema.xlsx', [
    transaction('Bank', 'Income', 100, 'General', '01-01-2026'),
    transaction('Bank', 'Expense', 20, 'General', '01-01-2026'),
    transaction('Bank', 'Transfer-Out', 50, 'Investments', '01-01-2026'),
    transaction('Bank', 'Income', 300, 'General', '01-02-2026'),
    transaction('Bank', 'Expense', 60, 'General', '01-02-2026'),
    transaction('Investments', 'Transfer-Out', 10, 'Bank', '01-02-2026'),
  ]))
  const selector = screen.getByLabelText('Date range')
  expect(toggle).not.toBeChecked()
  await user.selectOptions(selector, 'month')
  await user.click(toggle)
  expect(screen.getByLabelText('Decay rate')).toHaveValue(0.2)
  expect(screen.getByRole('columnheader', { name: 'EMA (INR)' })).toBeInTheDocument()
  expect(within(screen.getByRole('row', { name: /^Income / })).getByRole('cell', { name: /140\.00/ })).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('28.00')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('38.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('74.00')
  expect(within(screen.getByRole('row', { name: /Investment/ })).getByRole('cell', { name: '27.14%' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Decay rate'), { target: { value: '0.5' } })
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('200.00')
  fireEvent.change(screen.getByLabelText('Decay rate'), { target: { value: '0' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Decay rate must be greater than 0 and at most 1.')
  await user.click(toggle)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('300.00')
  await user.click(toggle)
  await user.selectOptions(selector, 'custom')
  expect(toggle).toBeDisabled()
  expect(toggle).not.toBeChecked()
  expect(screen.getByRole('columnheader', { name: 'Total (INR)' })).toBeInTheDocument()
  await user.selectOptions(selector, 'all')
  expect(toggle).toBeDisabled()
})

it('uses December for past annual EMA and the current month for this year, excluding future data', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('annual-ema.xlsx', [
    transaction('Bank', 'Income', 100, 'General', '01-11-2025'),
    transaction('Bank', 'Income', 300, 'General', '01-12-2025'),
    transaction('Bank', 'Income', 999, 'General', '01-12-2026'),
  ]))
  await user.click(screen.getByRole('switch', { name: 'Exponential moving average (EMA)' }))
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('144.31')
  expect(screen.getByText(/EMA through 2026-11/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Previous date window' }))
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('1,680.00')
  expect(screen.getByText(/EMA through 2025-12/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next date window' }))
  await user.click(screen.getByRole('button', { name: 'Next date window' }))
  expect(screen.getByText('EMA is unavailable for future periods.')).toBeInTheDocument()
  expect(screen.getAllByRole('cell', { name: 'N/A' })).toHaveLength(8)
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(screen.getByText('EMA is unavailable for future periods.')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-11' } })
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('12.03')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2025-10' } })
  expect(screen.getByText('EMA is unavailable before the first imported month.')).toBeInTheDocument()
})

it('sorts expense types and categories by descending current amounts without changing chart order', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('sorted-expenses.xlsx', [
    transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
    transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
    transaction('Bank', 'Expense', 10, 'Groceries', '01-01-2026'),
    transaction('Bank', 'Expense', 500, 'Rent', '01-01-2026'),
    transaction('Bank', 'Expense', 600, 'Dining', '01-01-2026'),
    transaction('Bank', 'Expense', 200, 'Groceries', '01-02-2026'),
    transaction('Bank', 'Expense', 20, 'Rent', '01-02-2026'),
    transaction('Bank', 'Expense', 150, 'Dining', '01-02-2026'),
  ]))
  await user.click(screen.getByRole('link', { name: 'Expense' }))
  const order = () => within(screen.getByRole('table')).getAllByRole('link').map((link) => link.textContent)
  expect(order()).toEqual(['Wants', 'Needs'])
  expect(within(screen.getByRole('list', { name: 'Chart series' })).getAllByRole('listitem').map((item) => item.textContent))
    .toEqual(['Needs', 'Wants'])
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(order()).toEqual(['Needs', 'Wants'])
  const ema = screen.getByRole('switch', { name: 'Exponential moving average (EMA)' })
  await user.click(ema)
  expect(order()).toEqual(['Wants', 'Needs'])
  await user.click(within(screen.getByRole('table')).getByRole('link', { name: 'Needs' }))
  expect(order()).toEqual(['Rent', 'Groceries'])
  await user.click(ema)
  expect(order()).toEqual(['Groceries', 'Rent'])
  await user.click(screen.getByRole('button', { name: 'Previous date window' }))
  expect(order()).toEqual(['Rent', 'Groceries'])
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-03' } })
  expect(order()).toEqual(['Groceries', 'Rent'])
  await user.click(ema)
  await user.selectOptions(screen.getByLabelText('Date range'), 'year')
  await user.click(screen.getByRole('button', { name: 'Next date window' }))
  expect(screen.getAllByRole('cell', { name: 'N/A' })).toHaveLength(4)
  expect(order()).toEqual(['Groceries', 'Rent'])
})

it('sorts subcategories by descending amount across date, EMA, and data-start changes', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('sorted-subcategories.xlsx', [
    transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
    transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
    transaction('Bank', 'Expense', 10, 'Groceries', '01-01-2026', { subcategory: 'Fruit' }),
    transaction('Bank', 'Expense', 500, 'Groceries', '01-01-2026', { subcategory: 'Vegetables' }),
    transaction('Bank', 'Expense', 200, 'Groceries', '01-02-2026', { subcategory: 'Fruit' }),
    transaction('Bank', 'Expense', 20, 'Groceries', '01-02-2026', { subcategory: 'Vegetables' }),
    transaction('Bank', 'Expense', 100, 'Groceries', '01-02-2026'),
  ]))
  await user.click(screen.getByRole('link', { name: 'Expense' }))
  await user.click(within(screen.getByRole('table')).getByRole('link', { name: 'Needs' }))
  await user.click(within(screen.getByRole('table')).getByRole('link', { name: 'Groceries' }))
  const order = () => within(screen.getByRole('table')).getAllByRole('link').map((link) => link.textContent)
  expect(order()).toEqual(['Vegetables', 'Fruit', 'Unspecified'])
  expect(within(screen.getByRole('list', { name: 'Chart series' })).getAllByRole('listitem').map((item) => item.textContent))
    .toEqual(['Unspecified', 'Fruit', 'Vegetables'])
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(order()).toEqual(['Fruit', 'Unspecified', 'Vegetables'])
  await user.click(screen.getByRole('switch', { name: 'Exponential moving average (EMA)' }))
  expect(order()).toEqual(['Vegetables', 'Fruit', 'Unspecified'])
  fireEvent.change(screen.getByLabelText('Data start date'), { target: { value: '2026-02-01' } })
  expect(order()).toEqual(['Fruit', 'Unspecified', 'Vegetables'])
})

it('keeps the selected period on import failure and successful replacement', async () => {
  const user = userEvent.setup()
  render(<App />)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls('original.xlsx', [transaction('Bank', 'Income', 10)]))
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  await user.upload(input, xls('invalid.xlsx', [transaction('Bank', 'Income', 20, 'General', 'invalid')]))
  expect(screen.getByRole('alert')).toHaveTextContent('Row 2: Date must be a valid')
  expect(screen.getByLabelText('Date range')).toHaveValue('month')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('10.00')

  await user.upload(input, xls('replacement.xlsx', [transaction('Bank', 'Income', 30, 'General', '01-03-2027')]))
  expect(screen.getByLabelText('Date range')).toHaveValue('month')
  expect(screen.getByLabelText('Month')).toHaveValue('2026-11')
  expect(screen.getByText('No transactions in this period.')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2027-03' } })
  expect(screen.getByLabelText('Month')).toHaveValue('2027-03')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('30.00')
})

it('shows rounded percentages for every row without clamping negative values or values above 100%', async () => {
  const user = userEvent.setup()
  render(<App />)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls('ratios.xlsx', [
    transaction('Bank', 'Income', 3),
    transaction('Bank', 'Expense', 4),
    transaction('Bank', 'Transfer-Out', 2, 'Investments'),
  ]))
  for (const [name, value] of [['Income', '100.00%'], ['Investment', '66.67%'], ['Expense', '133.33%'], ['Surplus', '-100.00%']]) {
    expect(within(screen.getByRole('row', { name: new RegExp(`^${name} `) })).getByRole('cell', { name: value })).toBeInTheDocument()
  }
  await user.upload(input, xls('withdrawal.xlsx', [
    transaction('Bank', 'Income', 1),
    transaction('Investments', 'Transfer-Out', 2, 'Bank'),
  ]))
  expect(within(screen.getByRole('row', { name: /Investment/ })).getByRole('cell', { name: '-200.00%' })).toBeInTheDocument()
  expect(within(screen.getByRole('row', { name: /Surplus/ })).getByRole('cell', { name: '300.00%' })).toBeInTheDocument()
})

it('restores the workbook and filename after remount and can still filter all imported dates', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('saved.xlsx', [
    transaction('Bank', 'Income', 100, 'General', '31-12-2025'),
    transaction('Bank', 'Income', 200, 'General', '01-01-2026'),
    transaction('Bank', 'Transfer-Out', 50, 'Investments', '01-01-2026'),
  ]))
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  unmount()
  render(<App />)
  expect(screen.getByRole('status')).toHaveTextContent('saved.xlsx - 3 transactions imported.')
  expect(screen.getByLabelText('Date range')).toHaveValue('month')
  expect(screen.getByLabelText('Month')).toHaveValue('2026-01')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('200.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('150.00')
  await user.selectOptions(screen.getByLabelText('Date range'), 'all')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('300.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('250.00')
  await user.selectOptions(screen.getByLabelText('Date range'), 'year')
  await user.selectOptions(screen.getByLabelText('Year (January-December)'), '2025')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('100.00')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('0.00')
})

it('defaults to the current year but retains the saved year after the calendar changes', async () => {
  vi.setSystemTime(new Date(2028, 11, 31, 12))
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  expect(screen.getByLabelText('Date range')).toHaveValue('year')
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2028')
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('other-years.xlsx', [
    transaction('Bank', 'Income', 10, 'General', '01-01-2025'),
    transaction('Bank', 'Income', 20, 'General', '01-01-2029'),
  ]))
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2028')
  expect(screen.getByText('No transactions in this period.')).toBeInTheDocument()
  expect(screen.getAllByRole('cell', { name: 'N/A' })).toHaveLength(4)
  unmount()
  vi.setSystemTime(new Date(2029, 0, 1, 12))
  render(<App />)
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2028')
  await user.selectOptions(screen.getByLabelText('Year (January-December)'), '2029')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('20.00')
})

it('remembers EMA, rate, all date fields, and filters after clearing the workbook', async () => {
  const user = userEvent.setup()
  let view = render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('filters.xlsx', [
    transaction('Bank', 'Income', 100, 'Salary', '01-01-2026'),
    transaction('Bank', 'Income', 200, 'Salary', '10-02-2026'),
  ]))
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  await user.click(screen.getByRole('switch', { name: 'Exponential moving average (EMA)' }))
  fireEvent.change(screen.getByLabelText('Decay rate'), { target: { value: '0.35' } })
  await user.selectOptions(screen.getByLabelText('Date range'), 'year')
  await user.click(screen.getByRole('button', { name: 'Previous date window' }))
  view.unmount()
  view = render(<App />)
  expect(screen.getByLabelText('Year (January-December)')).toHaveValue('2025')
  expect(screen.getByRole('switch', { name: 'Exponential moving average (EMA)' })).toBeChecked()
  expect(screen.getByLabelText('Decay rate')).toHaveValue(0.35)
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(screen.getByLabelText('Month')).toHaveValue('2026-02')
  await user.selectOptions(screen.getByLabelText('Date range'), 'custom')
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-02-05' } })
  fireEvent.change(screen.getByLabelText('End date (inclusive)'), { target: { value: '2026-02-19' } })
  view.unmount()
  view = render(<App />)
  expect(screen.getByLabelText('Date range')).toHaveValue('custom')
  expect(screen.getByLabelText('Start date')).toHaveValue('2026-02-05')
  expect(screen.getByLabelText('End date (inclusive)')).toHaveValue('2026-02-19')
  const stored = localStorage.getItem(FILTER_STORAGE_KEY)
  await user.click(screen.getByRole('button', { name: 'Clear saved data' }))
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).toBe(stored)
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBeNull()
  view.unmount()
  render(<App />)
  expect(screen.getByLabelText('Date range')).toHaveValue('custom')
  expect(screen.getByLabelText('Start date')).toHaveValue('2026-02-05')
})

it.each(['{broken', JSON.stringify({ version: 1, filters: { mode: 'unexpected' } })])('reports corrupt saved filters and recovers with valid settings (%s)', async (stored) => {
  localStorage.setItem(FILTER_STORAGE_KEY, stored)
  const user = userEvent.setup()
  render(<App />)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not restore filters')
  expect(screen.getByLabelText('Date range')).toHaveValue('year')
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).toBe(stored)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('valid.xlsx', [transaction('Bank', 'Income', 50)]))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).not.toBe(stored)
})

it('keeps the previous filters on storage failure and can retry successfully', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('valid.xlsx', [transaction('Bank', 'Income', 50)]))
  const stored = localStorage.getItem(FILTER_STORAGE_KEY)
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('No storage space', 'QuotaExceededError')
  })
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(screen.getByRole('alert')).toHaveTextContent('Could not save filters')
  expect(screen.getByLabelText('Date range')).toHaveValue('year')
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).toBe(stored)
  setItem.mockRestore()
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Date range')).toHaveValue('month')
})

it('applies an inclusive data-start cutoff before all totals and EMA without changing the stored workbook', async () => {
  const user = userEvent.setup()
  let view = render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('cutoff.xlsx', [
    transaction('Bank', 'Income', 100, 'Salary', '01-01-2026'),
    transaction('Bank', 'Expense', 20, 'Groceries', '09-01-2026 23:59:59'),
    transaction('Bank', 'Income', 50, 'Salary', '10-01-2026 00:00:00'),
    transaction('Bank', 'Expense', 10, 'Groceries', '10-01-2026 00:00:00'),
    transaction('Bank', 'Income', 200, 'Salary', '01-02-2026'),
    transaction('Bank', 'Expense', 40, 'Groceries', '02-02-2026'),
  ]))
  const stored = localStorage.getItem(WORKBOOK_STORAGE_KEY)
  fireEvent.change(screen.getByLabelText('Data start date'), { target: { value: '2026-01-10' } })
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('250.00')
  expect(screen.getByRole('row', { name: /^Expense / })).toHaveTextContent('50.00')
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-01' } })
  await user.click(screen.getByRole('switch', { name: 'Exponential moving average (EMA)' }))
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('50.00')
  await user.click(screen.getByRole('button', { name: 'Next date window' }))
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('80.00')
  expect(screen.getByRole('row', { name: /^Expense / })).toHaveTextContent('16.00')
  fireEvent.change(screen.getByLabelText('Data start date'), { target: { value: '2026-02-01' } })
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('200.00')
  view.unmount()
  view = render(<App />)
  expect(screen.getByLabelText('Data start date')).toHaveValue('2026-02-01')
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('200.00')
  fireEvent.change(screen.getByLabelText('Data start date'), { target: { value: '' } })
  expect(screen.getByRole('row', { name: /^Income / })).toHaveTextContent('160.00')
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBe(stored)
  fireEvent.change(screen.getByLabelText('Data start date'), { target: { value: '2027-01-01' } })
  expect(screen.getByText('EMA is unavailable because no transactions are included.')).toBeInTheDocument()
  expect(screen.getByText('No transactions on or after the data start date.')).toBeInTheDocument()
})

it('loads existing saved filters without a data-start field while preserving their selection', () => {
  const stored = JSON.stringify({ version: 1, filters: {
    mode: 'custom', month: '2025-03', year: '2025', start: '2025-03-01', end: '2025-03-15', emaEnabled: false, decayRate: '0.35',
  } })
  localStorage.setItem(FILTER_STORAGE_KEY, stored)
  render(<App />)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Data start date')).toHaveValue('')
  expect(screen.getByLabelText('Date range')).toHaveValue('custom')
  expect(screen.getByLabelText('Start date')).toHaveValue('2025-03-01')
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).toBe(stored)
})

it.each(['QuotaExceededError', 'SecurityError'])('preserves the previous data when saving fails with %s', async (name) => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls('previous.xlsx', [transaction('Bank', 'Income', 50)]))
  const previous = localStorage.getItem(WORKBOOK_STORAGE_KEY)
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage denied', name)
  })
  await user.upload(input, xls('replacement.xlsx', [transaction('Bank', 'Income', 100)]))
  expect(screen.getByRole('alert')).toHaveTextContent(name === 'QuotaExceededError'
    ? 'Browser storage is full' : 'Cannot save the workbook to browser storage')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBe(previous)
  setItem.mockRestore()
  unmount()
  render(<App />)
  expect(screen.getByRole('status')).toHaveTextContent('previous.xlsx')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
})

it.each([
  '{broken json',
  JSON.stringify({ version: 2, filename: 'saved.xlsx', content: 'AA==' }),
  JSON.stringify({ version: 1, filename: 'saved.xlsx', content: '!!!' }),
])('reports corrupt saved data and lets a new valid upload replace it (%s)', async (stored) => {
  const user = userEvent.setup()
  localStorage.setItem(WORKBOOK_STORAGE_KEY, stored)
  render(<App />)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not restore saved data')
  expect(screen.getAllByLabelText('Not imported')).toHaveLength(4)
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBe(stored)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('fixed.xlsx', [transaction('Bank', 'Income', 50)]))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).not.toBe(stored)
})

it('shows a storage error rather than crashing when storage access is blocked', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Storage denied', 'SecurityError')
  })
  render(<App />)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not restore saved data: Storage denied')
  expect(screen.getByLabelText('Choose an Excel file')).toBeEnabled()
})

it('clears only this app\'s saved workbook and preserves it when removal fails', async () => {
  const user = userEvent.setup()
  localStorage.setItem('other-app:test', 'keep me')
  const { unmount } = render(<App />)
  await user.upload(screen.getByLabelText('Choose an Excel file'), xls('saved.xlsx', [transaction('Bank', 'Income', 50)]))
  const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new DOMException('Storage denied', 'SecurityError')
  })
  await user.click(screen.getByRole('button', { name: 'Clear saved data' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Could not clear saved data')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).not.toBeNull()
  removeItem.mockRestore()
  await user.click(screen.getByRole('button', { name: 'Clear saved data' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getAllByLabelText('Not imported')).toHaveLength(4)
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBeNull()
  expect(localStorage.getItem('other-app:test')).toBe('keep me')
  unmount()
  render(<App />)
  expect(screen.getAllByLabelText('Not imported')).toHaveLength(4)
})
