import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from './App'
import { transaction, workbookFile } from '@/test/workbook'

vi.mock('@/config/accounts.json', () => ({
  default: { defaultAccounts: ['Bank'], investmentAccounts: ['Investments'] },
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
  expect(selector).toHaveValue('all')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('300.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('240.00')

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
  await user.selectOptions(screen.getByLabelText('Year (January-December)'), '2025')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('100.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('100.00')

  await user.selectOptions(selector, 'custom')
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-01-31' } })
  fireEvent.change(screen.getByLabelText('End date (inclusive)'), { target: { value: '2026-01-31' } })
  expect(screen.getByText('2 transactions in the selected period.')).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent(/-\D*70\.00/)
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Investment/ })).toHaveTextContent('50.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('20.00')

  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-02-01' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Start date must be on or before end date.')
  expect(screen.getAllByLabelText('Select a valid date range')).toHaveLength(4)
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose both a valid start date and end date.')

  await user.selectOptions(selector, 'month')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a valid month.')
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-03' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByText('No transactions in this period.')).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Surplus/ })).toHaveTextContent('0.00')

  await user.selectOptions(selector, 'all')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('300.00')
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(5)
})

it('keeps the selected period on import failure and resets it only on a successful replacement', async () => {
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
  expect(screen.getByLabelText('Date range')).toHaveValue('all')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Date range'), 'month')
  expect(screen.getByLabelText('Month')).toHaveValue('2027-03')
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('30.00')
})
