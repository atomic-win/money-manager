import { isCalendarDate } from './dates'
import { ImportError, summarizeTransactions, type DatedAmounts, type ImportSummary } from './import-xls'

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
}

export function summarizeEma(
  transactions: DatedAmounts[], throughMonth: string, alpha: number, annual: boolean,
): ImportSummary | null {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) {
    throw new ImportError(['Decay rate must be greater than 0 and at most 1.'])
  }
  if (!isCalendarDate(`${throughMonth}-01`)) {
    throw new ImportError(['Choose a valid month or year for EMA.'])
  }

  const lastMonth = monthIndex(throughMonth)
  const groups = new Map<number, DatedAmounts[]>()
  for (const transaction of transactions) {
    const index = monthIndex(transaction.date)
    if (index > lastMonth) continue
    const group = groups.get(index)
    if (group) group.push(transaction)
    else groups.set(index, [transaction])
  }
  const monthly = new Map([...groups].map(([index, rows]) => [index, summarizeTransactions(rows)]))
  const first = [...monthly].sort(([a], [b]) => a - b)[0]
  if (!first) return null

  const [firstMonth, seed] = first
  let income = seed.incomePaise
  let expense = seed.expensePaise
  let investment = seed.investmentPaise
  let transactionCount = seed.transactionCount
  for (let index = firstMonth + 1; index <= lastMonth; index++) {
    const current = monthly.get(index)
    // Missing calendar months are zero observations, not gaps in the EMA sequence.
    income = alpha * (current?.incomePaise ?? 0) + (1 - alpha) * income
    expense = alpha * (current?.expensePaise ?? 0) + (1 - alpha) * expense
    investment = alpha * (current?.investmentPaise ?? 0) + (1 - alpha) * investment
    transactionCount += current?.transactionCount ?? 0
  }

  const factor = annual ? 12 : 1
  income *= factor
  expense *= factor
  investment *= factor
  const surplus = income - expense - investment
  if ([income, expense, investment, surplus].some((value) => !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) {
    throw new ImportError(['The calculated EMA totals exceed the supported numeric range.'])
  }
  return {
    incomePaise: income,
    expensePaise: expense,
    investmentPaise: investment,
    surplusPaise: surplus,
    transactionCount,
  }
}
