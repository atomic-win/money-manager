import { isCalendarDate } from './dates'
import { ImportError, type DatedAmounts, type ImportSummary } from './import-xls'
import { summarizeMonths, type MonthlySummary } from './monthly-series'

export function summarizeEma(
  transactions: DatedAmounts[], throughMonth: string, alpha: number, annual: boolean,
): ImportSummary | null {
  const summary = monthlyEmaSeries(transactions, throughMonth, alpha, annual).at(-1)?.summary ?? null
  if (summary) assertEmaRange(summary)
  return summary
}

export function assertEmaRange(summary: ImportSummary): void {
  if ([summary.incomePaise, summary.expensePaise, summary.investmentPaise, summary.surplusPaise]
    .some((amount) => !Number.isFinite(amount) || Math.abs(amount) > Number.MAX_SAFE_INTEGER)) {
    throw new ImportError(['The calculated EMA totals exceed the supported numeric range.'])
  }
}

export function monthlyEmaSeries(
  transactions: DatedAmounts[], throughMonth: string, alpha: number, annual: boolean,
): MonthlySummary[] {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) {
    throw new ImportError(['Decay rate must be greater than 0 and at most 1.'])
  }
  if (!isCalendarDate(`${throughMonth}-01`)) {
    throw new ImportError(['Choose a valid month or year for EMA.'])
  }

  const monthly = summarizeMonths(transactions, throughMonth)
  let income = 0
  let expense = 0
  let investment = 0
  let transactionCount = 0
  const factor = annual ? 12 : 1
  return monthly.map(({ month, summary }, index) => {
    income = index === 0 ? summary.incomePaise : alpha * summary.incomePaise + (1 - alpha) * income
    expense = index === 0 ? summary.expensePaise : alpha * summary.expensePaise + (1 - alpha) * expense
    investment = index === 0 ? summary.investmentPaise : alpha * summary.investmentPaise + (1 - alpha) * investment
    transactionCount += summary.transactionCount
    const value = {
      incomePaise: income * factor,
      expensePaise: expense * factor,
      investmentPaise: investment * factor,
      surplusPaise: income * factor - expense * factor - investment * factor,
      transactionCount,
    }
    return { month, summary: value }
  })
}
