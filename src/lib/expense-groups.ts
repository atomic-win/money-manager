import type { DatedAmounts } from './import-xls'

export function expenseGroups(transactions: DatedAmounts[]) {
  const types = [...new Set(transactions.flatMap((row) => row.expenseCategoryType ? [row.expenseCategoryType] : []))].sort()
  return types.map((name) => ({
    name,
    transactions: transactions.map((row) => ({
      date: row.date,
      incomePaise: row.incomePaise,
      expensePaise: row.expenseCategoryType === name ? row.expensePaise : 0,
      investmentPaise: 0,
    })),
  }))
}
