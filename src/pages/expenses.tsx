import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { Tag } from 'lucide-react'
import { useDashboard } from '@/dashboard-context'
import { MonthlyHistoryChart, type HistorySeries } from '@/components/monthly-history-chart'
import { SummaryCard } from '@/components/summary-card'
import { expenseGroups } from '@/lib/expense-groups'
import { getPeriodSummary } from '@/lib/period-summary'

export function ExpensesPage() {
  const { transactions, options } = useDashboard()
  const series = useMemo<HistorySeries[]>(() => transactions ? expenseGroups(transactions).map((group, index) => ({
    ...group, key: 'expensePaise', stroke: `hsl(${index * 137.508 % 360} 65% 40%)`,
  })) : [], [transactions])
  const breakdown = useMemo(() => series.map((group) => ({
    ...group, period: getPeriodSummary(group.transactions, options),
  })), [series, options])
  return (
    <section aria-labelledby="summary-title" className="min-w-0 lg:col-start-1 lg:row-start-1">
      <Link to="/" className="mb-4 inline-block text-sm text-indigo-700 underline underline-offset-4">Back to overview</Link>
      <SummaryCard title="Expense breakdown" typeLabel="Category type"
        caption="Expense totals by category type in INR and as a percentage of total income"
        entries={breakdown.map((group) => ({
          name: group.name, amountPaise: group.period.summary?.expensePaise ?? null,
          icon: Tag, color: 'bg-muted', stroke: group.stroke,
        }))} />
      {breakdown.some((group) => group.period.error) && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {breakdown.filter((group) => group.period.error).map((group) => `${group.name}: ${group.period.error}`).join(' ')}
        </p>
      )}
      <MonthlyHistoryChart series={series} mode={options.window.mode} ema={options.ema}
        alpha={options.alpha} currentMonth={options.currentMonth}
        title="Expense category history" ariaLabel="Monthly expenses by category type"
        emptyMessage="No expense categories to chart. Upload a workbook with configured expense categories." />
      <p className="mt-5 px-1 text-xs leading-relaxed text-muted-foreground">
        Expense categories are grouped using src/config/expense-categories.json. Percentages use total income from all accounts,
        not total expenses. The chart covers the full workbook; Year mode uses trailing 12-month sums or annualized EMA.
      </p>
    </section>
  )
}
