import { isCalendarDate, type DateWindow } from './dates'
import { summarizeEma } from './ema'
import { ImportError, summarizeTransactions, type DatedAmounts, type ImportSummary } from './import-xls'

export interface PeriodOptions {
  window: DateWindow
  ema: boolean
  alpha: number
  currentMonth: string
}

export interface PeriodResult {
  summary: ImportSummary | null
  error: string | null
  unavailable?: string
}

export function emaReferenceMonth({ window, currentMonth }: PeriodOptions): string {
  return window.mode === 'year'
    ? window.year === currentMonth.slice(0, 4) ? currentMonth : `${window.year}-12`
    : window.month
}

export function getPeriodSummary(source: DatedAmounts[] | undefined, options: PeriodOptions): PeriodResult {
  if (!source) return { summary: null, error: null }
  const { window: { mode }, ema, alpha, currentMonth } = options
  try {
    const transactions = filterDateWindow(source, options.window)
    if (ema && (mode === 'month' || mode === 'year')) {
      const throughMonth = emaReferenceMonth(options)
      if (throughMonth > currentMonth) return { summary: null, error: null, unavailable: 'EMA is unavailable for future periods.' }
      const summary = summarizeEma(source, throughMonth, alpha, mode === 'year')
      return summary ? { summary, error: null }
        : { summary: null, error: null, unavailable: source.length === 0
          ? 'EMA is unavailable because no transactions are included.' : 'EMA is unavailable before the first imported month.' }
    }
    return { summary: summarizeTransactions(transactions), error: null }
  } catch (error) {
    if (!(error instanceof ImportError)) throw error
    return { summary: null, error: error.issues.join(' ') }
  }
}

export function filterDateWindow<T extends { date: string }>(source: T[], { mode, month, year, start, end }: DateWindow): T[] {
  if (mode === 'month') {
    if (!isCalendarDate(`${month}-01`)) throw new ImportError(['Choose a valid month.'])
    return source.filter((row) => row.date.startsWith(`${month}-`))
  }
  if (mode === 'year') return source.filter((row) => row.date.startsWith(`${year}-`))
  if (mode === 'custom') {
    if (!isCalendarDate(start) || !isCalendarDate(end)) throw new ImportError(['Choose both a valid start date and end date.'])
    if (start > end) throw new ImportError(['Start date must be on or before end date.'])
    return source.filter((row) => row.date >= start && row.date <= end)
  }
  return source
}
