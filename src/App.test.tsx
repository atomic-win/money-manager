import { render, screen, within } from '@testing-library/react'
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

it.each(['xls', 'xlsx', 'XLSX'])('imports %s files into three rows and replaces rather than accumulates totals', async (extension) => {
  const user = userEvent.setup()
  render(<App />)
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4)
  expect(screen.getAllByLabelText('Not imported')).toHaveLength(3)
  const input = screen.getByLabelText('Choose an Excel file')
  await user.upload(input, xls(`first.${extension}`, [transaction('Bank', 'Income', 50)]))
  expect(await screen.findByText(`first.${extension} - 1 transactions imported.`)).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('50.00')
  await user.upload(input, xls(`second.${extension}`, [transaction('Bank', 'Expense', 20)]))
  expect(await screen.findByText(`second.${extension} - 1 transactions imported.`)).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Income/ })).toHaveTextContent('0.00')
  expect(screen.getByRole('row', { name: /Expense/ })).toHaveTextContent('20.00')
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
