import type { DatedAmounts } from './import-xls'

export interface ExpenseScope {
  categoryType?: string
  category?: string
  subcategory?: string
}

export function matchesExpenseScope(row: DatedAmounts, scope: ExpenseScope): boolean {
  return row.expenseCategoryType !== undefined
    && (scope.categoryType === undefined || row.expenseCategoryType === scope.categoryType)
    && (scope.category === undefined || row.expenseDetails?.category === scope.category)
    && (scope.subcategory === undefined || row.expenseDetails?.subcategory === scope.subcategory)
}

export function expenseGroups(transactions: DatedAmounts[], scope: ExpenseScope = {}) {
  const values = [...new Set(transactions.filter((row) => matchesExpenseScope(row, scope)).flatMap((row) => {
    const value = scope.category !== undefined ? row.expenseDetails?.subcategory
      : scope.categoryType !== undefined ? row.expenseDetails?.category : row.expenseCategoryType
    return value === undefined ? [] : [value]
  }))].sort()
  return values.map((value) => {
    const childScope: ExpenseScope = scope.category !== undefined ? { ...scope, subcategory: value }
      : scope.categoryType !== undefined ? { ...scope, category: value } : { categoryType: value }
    return {
      id: JSON.stringify([scope.categoryType, scope.category, value]),
      name: value || 'Unspecified',
      scope: childScope,
      transactions: transactions.map((row) => ({
        date: row.date,
        incomePaise: row.incomePaise,
        expensePaise: matchesExpenseScope(row, childScope) ? row.expensePaise : 0,
        investmentPaise: 0,
      })),
    }
  })
}

export function expenseTransactions(transactions: DatedAmounts[], scope: ExpenseScope) {
  return transactions.flatMap((row) => matchesExpenseScope(row, scope) && row.expenseDetails ? [{
    ...row.expenseDetails, date: row.date, amountPaise: row.expensePaise,
  }] : []).sort((a, b) => b.dateTime.localeCompare(a.dateTime) || b.rowNumber - a.rowNumber)
}
