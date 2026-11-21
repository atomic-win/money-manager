import { useMemo } from 'react'
import { useDashboard } from '@/dashboard-context'
import { MonthlyHistoryChart } from '@/components/monthly-history-chart'
import { SummaryCard, type SummaryEntry } from '@/components/summary-card'
import { summaryRows } from '@/lib/summary-display'

export function OverviewPage() {
  const { transactions, options, period, dataStartDate } = useDashboard()
  const series = useMemo(() => summaryRows.map((row) => ({ ...row, transactions })), [transactions])
  const entries: SummaryEntry[] = summaryRows.map((row) => ({
    ...row, amountPaise: period.summary?.[row.key] ?? null,
    ...(row.key === 'expensePaise' ? { link: { to: '/expenses' as const } } : {}),
  }))
  return (
    <section aria-labelledby="summary-title" className="min-w-0 lg:col-start-1 lg:row-start-1">
      <SummaryCard title="Summary" entries={entries}
        caption="Income, investment net movement, expense, and surplus totals in INR and as a percentage of income" />
      <MonthlyHistoryChart series={series} mode={options.window.mode} ema={options.ema}
        alpha={options.alpha} currentMonth={options.currentMonth} dataStartDate={dataStartDate}
        emptyMessage={transactions ? 'No transactions on or after the data start date.' : undefined} />
      <p className="mt-5 px-1 text-xs leading-relaxed text-muted-foreground">
        Income and expenses include all accounts and exclude transfers. Investment is net movement in investment accounts,
        including transfers in and out, not a current balance or market value. Surplus is income minus expenses minus investment.
        {' '}{options.ema
          ? 'EMA starts with the first included month and counts missing months as zero. Percentages use EMA income. N/A means EMA is unavailable or EMA income is zero.'
          : 'Percentages use income for the selected period; N/A means that income is zero.'}
      </p>
    </section>
  )
}
