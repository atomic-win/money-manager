import { describe, expect, it } from 'vitest'
import { importXls } from './import-xls'
import { expenseGroups } from './expense-groups'
import { getPeriodSummary, type PeriodOptions } from './period-summary'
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
})
