import { describe, expect, it } from 'vitest'
import { importXls } from './import-xls'
import { expenseGroups, expenseTransactions } from './expense-groups'
import { filterDateWindow, getPeriodSummary, type PeriodOptions } from './period-summary'
import { decodeSubcategory, expenseLink } from './expense-navigation'
import { buildHistorySeries } from './chart-series'
import { testAccounts, testCategoryConfig, transaction, workbookFile } from '@/test/workbook'

const { transactions } = importXls(workbookFile([
  transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
  transaction('Bank', 'Expense', 100, 'Groceries', '02-01-2026'),
  transaction('Investments', 'Expense', 200, 'Rent', '03-01-2026'),
  transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
  transaction('Bank', 'Expense', 100, 'Groceries', '02-02-2026'),
  transaction('Bank', 'Expense', 50, 'Dining', '03-02-2026'),
  transaction('Bank', 'Transfer-Out', 500, 'Investments', '04-02-2026'),
]), testAccounts, testCategoryConfig)

const options: PeriodOptions = {
  window: { mode: 'month', month: '2026-02', year: '2026', start: '2026-01-01', end: '2026-02-28' },
  ema: false, alpha: 0.2, currentMonth: '2026-02',
}

describe('expense category types', () => {
  it('combines categories by type and retains all-account income and the complete timeline', () => {
    const groups = expenseGroups(transactions)
    expect(groups.map((group) => group.name)).toEqual(['Needs', 'Wants'])
    expect(groups.map((group) => group.transactions.length)).toEqual([7, 7])
    const summaries = groups.map((group) => getPeriodSummary(group.transactions, options).summary)
    expect(summaries.map((summary) => summary?.expensePaise)).toEqual([10000, 5000])
    expect(summaries.map((summary) => summary?.incomePaise)).toEqual([100000, 100000])
    const rolling = groups.map((group) => buildHistorySeries(group.transactions, 'year', false, 0.2, '2026-02').at(-1)?.summary)
    expect(rolling.map((summary) => summary?.expensePaise)).toEqual([40000, 5000])
    expect(rolling.map((summary) => summary?.incomePaise)).toEqual([200000, 200000])
  })

  it('seeds late-starting categories with zero and keeps category EMA additive', () => {
    const groups = expenseGroups(transactions)
    const summaries = groups.map((group) => getPeriodSummary(group.transactions, { ...options, ema: true }).summary)
    expect(summaries.map((summary) => summary?.expensePaise)).toEqual([26000, 1000])
    expect(summaries.map((summary) => summary?.incomePaise)).toEqual([100000, 100000])
    expect(getPeriodSummary(transactions, { ...options, ema: true }).summary?.expensePaise).toBe(27000)
    const annual = groups.map((group) => getPeriodSummary(group.transactions, {
      ...options, window: { ...options.window, mode: 'year' }, ema: true,
    }).summary)
    expect(annual.map((summary) => summary?.expensePaise)).toEqual([312000, 12000])
  })

  it('keeps zero rows for an empty selected period without creating income/transfer categories', () => {
    const groups = expenseGroups(transactions)
    const empty = groups.map((group) => getPeriodSummary(group.transactions, {
      ...options, window: { ...options.window, month: '2026-03' },
    }).summary)
    expect(empty.map((summary) => summary?.expensePaise)).toEqual([0, 0])
    expect(expenseGroups(transactions.filter((row) => row.expenseCategoryType === undefined))).toEqual([])
  })

  it('isolates categories and subcategories while preserving income, history, and duplicate transactions', () => {
    const { transactions: rows } = importXls(workbookFile([
      transaction('Bank', 'Income', 1000, 'Salary', '01-01-2026'),
      transaction('Bank', 'Income', 1000, 'Salary', '01-02-2026'),
      transaction('Bank', 'Expense', 100, 'Groceries', '10-01-2026', { subcategory: 'Fruit' }),
      transaction('Bank', 'Expense', 150, 'Groceries', '10-02-2026 09:30:45', { subcategory: 'Fruit', note: 'duplicate' }),
      transaction('Bank', 'Expense', 150, 'Groceries', '10-02-2026 09:30:45', { subcategory: 'Fruit', note: 'duplicate' }),
      transaction('Bank', 'Expense', 50, 'Groceries', '11-02-2026', { subcategory: 'Vegetables' }),
      transaction('Bank', 'Expense', 25, 'Groceries', '12-02-2026'),
      transaction('Bank', 'Expense', 5, 'Groceries', '13-02-2026', { subcategory: 'Unspecified' }),
      transaction('Bank', 'Expense', 999, 'Rent', '14-02-2026', { subcategory: 'Fruit' }),
      transaction('Bank', 'Expense', 75, 'Dining', '15-02-2026', { subcategory: 'Fruit' }),
    ]), testAccounts, testCategoryConfig)
    const categories = expenseGroups(rows, { categoryType: 'Needs' })
    expect(categories.map((group) => group.name)).toEqual(['Groceries', 'Rent'])
    const groups = expenseGroups(rows, { categoryType: 'Needs', category: 'Groceries' })
    expect(groups.map((group) => group.scope.subcategory)).toEqual(['', 'Fruit', 'Unspecified', 'Vegetables'])
    expect(new Set(groups.map((group) => group.id)).size).toBe(4)
    const scope = { categoryType: 'Needs', category: 'Groceries', subcategory: 'Fruit' }
    const leaf = expenseGroups(rows, scope)[0]
    expect(leaf?.transactions).toHaveLength(rows.length)
    expect(getPeriodSummary(leaf?.transactions, options).summary?.expensePaise).toBe(30000)
    expect(getPeriodSummary(leaf?.transactions, { ...options, ema: true }).summary?.expensePaise).toBe(14000)
    expect(getPeriodSummary(leaf?.transactions, options).summary?.incomePaise).toBe(100000)
    const selected = filterDateWindow(expenseTransactions(rows, scope), options.window)
    expect(selected.map((row) => row.amountPaise)).toEqual([15000, 15000])
    expect(selected.map((row) => row.rowNumber)).toEqual([6, 5])
    expect(expenseTransactions(rows, { ...scope, subcategory: '' }).map((row) => row.amountPaise)).toEqual([2500])
    expect(expenseTransactions(rows, { ...scope, subcategory: 'Unspecified' }).map((row) => row.amountPaise)).toEqual([500])
  })

  it('uses unambiguous links for blank subcategories and preserves special characters as route parameters', () => {
    expect(expenseLink({ categoryType: 'Needs / shared', category: 'Food & home', subcategory: '' })).toEqual({
      to: '/expenses/$categoryType/$category/$subcategory',
      params: { categoryType: 'Needs / shared', category: 'Food & home', subcategory: 'name:' },
    })
    expect(decodeSubcategory('name:')).toBe('')
    expect(decodeSubcategory('name:Fresh / fruit')).toBe('Fresh / fruit')
    expect(decodeSubcategory('name:name:')).toBe('name:')
    expect(decodeSubcategory('invalid')).toBeUndefined()
  })
})
