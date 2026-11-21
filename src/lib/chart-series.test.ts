import { describe, expect, it } from 'vitest'
import { buildHistorySeries } from './chart-series'
import { ImportError, type DatedAmounts } from './import-xls'

const transactions: DatedAmounts[] = [
  { date: '2026-01-15', incomePaise: 20000, expensePaise: 5000, investmentPaise: -2000 },
  { date: '2025-11-01', incomePaise: 10000, expensePaise: 2000, investmentPaise: 3000 },
  { date: '2026-01-01', incomePaise: 10000, expensePaise: 0, investmentPaise: 0 },
]

describe('full-workbook chart history', () => {
  it.each(['month', 'custom', 'all'])('uses full calendar-month totals for %s mode and fills missing months', (mode) => {
    const points = buildHistorySeries(transactions, mode, false, 0.2, '2026-11')
    expect(points.map((point) => point.month)).toEqual(['2025-11', '2025-12', '2026-01'])
    expect(points.map((point) => point.summary?.incomePaise)).toEqual([10000, 0, 30000])
    expect(points[2]?.summary).toEqual({
      incomePaise: 30000, expensePaise: 5000, investmentPaise: -2000, surplusPaise: 27000, transactionCount: 2,
    })
  })

  it('uses exactly twelve trailing months, including months before the selected calendar year', () => {
    const rows = Array.from({ length: 13 }, (_, index) => ({
      date: new Date(Date.UTC(2025, index, 1)).toISOString().slice(0, 10),
      incomePaise: (index + 1) * 10000, expensePaise: 100, investmentPaise: 200,
    }))
    const points = buildHistorySeries(rows, 'year', false, 0.2, '2026-11')
    expect(points[0]?.summary?.incomePaise).toBe(10000)
    expect(points[11]?.summary?.incomePaise).toBe(780000)
    expect(points[12]).toEqual({
      month: '2026-01',
      summary: { incomePaise: 900000, expensePaise: 1200, investmentPaise: 2400, surplusPaise: 896400, transactionCount: 12 },
    })
  })

  it('expires old contributions after twelve calendar months even across empty months', () => {
    const rows = [transactions[1], { date: '2026-11-01', incomePaise: 50000, expensePaise: 0, investmentPaise: 0 }]
      .filter((row): row is DatedAmounts => row !== undefined)
    const points = buildHistorySeries(rows, 'year', false, 0.2, '2026-11')
    expect(points).toHaveLength(13)
    expect(points.at(-1)?.summary?.incomePaise).toBe(50000)
  })

  it('plots monthly EMA and twelve-times EMA while keeping future months as unavailable points', () => {
    const rows = [
      { date: '2025-12-01', incomePaise: 10000, expensePaise: 0, investmentPaise: 0 },
      { date: '2026-01-01', incomePaise: 30000, expensePaise: 0, investmentPaise: 0 },
      { date: '2026-12-01', incomePaise: 99999, expensePaise: 0, investmentPaise: 0 },
    ]
    const monthly = buildHistorySeries(rows, 'month', true, 0.2, '2026-11')
    const annual = buildHistorySeries(rows, 'year', true, 0.2, '2026-11')
    expect(monthly).toHaveLength(13)
    expect(monthly[1]?.summary?.incomePaise).toBeCloseTo(14000)
    expect(monthly[2]?.summary?.incomePaise).toBeCloseTo(11200)
    expect(annual[1]?.summary?.incomePaise).toBeCloseTo(168000)
    expect(monthly.at(-1)).toEqual({ month: '2026-12', summary: null })
    expect(annual.at(-1)).toEqual({ month: '2026-12', summary: null })
  })

  it('reports invalid EMA settings and returns an empty history when there are no imports', () => {
    expect(() => buildHistorySeries(transactions, 'month', true, 0, '2026-11')).toThrow(ImportError)
    expect(buildHistorySeries([], 'year', false, 0.2, '2026-11')).toEqual([])
  })
})
