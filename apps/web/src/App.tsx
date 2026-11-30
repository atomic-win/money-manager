import { useMemo, useState, type ChangeEvent } from 'react'
import { Outlet } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, CircleAlert, FileSpreadsheet, Wallet } from 'lucide-react'
import accounts from '@/config/accounts.json'
import expenseCategories from '@/config/expense-categories.json'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ImportError, importXls } from '@/lib/import-xls'
import { adjacentDateWindow, type DateWindow } from '@/lib/dates'
import { clearWorkbook, loadWorkbook, saveWorkbook } from '@/lib/workbook-storage'
import { getPeriodSummary, type PeriodOptions } from '@/lib/period-summary'
import { DashboardContext } from '@/dashboard-context'
import { loadFilters, saveFilters, type FilterSettings } from '@/lib/filter-storage'

function prepareImport(content: ArrayBuffer, filename: string) {
  const data = importXls(content, accounts, expenseCategories)
  const firstDate = data.transactions.reduce((first, row) => row.date < first.date ? row : first).date
  const lastDate = data.transactions.reduce((last, row) => row.date > last.date ? row : last).date
  return { data, filename, firstDate, lastDate }
}

interface ImportState {
  imported: ReturnType<typeof prepareImport> | null
  storageError: string | null
}

function errorMessage(error: unknown): string {
  return error instanceof Error || error instanceof DOMException ? error.message : 'Unknown error'
}

function currentCalendarMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function restoreImport(uid: string): ImportState {
  try {
    const saved = loadWorkbook(uid)
    return { imported: saved ? prepareImport(saved.content, saved.filename) : null, storageError: null }
  } catch (error) {
    const detail = error instanceof ImportError ? error.issues.join(' ') : errorMessage(error)
    return {
      imported: null,
      storageError: `Could not restore saved data: ${detail} Check your account/category configs and browser storage permissions, or upload your file again.`,
    }
  }
}

function restoreFilters(uid: string, defaults: FilterSettings): { settings: FilterSettings; hasSaved: boolean; error: string | null } {
  try {
    const saved = loadFilters(uid)
    return { settings: saved ?? defaults, hasSaved: saved !== null, error: null }
  } catch (error) {
    return { settings: defaults, hasSaved: false, error: `Could not restore filters: ${errorMessage(error)} Using defaults until you change the filters.` }
  }
}

