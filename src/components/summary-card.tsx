import { Link } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { useDashboard } from '@/dashboard-context'
import { currency, percentage } from '@/lib/summary-display'
import { emaReferenceMonth } from '@/lib/period-summary'
import type { ExpenseLink } from '@/lib/expense-navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export interface SummaryEntry {
  id?: string
  name: string
  amountPaise: number | null
  icon: LucideIcon
  color: string
  stroke?: string
  link?: ExpenseLink
}

interface SummaryCardProps {
  title: string
  caption: string
  entries: SummaryEntry[]
  typeLabel?: string
}

export function SummaryCard({ title, caption, entries, typeLabel = 'Type' }: SummaryCardProps) {
  const { period, options, transactions, loading } = useDashboard()
  const { ema, window: { mode } } = options
  return (
    <Card className="gap-0 overflow-hidden shadow-none" aria-busy={loading}>
      <CardHeader className="pb-5">
        <CardTitle id="summary-title" className="text-lg">{title}</CardTitle>
        <CardDescription>{ema
          ? mode === 'year' ? 'Annualized EMA (12 x monthly EMA), in Indian rupees.' : 'Monthly EMA, in Indian rupees.'
          : 'Totals for the selected period, in Indian rupees.'}</CardDescription>
        {period.unavailable && <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">{period.unavailable}</p>}
        {period.summary && (
          <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">
            {ema ? `EMA through ${emaReferenceMonth(options)}, using ${period.summary.transactionCount} transactions from the imported history.`
              : period.summary.transactionCount === 0 ? 'No transactions in this period.'
              : `${period.summary.transactionCount} transactions in ${mode === 'all' ? 'all dates' : 'the selected period'}.`}
          </p>
        )}
      </CardHeader>
      <CardContent className="px-0">
        <Table className="text-xs sm:text-sm">
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="px-3 sm:px-6">{typeLabel}</TableHead>
              <TableHead className="px-3 text-right sm:px-6">{ema ? 'EMA (INR)' : 'Total (INR)'}</TableHead>
              <TableHead className="px-3 text-right sm:px-6">% of income</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map(({ id, name, amountPaise, icon: Icon, color, stroke, link }) => (
              <TableRow key={id ?? name}>
                <TableHead scope="row" className="h-auto px-3 py-5 font-medium text-foreground sm:px-6">
                  <span className="flex items-center gap-2 sm:gap-3">
                    <span className={`rounded-lg p-2 ${color}`} style={stroke ? { color: stroke } : undefined}>
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    {link ? <Link {...link} className="text-indigo-700 underline underline-offset-4 hover:text-indigo-900">{name}</Link> : name}
                  </span>
                </TableHead>
                <TableCell className="px-3 py-5 text-right text-base font-semibold tabular-nums sm:px-6 sm:text-xl">
                  {amountPaise !== null ? currency.format(amountPaise / 100)
                    : period.unavailable ? 'N/A'
                    : <span aria-label={transactions ? 'Select a valid date range' : 'Not imported'}>--</span>}
                </TableCell>
                <TableCell className="px-3 py-5 text-right tabular-nums sm:px-6">
                  {amountPaise === null || !period.summary ? period.unavailable ? 'N/A' : '--'
                    : period.summary.incomePaise === 0 ? 'N/A' : percentage.format(amountPaise / period.summary.incomePaise)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {entries.length === 0 && <p className="px-6 py-8 text-sm text-muted-foreground">No expense categories to display. Upload a workbook with configured expense categories.</p>}
      </CardContent>
    </Card>
  )
}
