import { assertEmaRange, monthlyEmaSeries } from './ema'
import { summarizeMonths } from './monthly-series'
import { summarizeTransactions, type DatedAmounts, type ImportSummary } from './import-xls'

export interface HistoryPoint {
  month: string
  summary: ImportSummary | null
}

export function buildHistorySeries(
  transactions: DatedAmounts[], mode: string, ema: boolean, alpha: number, currentMonth: string,
): HistoryPoint[] {
  const monthly = summarizeMonths(transactions)
  const last = monthly.at(-1)
  if (!last) return []
  if (ema && (mode === 'month' || mode === 'year')) {
    const through = last.month < currentMonth ? last.month : currentMonth
    const series = monthlyEmaSeries(transactions, through, alpha, mode === 'year')
    for (const point of series) assertEmaRange(point.summary)
    const values = new Map(series.map((point) => [point.month, point.summary]))
    return monthly.map(({ month }) => ({ month, summary: values.get(month) ?? null }))
  }
  if (mode !== 'year') return monthly

  return monthly.map(({ month }, index) => {
    const window = monthly.slice(Math.max(0, index - 11), index + 1)
    const summary = summarizeTransactions(window.map((point) => ({
      date: `${point.month}-01`, ...point.summary,
    })))
    summary.transactionCount = window.reduce((count, point) => count + point.summary.transactionCount, 0)
    return { month, summary }
  })
}
