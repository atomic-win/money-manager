import { describe, expect, it } from 'vitest'
import { summarizeEma } from './ema'
import { ImportError } from './import-xls'

const transactions = [
  { date: '2026-04-01', incomePaise: 50000, expensePaise: 10000, investmentPaise: 0 },
  { date: '2026-01-15', incomePaise: 6000, expensePaise: 2000, investmentPaise: 5000 },
  { date: '2026-01-01', incomePaise: 4000, expensePaise: 0, investmentPaise: 0 },
  { date: '2026-02-01', incomePaise: 30000, expensePaise: 6000, investmentPaise: -1000 },
]

describe('monthly EMA', () => {
  it('groups calendar months, seeds with the first total, inserts zeros, and ignores later transactions', () => {
    expect(summarizeEma(transactions, '2026-01', 0.2, false)).toEqual({
      incomePaise: 10000, expensePaise: 2000, investmentPaise: 5000, surplusPaise: 3000, transactionCount: 2,
    })
    expect(summarizeEma(transactions, '2026-02', 0.2, false)?.incomePaise).toBeCloseTo(14000)
    expect(summarizeEma(transactions, '2026-03', 0.2, false)?.incomePaise).toBeCloseTo(11200)
    const april = summarizeEma(transactions, '2026-04', 0.2, false)
    expect(april?.incomePaise).toBeCloseTo(18960)
    expect(april?.expensePaise).toBeCloseTo(3792)
    expect(april?.investmentPaise).toBeCloseTo(2432)
    expect(april?.surplusPaise).toBeCloseTo(12736)
    expect(april?.transactionCount).toBe(4)
  })

  it('annualizes the unrounded monthly EMA by exactly twelve', () => {
    const monthly = summarizeEma(transactions, '2026-05', 0.17, false)
    const annual = summarizeEma(transactions, '2026-05', 0.17, true)
    if (!monthly || !annual) throw new Error('Expected EMA summaries')
    for (const key of ['incomePaise', 'expensePaise', 'investmentPaise', 'surplusPaise'] as const) {
      expect(annual[key]).toBeCloseTo(monthly[key] * 12, 6)
    }
  })

  it('carries history across years and supports a rate of one', () => {
    expect(summarizeEma([
      { date: '2025-12-31', incomePaise: 10000, expensePaise: 0, investmentPaise: 0 },
      { date: '2026-01-01', incomePaise: 30000, expensePaise: 0, investmentPaise: 0 },
    ], '2026-01', 0.2, false)?.incomePaise).toBeCloseTo(14000)
    expect(summarizeEma(transactions, '2026-03', 1, false)).toEqual({
      incomePaise: 0, expensePaise: 0, investmentPaise: 0, surplusPaise: 0, transactionCount: 3,
    })
  })

  it('has no EMA before the first imported month', () => {
    expect(summarizeEma(transactions, '2025-12', 0.2, false)).toBeNull()
    expect(summarizeEma([], '2026-01', 0.2, false)).toBeNull()
  })

  it.each([0, -0.1, 1.1, NaN, Infinity])('rejects invalid decay rate %s', (alpha) => {
    expect(() => summarizeEma(transactions, '2026-01', alpha, false)).toThrow(ImportError)
  })

  it('reports invalid reference months and annualization overflow', () => {
    expect(() => summarizeEma(transactions, '2026-13', 0.2, false)).toThrow(ImportError)
    expect(() => summarizeEma([
      { date: '2026-01-01', incomePaise: 1000000000000000, expensePaise: 0, investmentPaise: 0 },
    ], '2026-01', 0.2, true)).toThrow(ImportError)
  })

  it('validates only the requested summary even when an earlier annualized EMA was outside range', () => {
    const summary = summarizeEma([
      { date: '2026-01-01', incomePaise: 1000000000000000, expensePaise: 0, investmentPaise: 0 },
    ], '2026-12', 0.2, true)
    expect(summary?.incomePaise).toBeGreaterThan(0)
    expect(summary?.incomePaise).toBeLessThan(Number.MAX_SAFE_INTEGER)
  })
})