function App({ userId }: { userId: string }) {
  const [currentMonth, setCurrentMonth] = useState(currentCalendarMonth)
  const currentYear = currentMonth.slice(0, 4)
  const [{ imported, storageError }, setImportState] = useState(() => restoreImport(userId))
  const [issues, setIssues] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [filterState, setFilterState] = useState(() => restoreFilters(userId, {
    mode: 'year', month: imported?.lastDate.slice(0, 7) ?? '', year: currentYear,
    start: imported?.firstDate ?? '', end: imported?.lastDate ?? '', emaEnabled: false, decayRate: '0.2',
    dataStartDate: '',
  }))
  const { mode, month, year, start, end, dataStartDate, emaEnabled, decayRate } = filterState.settings
  const emaSupported = mode === 'month' || mode === 'year'
  const emaActive = emaEnabled && emaSupported
  const consideredTransactions = useMemo(() => dataStartDate
    ? imported?.data.transactions.filter((row) => row.date >= dataStartDate)
    : imported?.data.transactions, [imported, dataStartDate])

  const years = useMemo(() => [...new Set([
    currentYear, year, ...(consideredTransactions?.map((row) => row.date.slice(0, 4)) ?? []),
  ])].sort().reverse(), [consideredTransactions, currentYear, year])
  const previousWindow = adjacentDateWindow({ mode, month, year, start, end }, -1)
  const nextWindow = adjacentDateWindow({ mode, month, year, start, end }, 1)

  function updateFilters(patch: Partial<FilterSettings>) {
    const next = { ...filterState.settings, ...patch }
    try {
      saveFilters(userId, next)
      setFilterState({ settings: next, hasSaved: true, error: null })
    } catch (error) {
      setFilterState((current) => ({ ...current, error: `Could not save filters: ${errorMessage(error)} Previous filters were retained. Check browser storage permissions or available space.` }))
    }
  }

  function selectWindow(window: DateWindow) {
    updateFilters(window)
  }

  const options = useMemo<PeriodOptions>(() => ({
    window: { mode, month, year, start, end }, ema: emaActive, alpha: Number(decayRate), currentMonth,
  }), [mode, month, year, start, end, emaActive, decayRate, currentMonth])
  const period = useMemo(() => getPeriodSummary(consideredTransactions, options), [consideredTransactions, options])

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
      saveWorkbook(userId, { filename: file.name, content: data })
      const defaultMonth = currentCalendarMonth()
      setCurrentMonth(defaultMonth)
      setImportState({ imported: result, storageError: null })
      if (!filterState.hasSaved) {
        updateFilters({ month: result.lastDate.slice(0, 7), start: result.firstDate, end: result.lastDate })
      }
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
      clearWorkbook(userId)
      const defaultMonth = currentCalendarMonth()
      setCurrentMonth(defaultMonth)
      setImportState({ imported: null, storageError: null })
      setIssues([])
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
                <div className="min-w-0 space-y-2 border-b pb-4">
                  <label htmlFor="data-start-date" className="text-sm font-medium">Data start date</label>
                  <Input id="data-start-date" type="date" min="0001-01-01" max="9999-12-31" value={dataStartDate}
                    onChange={(event) => updateFilters({ dataStartDate: event.currentTarget.value })}
                    aria-describedby="data-start-help" />
                  <p id="data-start-help" className="text-xs text-muted-foreground">
                    Include data on or after this date in every table, chart, and EMA calculation. Leave blank to include all data.
                  </p>
                </div>
                <div className="min-w-0 space-y-2">
                  <label htmlFor="date-range" className="text-sm font-medium">Date range</label>
                  <select id="date-range" value={mode} onChange={(event) => {
                    const value = event.currentTarget.value
                    updateFilters({ mode: value, emaEnabled: value === 'month' || value === 'year' ? emaEnabled : false })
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
                      onChange={(event) => updateFilters({ month: event.currentTarget.value })}
                      aria-invalid={Boolean(period.error)} aria-describedby={period.error ? 'period-error' : undefined} />
                  </div>
                )}
                {mode === 'year' && (
                  <div className="min-w-0 space-y-2">
                    <label htmlFor="year" className="text-sm font-medium">Year (January-December)</label>
                    <select id="year" value={year} onChange={(event) => updateFilters({ year: event.currentTarget.value })}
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
                        onChange={(event) => updateFilters({ start: event.currentTarget.value })}
                        aria-invalid={Boolean(period.error)} aria-describedby={period.error ? 'period-error' : undefined} />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <label htmlFor="end-date" className="text-sm font-medium">End date (inclusive)</label>
                      <Input id="end-date" type="date" min="0001-01-01" max="9999-12-31" value={end}
                        onChange={(event) => updateFilters({ end: event.currentTarget.value })}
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
                      onChange={(event) => updateFilters({ emaEnabled: event.currentTarget.checked })}
                      aria-describedby="ema-help" className="size-4 accent-indigo-600 disabled:opacity-50" />
                    Exponential moving average (EMA)
                  </label>
                  <p id="ema-help" className="text-xs text-muted-foreground">Available for Month and Year. Annual EMA is 12 x monthly EMA.</p>
                  {emaActive && (
                    <div className="space-y-2">
                      <label htmlFor="decay-rate" className="text-sm font-medium">Decay rate</label>
                      <Input id="decay-rate" type="number" min="0" max="1" step="any" value={decayRate}
                        onChange={(event) => updateFilters({ decayRate: event.currentTarget.value })}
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
                  Filters are remembered across uploads and reloads. Clear saved data removes only the workbook, not your filters.
                </p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Before importing, add your account names to <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">apps/web/src/config/accounts.json</code> under{' '}
                <code className="text-xs">investmentAccounts</code> or <code className="text-xs">defaultAccounts</code>.
                Include transfer destinations too. Save the config, then upload your Excel file.
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                List each type's expense categories in <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">apps/web/src/config/expense-categories.json</code> under{' '}
                <code className="text-xs">categoryTypes</code>. Each category must appear exactly once. Unlisted expense categories will be reported as errors.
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

          {(storageError || filterState.error) && (
            <Alert variant="destructive" className="border-red-200 bg-red-50">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Browser storage error</AlertTitle>
              <AlertDescription>
                {storageError && <p>{storageError}</p>}
                {filterState.error && <p>{filterState.error}</p>}
              </AlertDescription>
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

        <DashboardContext.Provider value={{ transactions: consideredTransactions, dataStartDate, options, period, loading }}>
          <Outlet />
        </DashboardContext.Provider>
      </div>
    </main>
  )
}

export default App
