import { utils, write } from 'xlsx'

export const exportHeaders = [
  'Date', 'Account', 'Category', 'Subcategory', 'Note', 'INR',
  'Income/Expense', 'Tag', 'Description', 'Amount', 'Currency', 'Account',
]

export const testAccounts = {
  defaultAccounts: ['Bank', 'Wallet'],
  investmentAccounts: ['Investments', 'Other Investments'],
}

export const testCategoryConfig = {
  categoryTypes: { Everyday: ['General'], Needs: ['Groceries', 'Rent'], Wants: ['Dining'] },
}

export function transaction(account: string, type: string, amount: unknown, category = 'General', date: unknown = '21-11-2026 10:45:25') {
  return [date, account, category, '', '', amount, type, '', '', 999, 'USD', 12345]
}

export function workbookFile(rows: unknown[][], header = exportHeaders, bookType: 'biff8' | 'xlsx' = 'biff8'): ArrayBuffer {
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([header, ...rows]), 'Transactions')
  return write(workbook, { type: 'array', bookType })
}
