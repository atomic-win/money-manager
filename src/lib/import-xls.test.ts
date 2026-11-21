import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { ImportError, importXls, summarizeTransactions } from './import-xls'
import { exportHeaders, testAccounts, transaction, workbookFile } from '@/test/workbook'

describe('fixed-format XLS import', () => {
  it('calculates all-account income/expenses and signed investment movement without counting transfers as income', () => {
    const { summary } = importXls(workbookFile([
      transaction('Bank', 'Income', 10000),
      transaction('Bank', 'Expense', 2000),
      transaction('Bank', 'Transfer-Out', 3000, 'Investments'),
      transaction('Investments', 'Income', 100),
      transaction('Investments', 'Expense', 50),
      transaction('Investments', 'Transfer-Out', 400, 'Bank'),
      transaction('Investments', 'Transfer-Out', 600, 'Other Investments'),
      transaction('Bank', 'Transfer-Out', 200, 'Wallet'),
    ]), testAccounts)
    expect(summary).toEqual({
      incomePaise: 1010000, expensePaise: 205000, investmentPaise: 265000, surplusPaise: 540000, transactionCount: 8,
    })
  })

  it('uses INR rather than Amount or the duplicate Account column and sums decimals exactly', () => {
    const { summary } = importXls(workbookFile([
      transaction('Bank', 'Income', 0.1),
      transaction('Bank', 'Income', '0.20'),
      [],
      transaction('Bank', 'Income', '1,00,000.50'),
      transaction('Investments', 'Expense', '1,234.50'),
    ]), testAccounts)
    expect(summary).toEqual({
      incomePaise: 10000080, expensePaise: 123450, investmentPaise: -123450, surplusPaise: 10000080, transactionCount: 4,
    })
  })

  it('reports all unlisted source and destination accounts once', () => {
    try {
      importXls(workbookFile([
        transaction('Unknown Bank', 'Transfer-Out', 100, 'Unknown Investment'),
        transaction('Unknown Bank', 'Income', 10),
      ]), testAccounts)
      expect.fail('Expected an account validation error')
    } catch (error) {
      expect(error).toBeInstanceOf(ImportError)
      if (!(error instanceof ImportError)) throw error
      expect(error.issues).toEqual([
        'Unlisted account: "Unknown Bank". Add it to src/config/accounts.json and upload again.',
        'Unlisted account: "Unknown Investment". Add it to src/config/accounts.json and upload again.',
      ])
    }
  })

  it.each([null, '', 'garbage', -10, '1,2,3', 0.001, Number.MAX_SAFE_INTEGER])('rejects invalid INR value %s', (value) => {
    expect(() => importXls(workbookFile([transaction('Bank', 'Income', value)]), testAccounts))
      .toThrow(ImportError)
  })

  it('reports bad transaction types and missing transfer destinations with row numbers', () => {
    try {
      importXls(workbookFile([
        transaction('Bank', 'Transfer-In', 100),
        transaction('Bank', 'Transfer-Out', 100, ''),
      ]), testAccounts)
      expect.fail('Expected row errors')
    } catch (error) {
      if (!(error instanceof ImportError)) throw error
      expect(error.issues).toEqual([
        'Row 2: unsupported Income/Expense value "Transfer-In". Use Income, Expense, or Transfer-Out.',
        'Row 3: a Transfer-Out needs a destination account in Category.',
      ])
    }
  })

  it('rejects overlapping account classifications instead of guessing', () => {
    expect(() => importXls(workbookFile([transaction('Bank', 'Income', 1)]), {
      defaultAccounts: ['Bank'], investmentAccounts: ['Bank'],
    })).toThrow(ImportError)
  })

  it('rejects empty data, a mismatched schema, and unreadable input', () => {
    expect(() => importXls(workbookFile([]), testAccounts)).toThrow(ImportError)
    expect(() => importXls(workbookFile([transaction('Bank', 'Income', 1)], ['Wrong header']), testAccounts))
      .toThrow(ImportError)
    expect(() => importXls(new Uint8Array([1, 2, 3, 4]).buffer, testAccounts)).toThrow(ImportError)
  })

  it('rejects multiple populated sheets instead of silently losing transactions', () => {
    const workbook = utils.book_new()
    for (const name of ['One', 'Two']) {
      utils.book_append_sheet(workbook, utils.aoa_to_sheet([
        exportHeaders, transaction('Bank', 'Income', 1),
      ]), name)
    }
    const data: ArrayBuffer = write(workbook, { type: 'array', bookType: 'biff8' })
    expect(() => importXls(data, testAccounts)).toThrow(ImportError)
  })

  it('rejects overflowing totals even when each individual amount is supported', () => {
    const large = 50000000000000
    expect(() => importXls(workbookFile([
      transaction('Bank', 'Income', large), transaction('Bank', 'Income', large),
    ]), testAccounts)).toThrow(ImportError)
  })

  it('retains calendar dates and signed amounts for later period summaries', () => {
    const { transactions } = importXls(workbookFile([
      transaction('Bank', 'Income', 100, 'General', '31-12-2025 23:59:59'),
      transaction('Bank', 'Transfer-Out', 50, 'Investments', '01-01-2026 00:00:00'),
      transaction('Investments', 'Transfer-Out', 20, 'Bank', '31-01-2026 23:59:59'),
      transaction('Investments', 'Expense', 10, 'General', '01-02-2026'),
    ]), testAccounts)
    expect(transactions.map((row) => row.date)).toEqual(['2025-12-31', '2026-01-01', '2026-01-31', '2026-02-01'])
    expect(summarizeTransactions(transactions.filter((row) => row.date.startsWith('2026-01-')))).toEqual({
      incomePaise: 0, expensePaise: 0, investmentPaise: 3000, surplusPaise: -3000, transactionCount: 2,
    })
  })

  it.each([
    { date1904: false, serial: 45351.75, expected: '2024-02-29' },
    { date1904: true, serial: 0.75, expected: '1904-01-01' },
  ])('respects Excel date epochs ($date1904) without timezone shifts', ({ date1904, serial, expected }) => {
    const workbook = utils.book_new()
    workbook.Workbook = { WBProps: { date1904 } }
    const sheet = utils.aoa_to_sheet([exportHeaders, transaction('Bank', 'Income', 10, 'General', serial)])
    sheet.A2.z = 'dd-mm-yyyy hh:mm:ss'
    utils.book_append_sheet(workbook, sheet, 'Transactions')
    const data: ArrayBuffer = write(workbook, { type: 'array', bookType: 'xlsx' })
    expect(importXls(data, testAccounts).transactions[0]?.date).toBe(expected)
  })

  it.each([null, '31-04-2026', '29-02-2025', '21-13-2026', '21-11-2026 24:00:00', 'not a date', 60])(
    'rejects an invalid transaction date %s with a row-specific error', (date) => {
      try {
        importXls(workbookFile([transaction('Bank', 'Income', 1, 'General', date)]), testAccounts)
        expect.fail('Expected an invalid date error')
      } catch (error) {
        if (!(error instanceof ImportError)) throw error
        expect(error.issues).toEqual([
          'Row 2: Date must be a valid DD-MM-YYYY date, optionally with HH:mm:ss, or an Excel date cell.',
        ])
      }
    },
  )

  it('accepts leap-day text dates and rejects overflow confined to a filtered period', () => {
    const { transactions } = importXls(workbookFile([
      transaction('Bank', 'Transfer-Out', 50000000000000, 'Investments', '29-02-2024'),
      transaction('Bank', 'Transfer-Out', 50000000000000, 'Investments', '29-02-2024'),
      transaction('Investments', 'Transfer-Out', 50000000000000, 'Bank', '01-03-2024'),
      transaction('Investments', 'Transfer-Out', 50000000000000, 'Bank', '01-03-2024'),
    ]), testAccounts)
    expect(transactions[0]?.date).toBe('2024-02-29')
    expect(() => summarizeTransactions(transactions.filter((row) => row.date === '2024-02-29'))).toThrow(ImportError)
  })

  it.each([
    { expense: 60.10, deposit: 50.20, withdrawal: 0, expected: -1005 },
    { expense: 60.10, deposit: 0, withdrawal: 50.20, expected: 9035 },
    { expense: 50.05, deposit: 50.20, withdrawal: 0, expected: 0 },
  ])('calculates surplus of $expected paise with signed investment movement', ({ expense, deposit, withdrawal, expected }) => {
    const { summary } = importXls(workbookFile([
      transaction('Bank', 'Income', 100.25),
      transaction('Bank', 'Expense', expense),
      transaction('Bank', 'Transfer-Out', deposit, 'Investments'),
      transaction('Investments', 'Transfer-Out', withdrawal, 'Bank'),
    ]), testAccounts)
    expect(summary.surplusPaise).toBe(expected)
  })

  it('rejects surplus overflow even when the other totals are within range', () => {
    expect(() => importXls(workbookFile([
      transaction('Bank', 'Expense', 50000000000000),
      transaction('Bank', 'Transfer-Out', 50000000000000, 'Investments'),
    ]), testAccounts)).toThrow(ImportError)
  })
})
