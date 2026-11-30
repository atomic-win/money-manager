import { useMemo } from 'react'
import { useDashboard } from '@/dashboard-context'
import { expenseTransactions, type ExpenseScope } from '@/lib/expense-groups'
import { filterDateWindow } from '@/lib/period-summary'
import { ImportError } from '@/lib/import-xls'
import { currency } from '@/lib/summary-display'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

function displayDateTime(value: string): string {
  return `${value.slice(8, 10)}-${value.slice(5, 7)}-${value.slice(0, 4)}${value.length > 10 ? ` ${value.slice(11)}` : ''}`
}

export function ExpenseTransactions({ categoryType, category, subcategory }: ExpenseScope) {
  const { transactions, options } = useDashboard()
  const result = useMemo(() => {
    try {
      const rows = transactions ? expenseTransactions(transactions, { categoryType, category, subcategory }) : []
      return { rows: filterDateWindow(rows, options.window), error: null }
    } catch (error) {
      if (!(error instanceof ImportError)) throw error
      return { rows: [], error: error.issues.join(' ') }
    }
  }, [transactions, options.window, categoryType, category, subcategory])
  return (
    <Card role="region" aria-labelledby="transactions-title" className="mt-6 min-w-0 shadow-none">
      <CardHeader>
        <CardTitle id="transactions-title" className="text-lg">Transactions</CardTitle>
        <CardDescription>Actual transactions in the selected date range, newest first. EMA does not change this list.</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 px-0">
        {result.error ? <p className="px-6 text-sm text-destructive">Transactions unavailable: {result.error}</p>
          : result.rows.length === 0 ? <p className="px-6 text-sm text-muted-foreground">No transactions for this subcategory in the selected date range.</p>
          : (
            <div className="max-h-[32rem] overflow-auto">
              <Table>
                <TableCaption className="sr-only">Subcategory transactions in the selected date range</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date and time</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Amount (INR)</TableHead>
                    <TableHead>Tag</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Original amount / currency</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.rows.map((row) => (
                    <TableRow key={row.rowNumber}>
                      <TableCell>{displayDateTime(row.dateTime)}</TableCell>
                      <TableCell>{row.account}</TableCell>
                      <TableCell className="max-w-64 whitespace-normal break-words">{row.note || '--'}</TableCell>
                      <TableCell className="text-right tabular-nums">{currency.format(row.amountPaise / 100)}</TableCell>
                      <TableCell>{row.tag || '--'}</TableCell>
                      <TableCell className="max-w-64 whitespace-normal break-words">{row.description || '--'}</TableCell>
                      <TableCell>{[row.originalAmount, row.currency].filter(Boolean).join(' ') || '--'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
      </CardContent>
    </Card>
  )
}
