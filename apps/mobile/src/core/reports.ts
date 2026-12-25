import { convert, ensure, rateFraction, roundedDivision, safeAmount, today, validDate } from './model.ts';
import type { Account, FinancialData, Transaction } from './model.ts';

export type Period = { start: string; end: string };
export function monthWindow(month: string): Period {
  ensure(/^\d{4}-\d{2}$/.test(month) && validDate(`${month}-01`), 'Enter a valid month (YYYY-MM).');
  const [year, m] = month.split('-').map(Number);
  return { start: `${month}-01`, end: `${month}-${new Date(Date.UTC(year, m, 0)).getUTCDate()}` };
}
export function shiftMonth(month: string, count: number) {
  monthWindow(month);
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + count, 1)).toISOString().slice(0, 7);
}
export function shiftPeriod(period: Period, kind: 'monthly' | 'annual' | 'custom', direction: number): Period {
  validatePeriod(period);
  if (kind === 'monthly') return monthWindow(shiftMonth(period.start.slice(0, 7), direction));
  if (kind === 'annual') { const year = Number(period.start.slice(0, 4)) + direction; return { start: `${year}-01-01`, end: `${year}-12-31` }; }
  const days = (Date.parse(period.end) - Date.parse(period.start)) / 86400000 + 1;
  const shift = (date: string) => new Date(Date.parse(date) + direction * days * 86400000).toISOString().slice(0, 10);
  return { start: shift(period.start), end: shift(period.end) };
}
export function validatePeriod(period: Period) { ensure(validDate(period.start) && validDate(period.end) && period.end >= period.start, 'Enter a valid start and end date.'); }
export function monthsBetween(start: string, end: string) {
  validatePeriod({ start, end });
  const months: string[] = [];
  for (let month = start.slice(0, 7); month <= end.slice(0, 7); month = shiftMonth(month, 1)) {
    months.push(month);
    if (month === end.slice(0, 7)) break;
  }
  return months;
}
export function signedFlow(data: FinancialData, t: Transaction, kind: 'income' | 'expense') {
  if (t.kind !== kind && !(kind === 'expense' && t.kind === 'refund')) return 0;
  const account = data.accounts.find(a => a.id === t.accountId);
  ensure(account, 'Transaction account is missing.');
  return convert(t.amount, account.currency, data.reportingCurrency, t.reportingRate) * (t.kind === 'refund' ? -1 : 1);
}
export function categoryContains(data: FinancialData, categoryId: string, transactionCategory: string | null) {
  return transactionCategory === categoryId || data.categories.some(c => c.id === transactionCategory && c.parentId === categoryId);
}
export function scopedTransactions(data: FinancialData, scope?: { categoryId?: string; tagId?: string }) {
  return data.transactions.filter(t => (!scope?.categoryId || categoryContains(data, scope.categoryId, t.categoryId)) && (!scope?.tagId || t.tagId === scope.tagId));
}
export function aggregate(data: FinancialData, kind: 'income' | 'expense', mode: 'sum' | 'average' | 'ema', period: Period, alpha: number, scope?: { categoryId?: string; tagId?: string }, asOf = today()): number {
  validatePeriod(period);
  const end = period.end < asOf ? period.end : asOf;
  if (mode !== 'ema' && end < period.start) return 0;
  const transactions = scopedTransactions(data, scope).filter(t => t.date <= end && (t.kind === kind || (kind === 'expense' && t.kind === 'refund')));
  if (mode !== 'ema') {
    const total = transactions.filter(t => t.date >= period.start).reduce((sum, t) => sum + BigInt(signedFlow(data, t, kind)), 0n);
    return safeAmount(mode === 'sum' ? total : roundedDivision(total, BigInt(monthsBetween(period.start, end).length)));
  }
  ensure(alpha > 0 && alpha <= 1, 'EMA alpha must be greater than 0 and at most 1.');
  // Use the metric's shared history origin so category/tag EMAs reconcile with its total.
  const first = data.transactions.filter(t => t.date <= end && (t.kind === kind || (kind === 'expense' && t.kind === 'refund'))).map(t => t.date).sort()[0];
  if (!first) return 0;
  const totals = new Map<string, bigint>();
  for (const t of transactions) totals.set(t.date.slice(0, 7), (totals.get(t.date.slice(0, 7)) ?? 0n) + BigInt(signedFlow(data, t, kind)));
  const [a, divisor] = rateFraction(alpha.toFixed(6));
  const precision = 1000000000n;
  let average: bigint | null = null;
  for (const month of monthsBetween(first, end)) {
    const value = (totals.get(month) ?? 0n) * precision;
    average = average === null ? value : average + roundedDivision(a * (value - average), divisor);
  }
  return safeAmount(roundedDivision(average ?? 0n, precision));
}
export function accountBalance(data: FinancialData, account: Account, date = today()): number {
  if (date < account.openedOn) return 0;
  const valuation = data.valuations.filter(v => v.accountId === account.id && v.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0];
  let balance = BigInt(valuation?.amount ?? account.openingBalance);
  for (const t of data.transactions) {
    if (t.date > date || (valuation && t.date <= valuation.date)) continue;
    if (t.accountId === account.id) balance += BigInt(t.amount) * (t.kind === 'expense' || t.kind === 'transfer' ? -1n : 1n);
    if (t.kind === 'transfer' && t.toAccountId === account.id) {
      const source = data.accounts.find(a => a.id === t.accountId);
      ensure(source && t.transferRate, 'Transfer source or rate is missing.');
      balance += BigInt(convert(t.amount, source.currency, account.currency, t.transferRate));
    }
  }
  return safeAmount(balance);
}
export function valuationRate(data: FinancialData, currency: string, date = today()) {
  if (currency === data.reportingCurrency) return '1';
  const candidates = [
    ...data.rates.filter(r => r.currency === currency).map(r => ({ date: r.date, rate: r.rate, manual: true })),
    ...data.transactions.filter(t => data.accounts.some(a => a.id === t.accountId && a.currency === currency)).map(t => ({ date: t.date, rate: t.reportingRate, manual: false })).reverse(),
  ].filter(r => r.date <= date).sort((a, b) => b.date.localeCompare(a.date) || Number(b.manual) - Number(a.manual));
  ensure(candidates.length > 0, `Missing ${currency} -> ${data.reportingCurrency} valuation rate on or before ${date}. Add a dated rate in Settings.`);
  return candidates[0].rate;
}
export function netWorth(data: FinancialData, date = today(), accounts = data.accounts) {
  return safeAmount(accounts.reduce((total, a) => {
    const balance = accountBalance(data, a, date);
    return total + BigInt(balance === 0 ? 0 : convert(balance, a.currency, data.reportingCurrency, valuationRate(data, a.currency, date)));
  }, 0n));
}
function dayInMonth(month: string, day: number) { return `${month}-${String(Math.min(day, Number(monthWindow(month).end.slice(8)))).padStart(2, '0')}`; }
export function cardStatement(data: FinancialData, account: Account, asOf = today()) {
  let close = dayInMonth(asOf.slice(0, 7), account.statementDay);
  if (close > asOf) close = dayInMonth(shiftMonth(asOf.slice(0, 7), -1), account.statementDay);
  let due = dayInMonth(close.slice(0, 7), account.dueDay);
  if (due <= close) due = dayInMonth(shiftMonth(close.slice(0, 7), 1), account.dueDay);
  const owed = Math.max(0, -accountBalance(data, account, close));
  const credits = data.transactions.filter(t => t.date > close && t.date <= asOf).reduce((sum, t) => {
    if (t.kind === 'transfer' && t.toAccountId === account.id) {
      const source = data.accounts.find(a => a.id === t.accountId)!;
      return sum + convert(t.amount, source.currency, account.currency, t.transferRate!);
    }
    return sum + (t.accountId === account.id && ['income', 'refund', 'adjustment'].includes(t.kind) ? Math.max(0, t.amount) : 0);
  }, 0);
  return { close, due, owed, remaining: Math.max(0, owed - credits) };
}
