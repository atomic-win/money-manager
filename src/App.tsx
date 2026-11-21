import { useMemo, useState, type ChangeEvent } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, FileSpreadsheet, Landmark, Wallet } from 'lucide-react'
import accounts from '@/config/accounts.json'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ImportError, importXls, summarizeTransactions, type ImportSummary } from '@/lib/import-xls'
import { summarizeEma } from '@/lib/ema'
import { adjacentDateWindow, isCalendarDate, type DateWindow } from '@/lib/dates'
import { clearWorkbook, loadWorkbook, saveWorkbook } from '@/lib/workbook-storage'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const percentage = new Intl.NumberFormat('en-IN', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rows = [
  { name: 'Income', key: 'incomePaise', icon: ArrowDownLeft, color: 'bg-emerald-50 text-emerald-700' },
  { name: 'Investment', key: 'investmentPaise', icon: Landmark, color: 'bg-indigo-50 text-indigo-700' },
  { name: 'Expense', key: 'expensePaise', icon: ArrowUpRight, color: 'bg-rose-50 text-rose-700' },
  { name: 'Surplus', key: 'surplusPaise', icon: Wallet, color: 'bg-amber-50 text-amber-700' },
] as const

function prepareImport(content: ArrayBuffer, filename: string) {
  const data = importXls(content, accounts)
  const firstDate = data.transactions.reduce((first, row) => row.date < first.date ? row : first).date
  const lastDate = data.transactions.reduce((last, row) => row.date > last.date ? row : last).date
  return { data, filename, firstDate, lastDate }
}

interface ImportState {
  imported: ReturnType<typeof prepareImport> | null
  storageError: string | null
}

interface PeriodResult {
  summary: ImportSummary | null
  error: string | null
  unavailable?: string
}

function errorMessage(error: unknown): string {
  return error instanceof Error || error instanceof DOMException ? error.message : 'Unknown error'
}

function currentCalendarMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function restoreImport(): ImportState {
  try {
    const saved = loadWorkbook()
    return { imported: saved ? prepareImport(saved.content, saved.filename) : null, storageError: null }
  } catch (error) {
    const detail = error instanceof ImportError ? error.issues.join(' ') : errorMessage(error)
    return {
      imported: null,
      storageError: `Could not restore saved data: ${detail} Check your account config and browser storage permissions, or upload your file again.`,
    }
  }
}

function App() {
  const [currentMonth, setCurrentMonth] = useState(currentCalendarMonth)
  const currentYear = currentMonth.slice(0, 4)
  const [{ imported, storageError }, setImportState] = useState(restoreImport)
  const [issues, setIssues] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState('year')
  const [month, setMonth] = useState(imported?.lastDate.slice(0, 7) ?? '')
  const [year, setYear] = useState(currentYear)
  const [start, setStart] = useState(imported?.firstDate ?? '')
  const [end, setEnd] = useState(imported?.lastDate ?? '')
  const [emaEnabled, setEmaEnabled] = useState(false)
  const [decayRate, setDecayRate] = useState('0.2')
  const emaSupported = mode === 'month' || mode === 'year'
  const emaActive = emaEnabled && emaSupported
  const emaMonth = mode === 'year' ? (year === currentYear ? currentMonth : `${year}-12`) : month

  const years = useMemo(() => [...new Set([
    currentYear, year, ...(imported?.data.transactions.map((row) => row.date.slice(0, 4)) ?? []),
  ])].sort().reverse(), [imported, currentYear, year])
  const previousWindow = adjacentDateWindow({ mode, month, year, start, end }, -1)
  const nextWindow = adjacentDateWindow({ mode, month, year, start, end }, 1)

  function selectWindow(window: DateWindow) {
    setMonth(window.month)
    setYear(window.year)
    setStart(window.start)
    setEnd(window.end)
  }

  const period = useMemo<PeriodResult>(() => {
    if (!imported) return { summary: null, error: null }
    let transactions = imported.data.transactions
    if (mode === 'all') return { summary: imported.data.summary, error: null }
    if (mode === 'month') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !isCalendarDate(`${month}-01`)) {
        return { summary: null, error: 'Choose a valid month.' }
      }
      transactions = transactions.filter((row) => row.date.startsWith(`${month}-`))
    } else if (mode === 'year') {
      transactions = transactions.filter((row) => row.date.startsWith(`${year}-`))
    } else if (mode === 'custom') {
      if (!isCalendarDate(start) || !isCalendarDate(end)) {
        return { summary: null, error: 'Choose both a valid start date and end date.' }
      }
      if (start > end) return { summary: null, error: 'Start date must be on or before end date.' }
      transactions = transactions.filter((row) => row.date >= start && row.date <= end)
    }
    try {
      if (emaActive) {
        if (emaMonth > currentMonth) {
          return { summary: null, error: null, unavailable: 'EMA is unavailable for future periods.' }
        }
        const summary = summarizeEma(imported.data.transactions, emaMonth, Number(decayRate), mode === 'year')
        return summary ? { summary, error: null }
          : { summary: null, error: null, unavailable: 'EMA is unavailable before the first imported month.' }
      }
      return { summary: summarizeTransactions(transactions), error: null }
    } catch (error) {
      if (!(error instanceof ImportError)) throw error
      return { summary: null, error: error.issues.join(' ') }
    }
  }, [imported, mode, month, year, start, end, emaActive, emaMonth, currentMonth, decayRate])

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
      const result = prepareImport(data, file.name)
      saveWorkbook({ filename: file.name, content: data })
      const defaultMonth = currentCalendarMonth()
      setCurrentMonth(defaultMonth)
      setImportState({ imported: result, storageError: null })
      setMode('year')
      setMonth(result.lastDate.slice(0, 7))
      setYear(defaultMonth.slice(0, 4))
      setStart(result.firstDate)
      setEnd(result.lastDate)
      setEmaEnabled(false)
      setDecayRate('0.2')
    } catch (error) {
      setIssues(error instanceof ImportError ? error.issues : [
        `Unable to import the file: ${errorMessage(error)}`,
      ])
    } finally {
      setLoading(false)
    }
  }

  function clearSavedData() {
    try {
      clearWorkbook()
      const defaultMonth = currentCalendarMonth()
      setCurrentMonth(defaultMonth)
      setImportState({ imported: null, storageError: null })
      setIssues([])
      setMode('year')
      setMonth('')
      setYear(defaultMonth.slice(0, 4))
      setStart('')
      setEnd('')
      setEmaEnabled(false)
      setDecayRate('0.2')
    } catch (error) {
      setImportState((current) => ({
        ...current,
        storageError: `Could not clear saved data: ${errorMessage(error)}. Check your browser storage permissions and try again.`,
      }))
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8 sm:py-20">
      <header className="mb-9 flex items-start gap-4">
        <div className="rounded-2xl bg-indigo-600 p-3 text-white shadow-sm">
          <Wallet className="size-6" aria-hidden="true" />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold tracking-widest text-indigo-700 uppercase">Money Manager</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your money, at a glance.</h1>
          <p className="mt-3 text-muted-foreground">One export. Four totals. A little more clarity.</p>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <aside aria-label="Filters and file upload" className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1">
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="text-lg">Filters</CardTitle>
              <CardDescription>Choose the period and how values are calculated.</CardDescription>
            </CardHeader>
            <CardContent>
              <fieldset disabled={!imported || loading} className="grid min-w-0 gap-4">
                <legend className="sr-only">Summary filters</legend>
                <div className="min-w-0 space-y-2">
                  <label htmlFor="date-range" className="text-sm font-medium">Date range</label>
                  <select id="date-range" value={mode} onChange={(event) => {
                    const value = event.currentTarget.value
                    setMode(value)
                    if (value !== 'month' && value !== 'year') setEmaEnabled(false)
                  }}
                    className="h-10 w-full rounded-md border bg-card px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                    <option value="all">All dates</option>
                    <option value="month">Month</option>
                    <option value="year">Year</option>
                    <option value="custom">Custom range</option>
                  </select>
                </div>
                {mode === 'month' && (
                  <div className="min-w-0 space-y-2">
                    <label htmlFor="month" className="text-sm font-medium">Month</label>
                    <Input id="month" type="month" min="0001-01" max="9999-12" value={month}
                      onChange={(event) => setMonth(event.currentTarget.value)}
                      aria-invalid={Boolean(period.error)} aria-describedby={period.error ? 'period-error' : undefined} />
                  </div>
                )}
                {mode === 'year' && (
                  <div className="min-w-0 space-y-2">
                    <label htmlFor="year" className="text-sm font-medium">Year (January-December)</label>
                    <select id="year" value={year} onChange={(event) => setYear(event.currentTarget.value)}
                      className="h-10 w-full rounded-md border bg-card px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                      {years.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </div>
                )}
                {mode === 'custom' && (
                  <div className="grid min-w-0 gap-4">
                    <div className="min-w-0 space-y-2">
                      <label htmlFor="start-date" className="text-sm font-medium">Start date</label>
                      <Input id="start-date" type="date" min="0001-01-01" max="9999-12-31" value={start}
                        onChange={(event) => setStart(event.currentTarget.value)}
                        aria-invalid={Boolean(period.error)} aria-describedby={period.error ? 'period-error' : undefined} />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <label htmlFor="end-date" className="text-sm font-medium">End date (inclusive)</label>
                      <Input id="end-date" type="date" min="0001-01-01" max="9999-12-31" value={end}
                        onChange={(event) => setEnd(event.currentTarget.value)}
                        aria-invalid={Boolean(period.error)} aria-describedby={period.error ? 'period-error' : undefined} />
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <button type="button" aria-label="Previous date window" disabled={!previousWindow}
                    onClick={() => previousWindow && selectWindow(previousWindow)}
                    className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                    <ChevronLeft className="size-4" aria-hidden="true" /> Prev
                  </button>
                  <button type="button" aria-label="Next date window" disabled={!nextWindow}
                    onClick={() => nextWindow && selectWindow(nextWindow)}
                    className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                    Next <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="space-y-3 border-t pt-4">
                  <label htmlFor="ema" className="flex items-center gap-3 text-sm font-medium">
                    <input id="ema" type="checkbox" role="switch" checked={emaActive} disabled={!emaSupported}
                      onChange={(event) => setEmaEnabled(event.currentTarget.checked)}
                      aria-describedby="ema-help" className="size-4 accent-indigo-600 disabled:opacity-50" />
                    Exponential moving average (EMA)
                  </label>
                  <p id="ema-help" className="text-xs text-muted-foreground">Available for Month and Year. Annual EMA is 12 x monthly EMA.</p>
                  {emaActive && (
                    <div className="space-y-2">
                      <label htmlFor="decay-rate" className="text-sm font-medium">Decay rate</label>
                      <Input id="decay-rate" type="number" min="0" max="1" step="any" value={decayRate}
                        onChange={(event) => setDecayRate(event.currentTarget.value)}
                        aria-invalid={Boolean(period.error)} aria-describedby="decay-help" />
                      <p id="decay-help" className="text-xs text-muted-foreground">
                        Greater than 0 and at most 1. A rate of 0.2 gives this month 20% weight and the previous EMA 80%.
                      </p>
                    </div>
                  )}
                </div>
              </fieldset>
              {period.error && <p id="period-error" role="alert" className="mt-3 text-sm text-destructive">{period.error}</p>}
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileSpreadsheet className="size-5 shrink-0 text-indigo-600" aria-hidden="true" /> Import your transactions
              </CardTitle>
              <CardDescription>Your file is processed in this browser. Nothing is uploaded to a server.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-dashed bg-muted/40 p-5">
                <label htmlFor="xls-file" className="mb-3 block text-sm font-medium">Choose an Excel file</label>
                <Input id="xls-file" type="file" accept=".xlsx,.xls" disabled={loading} onChange={upload}
                  aria-describedby="upload-help" className="h-auto min-h-11 bg-white file:mr-3 file:cursor-pointer" />
                <p id="upload-help" className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Each successful upload replaces the saved data. Your file stays in this browser and is restored after refresh.
                  The date range starts at the current calendar year on upload or reload.
                </p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Before importing, add your account names to <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">src/config/accounts.json</code> under{' '}
                <code className="text-xs">investmentAccounts</code> or <code className="text-xs">defaultAccounts</code>.
                Include transfer destinations too. Save the config, then upload your Excel file.
              </p>
              <p role="status" className="break-words text-sm text-muted-foreground">
                {loading ? 'Reading your spreadsheet...' : imported
                  ? `${imported.filename} - ${imported.data.summary.transactionCount} transactions imported.`
                  : 'No file imported yet.'}
              </p>
              <button type="button" onClick={clearSavedData} disabled={loading || (!imported && !storageError)}
                className="rounded-md border px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                Clear saved data
              </button>
            </CardContent>
          </Card>

          {storageError && (
            <Alert variant="destructive" className="border-red-200 bg-red-50">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Browser storage error</AlertTitle>
              <AlertDescription>{storageError}</AlertDescription>
            </Alert>
          )}

          {issues.length > 0 && (
            <Alert variant="destructive" className="border-red-200 bg-red-50">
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
        </aside>

        <section aria-labelledby="summary-title" className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Card className="gap-0 overflow-hidden shadow-none" aria-busy={loading}>
            <CardHeader className="pb-5">
              <CardTitle id="summary-title" className="text-lg">Summary</CardTitle>
              <CardDescription>{emaActive
                ? mode === 'year' ? 'Annualized EMA (12 x monthly EMA), in Indian rupees.' : 'Monthly EMA, in Indian rupees.'
                : 'Totals for the selected period, in Indian rupees.'}</CardDescription>
              {period.unavailable && <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">{period.unavailable}</p>}
              {period.summary && (
                <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">
                  {emaActive ? `EMA through ${emaMonth}, using ${period.summary.transactionCount} transactions from the imported history.`
                    : period.summary.transactionCount === 0 ? 'No transactions in this period.'
                    : `${period.summary.transactionCount} transactions in ${mode === 'all' ? 'all dates' : 'the selected period'}.`}
                </p>
              )}
            </CardHeader>
            <CardContent className="px-0">
              <Table className="text-xs sm:text-sm">
                <TableCaption className="sr-only">Income, investment net movement, expense, and surplus totals in INR and as a percentage of income</TableCaption>
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="px-3 sm:px-6">Type</TableHead>
                    <TableHead className="px-3 text-right sm:px-6">{emaActive ? 'EMA (INR)' : 'Total (INR)'}</TableHead>
                    <TableHead className="px-3 text-right sm:px-6">% of income</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map(({ name, key, icon: Icon, color }) => (
                    <TableRow key={key}>
                      <TableHead scope="row" className="h-auto px-3 py-5 font-medium text-foreground sm:px-6">
                        <span className="flex items-center gap-2 sm:gap-3">
                          <span className={`rounded-lg p-2 ${color}`}><Icon className="size-4" aria-hidden="true" /></span>
                          {name}
                        </span>
                      </TableHead>
                      <TableCell className="px-3 py-5 text-right text-base font-semibold tabular-nums sm:px-6 sm:text-xl">
                        {period.summary ? currency.format(period.summary[key] / 100)
                          : period.unavailable ? 'N/A'
                          : <span aria-label={imported ? 'Select a valid date range' : 'Not imported'}>--</span>}
                      </TableCell>
                      <TableCell className="px-3 py-5 text-right tabular-nums sm:px-6">
                        {!period.summary ? period.unavailable ? 'N/A' : '--' : period.summary.incomePaise === 0 ? 'N/A'
                          : percentage.format(period.summary[key] / period.summary.incomePaise)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <p className="mt-5 px-1 text-xs leading-relaxed text-muted-foreground">
            Income and expenses include all accounts and exclude transfers. Investment is net movement in investment accounts,
            including transfers in and out, not a current balance or market value. Surplus is income minus expenses minus investment.
            {' '}{emaActive
              ? 'EMA starts with the first imported month and counts missing months as zero. Percentages use EMA income. N/A means EMA is unavailable or EMA income is zero.'
              : 'Percentages use income for the selected period; N/A means that income is zero.'}
          </p>
        </section>
      </div>
    </main>
  )
}

export default App
