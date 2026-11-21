import { useState, type ChangeEvent } from 'react'
import { ArrowDownLeft, ArrowUpRight, CircleAlert, FileSpreadsheet, Landmark, Wallet } from 'lucide-react'
import accounts from '@/config/accounts.json'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ImportError, importXls, type ImportSummary } from '@/lib/import-xls'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const rows = [
  { name: 'Income', key: 'incomePaise', icon: ArrowDownLeft, color: 'bg-emerald-50 text-emerald-700' },
  { name: 'Investment', key: 'investmentPaise', icon: Landmark, color: 'bg-indigo-50 text-indigo-700' },
  { name: 'Expense', key: 'expensePaise', icon: ArrowUpRight, color: 'bg-rose-50 text-rose-700' },
] as const

function App() {
  const [imported, setImported] = useState<{ summary: ImportSummary; filename: string } | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const [loading, setLoading] = useState(false)

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setIssues([])
    if (!/\.xlsx?$/i.test(file.name)) {
      setIssues(['Choose an Excel (.xlsx or .xls) export from your money manager.'])
      return
    }
    setLoading(true)
    try {
      const data = await file.arrayBuffer()
      const summary = importXls(data, accounts)
      setImported({ summary, filename: file.name })
    } catch (error) {
      setIssues(error instanceof ImportError ? error.issues : [
        `Unable to import the file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-20">
      <header className="mb-9 flex items-start gap-4">
        <div className="rounded-2xl bg-indigo-600 p-3 text-white shadow-sm">
          <Wallet className="size-6" aria-hidden="true" />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold tracking-widest text-indigo-700 uppercase">Money Manager</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your money, at a glance.</h1>
          <p className="mt-3 text-muted-foreground">One export. Three totals. A little more clarity.</p>
        </div>
      </header>

      <Card className="mb-6 shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileSpreadsheet className="size-5 text-indigo-600" aria-hidden="true" /> Import your transactions
          </CardTitle>
          <CardDescription>Your file is processed in this browser. Nothing is uploaded to a server.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-dashed bg-muted/40 p-5">
            <label htmlFor="xls-file" className="mb-3 block text-sm font-medium">Choose an Excel file</label>
            <Input id="xls-file" type="file" accept=".xlsx,.xls" disabled={loading} onChange={upload}
              aria-describedby="upload-help" className="h-auto min-h-11 bg-white file:mr-3 file:cursor-pointer" />
            <p id="upload-help" className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Each upload replaces the totals. All dates in the file are included. Refreshing clears the imported data.
            </p>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Before importing, add your account names to <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">src/config/accounts.json</code> under{' '}
            <code className="text-xs">investmentAccounts</code> or <code className="text-xs">defaultAccounts</code>.
            Include transfer destinations too. Save the config, then upload your Excel file.
          </p>
          <p role="status" className="break-words text-sm text-muted-foreground">
            {loading ? 'Reading your spreadsheet...' : imported
              ? `${imported.filename} - ${imported.summary.transactionCount} transactions imported.`
              : 'No file imported yet.'}
          </p>
        </CardContent>
      </Card>

      {issues.length > 0 && (
        <Alert variant="destructive" className="mb-6 border-red-200 bg-red-50">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Import failed</AlertTitle>
          <AlertDescription>
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-4 break-words">
              {issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}
            </ul>
            {imported && <p>The table still shows your previous successful upload.</p>}
          </AlertDescription>
        </Alert>
      )}

      <Card className="gap-0 overflow-hidden shadow-none" aria-busy={loading}>
        <CardHeader className="pb-5">
          <CardTitle className="text-lg">Summary</CardTitle>
          <CardDescription>Totals from your export, in Indian rupees.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Income, investment net movement, and expense totals in INR</TableCaption>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="px-6">Type</TableHead>
                <TableHead className="px-6 text-right">Total (INR)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ name, key, icon: Icon, color }) => (
                <TableRow key={key}>
                  <TableHead scope="row" className="h-auto px-6 py-5 font-medium text-foreground">
                    <span className="flex items-center gap-3">
                      <span className={`rounded-lg p-2 ${color}`}><Icon className="size-4" aria-hidden="true" /></span>
                      {name}
                    </span>
                  </TableHead>
                  <TableCell className="px-6 py-5 text-right text-lg font-semibold tabular-nums sm:text-xl">
                    {imported ? currency.format(imported.summary[key] / 100) : <span aria-label="Not imported">--</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="mt-5 px-1 text-xs leading-relaxed text-muted-foreground">
        Income and expenses include all accounts and exclude transfers. Investment is net movement in investment accounts,
        including transfers in and out, not a current balance or market value. These three rows should not be added together.
      </p>
    </main>
  )
}

export default App
