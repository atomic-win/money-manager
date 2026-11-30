import { isCalendarDate } from './dates'
import { ImportError, summarizeTransactions, type DatedAmounts, type ImportSummary } from './import-xls'

export interface MonthlySummary {
  month: string
  summary: ImportSummary
}

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
}

export function summarizeMonths(transactions: DatedAmounts[], throughMonth?: string): MonthlySummary[] {
  if (throughMonth !== undefined && !isCalendarDate(`${throughMonth}-01`)) {
    throw new ImportError(['Choose a valid reference month.'])
  }
  const cutoff = throughMonth === undefined ? undefined : monthIndex(throughMonth)
  const groups = new Map<number, DatedAmounts[]>()
  for (const transaction of transactions) {
    const index = monthIndex(transaction.date)
    if (cutoff !== undefined && index > cutoff) continue
    const group = groups.get(index)
    if (group) group.push(transaction)
    else groups.set(index, [transaction])
  }
  const indices = [...groups.keys()].sort((a, b) => a - b)
  const first = indices[0]
  const last = cutoff ?? indices.at(-1)
  if (first === undefined || last === undefined) return []

  const result: MonthlySummary[] = []
  for (let index = first; index <= last; index++) {
    const year = String(Math.floor(index / 12)).padStart(4, '0')
    const month = String(index % 12 + 1).padStart(2, '0')
    result.push({ month: `${year}-${month}`, summary: summarizeTransactions(groups.get(index) ?? []) })
  }
  return result
}
