import { useMemo } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { ChevronRight, Tag } from 'lucide-react'
import { useDashboard } from '@/dashboard-context'
import { MonthlyHistoryChart } from '@/components/monthly-history-chart'
import { SummaryCard } from '@/components/summary-card'
import { ExpenseTransactions } from '@/components/expense-transactions'
import { expenseGroups, matchesExpenseScope, type ExpenseScope } from '@/lib/expense-groups'
import { decodeSubcategory, expenseLink } from '@/lib/expense-navigation'
import { getPeriodSummary } from '@/lib/period-summary'

function ExpenseBreakdown({ categoryType, category, subcategory }: ExpenseScope) {
  const { transactions, options, dataStartDate } = useDashboard()
  const groups = useMemo(() => transactions ? expenseGroups(transactions, { categoryType, category, subcategory }) : [],
    [transactions, categoryType, category, subcategory])
  const series = useMemo(() => groups.map((group, index) => ({
    ...group, key: 'expensePaise' as const, stroke: `hsl(${index * 137.508 % 360} 65% 40%)`,
  })), [groups])
  const breakdown = useMemo(() => {
    const rows = series.map((group) => ({ ...group, period: getPeriodSummary(group.transactions, options) }))
    rows.sort((a, b) => {
      const left = a.period.summary?.expensePaise
      const right = b.period.summary?.expensePaise
      if (left === undefined) return right === undefined ? a.name.localeCompare(b.name) : 1
      if (right === undefined) return -1
      return right - left || a.name.localeCompare(b.name)
    })
    return rows
  }, [series, options])
  const isLeaf = subcategory !== undefined
  const label = subcategory || 'Unspecified'
  const typeLabel = category !== undefined ? 'Subcategory' : categoryType !== undefined ? 'Category' : 'Category type'
  const title = isLeaf ? `Subcategory: ${label}` : category !== undefined ? `Subcategories in ${category}`
    : categoryType !== undefined ? `Categories in ${categoryType}` : 'Expense breakdown'
  const chartTitle = category !== undefined ? 'Subcategory history' : categoryType !== undefined ? 'Category history' : 'Expense category history'
  const exists = !transactions || categoryType === undefined || transactions.some((row) => matchesExpenseScope(row, { categoryType, category, subcategory }))
  const breadcrumbs = [
    { label: 'Overview', link: { to: '/' as const } },
    { label: 'Expenses', link: expenseLink({}) },
    ...(categoryType !== undefined ? [{ label: categoryType, link: expenseLink({ categoryType }) }] : []),
    ...(category !== undefined ? [{ label: category, link: expenseLink({ categoryType, category }) }] : []),
    ...(subcategory !== undefined ? [{ label, link: expenseLink({ categoryType, category, subcategory }) }] : []),
  ]

  return (
    <section aria-labelledby="summary-title" className="min-w-0 lg:col-start-1 lg:row-start-1">
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-y-2 text-sm">
          {breadcrumbs.map((crumb, index) => (
            <li key={index} className="flex min-w-0 max-w-full items-center">
              {index > 0 && <ChevronRight aria-hidden="true" className="mx-2 size-4 shrink-0 text-muted-foreground" />}
              {index === breadcrumbs.length - 1
                ? <span aria-current="page" className="min-w-0 break-words font-medium text-foreground">{crumb.label}</span>
                : <Link {...crumb.link} activeOptions={{ exact: true }} className="min-w-0 break-words text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{crumb.label}</Link>}
            </li>
          ))}
        </ol>
      </nav>
      {!exists ? (
        <div className="rounded-xl border bg-card p-6">
          <h2 id="summary-title" className="text-lg font-semibold">Expense breakdown not found</h2>
          <p role="alert" className="mt-2 text-sm text-muted-foreground">{dataStartDate
            ? 'The selected breakdown has no expenses on or after the data start date.'
            : 'The selected category type, category, or subcategory is not present in the imported workbook.'}</p>
        </div>
      ) : (
        <>
          <SummaryCard title={title} typeLabel={typeLabel}
            caption={`Expense totals by ${typeLabel.toLowerCase()} in INR and as a percentage of total income`}
            entries={breakdown.map((group) => ({
              id: group.id, name: group.name, amountPaise: group.period.summary?.expensePaise ?? null,
              icon: Tag, color: 'bg-muted', stroke: group.stroke,
              ...(!isLeaf ? { link: expenseLink(group.scope) } : {}),
            }))} />
          {breakdown.some((group) => group.period.error) && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {breakdown.filter((group) => group.period.error).map((group) => `${group.name}: ${group.period.error}`).join(' ')}
            </p>
          )}
          <MonthlyHistoryChart series={series} mode={options.window.mode} ema={options.ema}
            alpha={options.alpha} currentMonth={options.currentMonth} dataStartDate={dataStartDate}
            title={chartTitle} ariaLabel={`Monthly expenses by ${typeLabel.toLowerCase()}`}
            emptyMessage={transactions && dataStartDate ? 'No expenses match the data start date and selected breakdown.'
              : 'No expenses to chart. Upload a workbook with configured expense categories.'} />
          {isLeaf && <ExpenseTransactions categoryType={categoryType} category={category} subcategory={subcategory} />}
          <p className="mt-5 px-1 text-xs leading-relaxed text-muted-foreground">
            Expense categories are grouped using apps/web/src/config/expense-categories.json. Percentages use total income from all accounts,
            not total expenses. The chart covers workbook history on or after the optional data start date; Year mode uses trailing 12-month sums or annualized EMA.
          </p>
        </>
      )}
    </section>
  )
}

export function ExpensesPage() {
  return <ExpenseBreakdown />
}

export function ExpenseTypePage() {
  const { categoryType } = useParams({ from: '/expenses/$categoryType' })
  return <ExpenseBreakdown categoryType={categoryType} />
}

export function ExpenseCategoryPage() {
  const { categoryType, category } = useParams({ from: '/expenses/$categoryType/$category' })
  return <ExpenseBreakdown categoryType={categoryType} category={category} />
}

export function ExpenseSubcategoryPage() {
  const { categoryType, category, subcategory: key } = useParams({ from: '/expenses/$categoryType/$category/$subcategory' })
  const subcategory = decodeSubcategory(key)
  if (subcategory === undefined) return (
    <section className="min-w-0 p-6 lg:col-start-1 lg:row-start-1">
      <p role="alert">Invalid subcategory link.</p>
      <Link to="/expenses" className="text-indigo-700 underline">Back to expense types</Link>
    </section>
  )
  return <ExpenseBreakdown categoryType={categoryType} category={category} subcategory={subcategory} />
}
