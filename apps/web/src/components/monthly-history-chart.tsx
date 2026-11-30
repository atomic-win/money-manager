import { useMemo } from 'react'
import { defineChart, lineY } from '@tanstack/charts'
import { Chart } from '@tanstack/charts/react/tooltip'
import { scaleLinear } from '@tanstack/charts/scales/linear'
import { scalePoint } from '@tanstack/charts/scales/point'
import { tooltip } from '@tanstack/charts/tooltip'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { buildHistorySeries, type HistoryPoint } from '@/lib/chart-series'
import { ImportError, type DatedAmounts } from '@/lib/import-xls'
import { currency, percentage, type SummaryValueKey } from '@/lib/summary-display'

const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const axisCurrency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const formatMonth = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`))

function formatChartValue({ value, income }: { value: number | null; income: number | null }): string {
  return value === null ? 'N/A' : `${currency.format(value)} (${income === null || income === 0 ? 'N/A' : percentage.format(value / income)})`
}

export interface HistorySeries {
  id?: string
  name: string
  key: SummaryValueKey
  stroke: string
  transactions: DatedAmounts[] | undefined
}

interface MonthlyHistoryChartProps {
  series: HistorySeries[]
  mode: string
  ema: boolean
  alpha: number
  currentMonth: string
  dataStartDate?: string
  title?: string
  ariaLabel?: string
  emptyMessage?: string
}

export function MonthlyHistoryChart({ series, mode, ema, alpha, currentMonth, dataStartDate = '',
  title = 'Monthly history', ariaLabel = 'Monthly income, investment, expense, and surplus',
  emptyMessage = 'Upload an Excel file to see monthly history.',
}: MonthlyHistoryChartProps) {
  const result = useMemo(() => {
    try {
      const cache = new Map<DatedAmounts[], HistoryPoint[]>()
      const data = series.flatMap(({ id, name, key, stroke, transactions }) => {
        if (!transactions) return []
        let points = cache.get(transactions)
        if (!points) {
          points = buildHistorySeries(transactions, mode, ema, alpha, currentMonth)
          cache.set(transactions, points)
        }
        return points.map(({ month, summary }) => ({
          month, series: id ?? name, label: name, stroke,
          value: summary ? summary[key] / 100 : null,
          income: summary ? summary.incomePaise / 100 : null,
        }))
      })
      return { data, error: null }
    } catch (error) {
      if (!(error instanceof ImportError)) throw error
      return { data: [], error: error.issues.join(' ') }
    }
  }, [series, mode, ema, alpha, currentMonth])

  const definition = useMemo(() => {
    const data = result.data
    return defineChart({
      marks: [lineY(data, { x: 'month', y: 'value', z: 'series', stroke: (row) => row.stroke, points: true })],
      scales: {
        x: {
          scale: scalePoint<string>().domain([...new Set(data.map((point) => point.month))].sort()).padding(0.25),
          axis: { ticks: { format: formatMonth }, tickLabels: { fontSize: 11 } },
        },
        y: {
          scale: scaleLinear, nice: true, grid: true,
          axis: { label: 'INR', ticks: { format: (value) => axisCurrency.format(value) } },
        },
      },
      focus: 'group-x',
      tooltip: {
        use: tooltip,
        content: (points) => ({
          title: points[0] ? formatMonth(points[0].datum.month) : '',
          rows: points.map(({ datum }) => ({ label: datum.label, value: formatChartValue(datum), color: datum.stroke })),
        }),
      },
    })
  }, [result.data])

  const calculation = ema ? (mode === 'year' ? 'Annualized EMA (12 x monthly EMA)' : 'Monthly EMA')
    : mode === 'year' ? 'Trailing 12-month rolling totals' : 'Monthly totals'
  const historyDescription = dataStartDate ? `Workbook history from ${dataStartDate} (inclusive)` : 'Full workbook history'

  return (
    <Card role="region" aria-labelledby="history-title" className="mt-6 min-w-0 shadow-none">
      <CardHeader>
        <CardTitle id="history-title" className="text-lg">{title}</CardTitle>
        <CardDescription>{calculation}. {historyDescription}, independent of the selected date window.</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4 px-3 sm:px-6">
        <ul aria-label="Chart series" className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
          {series.map(({ id, name, stroke }) => (
            <li key={id ?? name} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-0.5 w-5" style={{ backgroundColor: stroke }} />{name}
            </li>
          ))}
        </ul>
        {result.error ? <p aria-live="polite" className="text-sm text-destructive">Chart unavailable: {result.error}</p>
          : result.data.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{emptyMessage}</p>
          : !result.data.some((point) => point.value !== null) ? <p className="py-10 text-center text-sm text-muted-foreground">EMA is unavailable for the future months in this workbook.</p>
          : (
            <Chart definition={definition} height={340} initialWidth={640}
              ariaLabel={ariaLabel}
              ariaDescription={`${calculation}. ${historyDescription}. Use arrow keys to explore monthly values and percentages of income.`}
              renderTooltipBody={({ points }) => (
                <div className="max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border bg-card p-3 text-xs text-foreground shadow-lg">
                  {points[0] && <p className="font-semibold">{formatMonth(points[0].datum.month)}</p>}
                  {series.flatMap((row) => points.filter(({ datum }) => datum.series === (row.id ?? row.name))).map(({ datum }) => (
                    <div key={`${datum.series}-${datum.month}`} className="flex items-center justify-between gap-5">
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: datum.stroke }} />
                        {datum.label}
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatChartValue(datum)}
                      </span>
                    </div>
                  ))}
                </div>
              )} />
          )}
        <p className="text-xs text-muted-foreground">
          Hover, tap, or use arrow keys for value (% of income).
          {ema ? ' Future EMA months are unavailable.' : mode === 'year' ? ' Early rolling windows use the available imported months.' : ''}
        </p>
      </CardContent>
    </Card>
  )
}
