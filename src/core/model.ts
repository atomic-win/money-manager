export const currencies = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'SGD', 'AED', 'SAR', 'NZD', 'HKD', 'SEK', 'NOK', 'DKK', 'KRW', 'KWD', 'BHD', 'OMR', 'TND', 'BRL', 'ZAR', 'MXN', 'THB', 'IDR', 'VND'] as const;
export const accountKinds = ['cash', 'bank', 'credit', 'wallet', 'asset'] as const;
export const transactionKinds = ['income', 'expense', 'transfer', 'refund', 'adjustment'] as const;
export type AccountKind = typeof accountKinds[number];
export type TransactionKind = typeof transactionKinds[number];
export type AccountGroup = { id: string; name: string; order: number };
export type Account = { id: string; name: string; groupId: string; order: number; kind: AccountKind; currency: string; openingBalance: number; openedOn: string; creditLimit: number; statementDay: number; dueDay: number };
export type Category = { id: string; name: string; kind: 'income' | 'expense'; parentId: string | null; archived: boolean };
export type Tag = { id: string; name: string; archived: boolean };
export type Transaction = { id: string; kind: TransactionKind; accountId: string; toAccountId: string | null; categoryId: string | null; tagId: string; amount: number; date: string; note: string; reportingRate: string; transferRate: string | null; expenseId: string | null };
export type Rate = { id: string; currency: string; date: string; rate: string };
export type Valuation = { id: string; accountId: string; date: string; amount: number };
export type FinancialData = { schemaVersion: 2; reportingCurrency: string; groups: AccountGroup[]; accounts: Account[]; categories: Category[]; tags: Tag[]; transactions: Transaction[]; rates: Rate[]; valuations: Valuation[] };
export type Preferences = { theme: 'system' | 'light' | 'dark'; alpha: number; lock: boolean };
export const defaultPreferences: Preferences = { theme: 'system', alpha: 0.2, lock: false };

export function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export function uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`; }
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-31') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function digits(currency: string) {
  ensure(currencies.some(c => c === currency), `Unsupported currency: ${currency}`);
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}
export function safeAmount(value: bigint): number {
  ensure(value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER), 'Amount exceeds the supported range.');
  return Number(value);
}
export function parseAmount(text: string, currency: string): number {
  const places = digits(currency);
  ensure(/^-?\d+(\.\d+)?$/.test(text.trim()), 'Enter a valid amount using a decimal point, without commas.');
  const negative = text.trim().startsWith('-');
  const [whole, fraction = ''] = text.trim().replace('-', '').split('.');
  ensure(fraction.length <= places, `${currency} supports ${places} decimal places.`);
  return safeAmount(BigInt(`${whole}${fraction.padEnd(places, '0')}`) * (negative ? -1n : 1n));
}
export function amountInput(amount: number, currency: string) {
  const places = digits(currency);
  const text = BigInt(amount).toString().replace('-', '').padStart(places + 1, '0');
  return `${amount < 0 ? '-' : ''}${places ? `${text.slice(0, -places)}.${text.slice(-places)}` : text}`;
}
export function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount / 10 ** digits(currency));
}
export function rateFraction(rate: string): [bigint, bigint] {
  ensure(/^\d{1,12}(\.\d{1,12})?$/.test(rate), 'Enter a positive exchange rate (up to 12 decimal places).');
  const [whole, fraction = ''] = rate.split('.');
  const numerator = BigInt(whole + fraction);
  ensure(numerator > 0n, 'Exchange rate must be greater than zero.');
  return [numerator, 10n ** BigInt(fraction.length)];
}
export function roundedDivision(numerator: bigint, denominator: bigint) {
  ensure(denominator > 0n, 'Invalid divisor.');
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator * sign;
  return sign * ((absolute + denominator / 2n) / denominator);
}
export function convert(amount: number, source: string, destination: string, rate: string) {
  ensure(Number.isSafeInteger(amount), 'Amount must be an integer in minor currency units.');
  const [n, d] = rateFraction(rate);
  return safeAmount(roundedDivision(BigInt(amount) * n * 10n ** BigInt(digits(destination)), d * 10n ** BigInt(digits(source))));
}
export function createData(reportingCurrency: string): FinancialData {
  digits(reportingCurrency);
  return { schemaVersion: 2, reportingCurrency, groups: [{ id: 'general', name: 'General', order: 0 }], accounts: [], transactions: [], rates: [], valuations: [], tags: [{ id: 'general', name: 'General', archived: false }], categories: [
    ...['Food', 'Transport', 'Home', 'Health', 'Shopping', 'Other expenses'].map((name, i): Category => ({ id: `expense-${i}`, name, kind: 'expense', parentId: null, archived: false })),
    ...['Salary', 'Other income'].map((name, i): Category => ({ id: `income-${i}`, name, kind: 'income', parentId: null, archived: false })),
  ] };
}

function object(value: unknown, label: string): Record<string, unknown> {
  ensure(typeof value === 'object' && value !== null && !Array.isArray(value), `${label} must be an object.`);
  return value as Record<string, unknown>;
}
function string(value: unknown, label: string, allowEmpty = false): string {
  ensure(typeof value === 'string' && (allowEmpty || value.trim().length > 0), `${label} must be text${allowEmpty ? '' : ' and cannot be empty'}.`);
  return value;
}
function integer(value: unknown, label: string) { ensure(typeof value === 'number' && Number.isSafeInteger(value), `${label} must be a safe integer.`); return value; }
function bool(value: unknown) { ensure(typeof value === 'boolean', 'Archived must be true or false.'); return value; }
function nullable(value: unknown, label: string) { return value === null ? null : string(value, label); }
function member<T extends string>(value: unknown, values: readonly T[], label: string): T {
  const result = values.find(v => v === value); ensure(result !== undefined, `Invalid ${label}.`); return result;
}
function list<T extends object>(value: unknown, label: string, parse: (value: Record<string, unknown>) => T): T[] {
  ensure(Array.isArray(value), `${label} must be an array.`);
  return value.map(v => {
    const raw = object(v, label); const parsed = parse(raw);
    ensure(Object.keys(raw).every(key => Object.hasOwn(parsed, key)), `Unknown field in ${label}; use a supported export format.`);
    return parsed;
  });
}
function id(value: Record<string, unknown>) { return string(value.id, 'Record ID'); }

export function parseData(value: unknown): FinancialData {
  const o = object(value, 'Financial data');
  ensure(o.schemaVersion === 2, 'Incompatible financial data schema version. This app requires group-aware version 2. Older data is not migrated or erased.');
  ensure(Object.keys(o).every(key => ['schemaVersion', 'reportingCurrency', 'groups', 'accounts', 'categories', 'tags', 'transactions', 'rates', 'valuations'].includes(key)), 'Unknown field in JSON document; use a supported export format.');
  const data: FinancialData = {
    schemaVersion: 2, reportingCurrency: string(o.reportingCurrency, 'Reporting currency'),
    groups: list(o.groups, 'Groups', g => ({ id: id(g), name: string(g.name, 'Group name'), order: integer(g.order, 'Group order') })),
    accounts: list(o.accounts, 'Accounts', a => ({ id: id(a), name: string(a.name, 'Account name'), groupId: string(a.groupId, 'Account group'), order: integer(a.order, 'Account order'), kind: member(a.kind, accountKinds, 'account type'), currency: string(a.currency, 'Account currency'), openingBalance: integer(a.openingBalance, 'Opening balance'), openedOn: string(a.openedOn, 'Opening date'), creditLimit: integer(a.creditLimit, 'Credit limit'), statementDay: integer(a.statementDay, 'Statement day'), dueDay: integer(a.dueDay, 'Due day') })),
    categories: list(o.categories, 'Categories', c => ({ id: id(c), name: string(c.name, 'Category name'), kind: member(c.kind, ['income', 'expense'], 'category type'), parentId: nullable(c.parentId, 'Parent category'), archived: bool(c.archived) })),
    tags: list(o.tags, 'Tags', t => ({ id: id(t), name: string(t.name, 'Tag name'), archived: bool(t.archived) })),
    transactions: list(o.transactions, 'Transactions', t => ({ id: id(t), kind: member(t.kind, transactionKinds, 'transaction type'), accountId: string(t.accountId, 'Account ID'), toAccountId: nullable(t.toAccountId, 'Destination account'), categoryId: nullable(t.categoryId, 'Category'), tagId: string(t.tagId, 'Tag'), amount: integer(t.amount, 'Amount'), date: string(t.date, 'Transaction date'), note: string(t.note, 'Note', true), reportingRate: string(t.reportingRate, 'Reporting rate'), transferRate: nullable(t.transferRate, 'Transfer rate'), expenseId: nullable(t.expenseId, 'Original expense') })),
    rates: list(o.rates, 'Rates', r => ({ id: id(r), currency: string(r.currency, 'Rate currency'), date: string(r.date, 'Rate date'), rate: string(r.rate, 'Rate') })),
    valuations: list(o.valuations, 'Valuations', v => ({ id: id(v), accountId: string(v.accountId, 'Valuation account'), date: string(v.date, 'Valuation date'), amount: integer(v.amount, 'Valuation amount') })),
  };
  validateData(data);
  return data;
}

export function validateData(data: FinancialData) {
  digits(data.reportingCurrency);
  for (const records of [data.groups, data.accounts, data.categories, data.tags, data.transactions, data.rates, data.valuations]) {
    ensure(new Set(records.map(r => r.id)).size === records.length, 'Duplicate record IDs in the same collection.');
  }
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const categories = new Map(data.categories.map(c => [c.id, c]));
  const tags = new Set(data.tags.map(t => t.id));
  const transactions = new Map(data.transactions.map(t => [t.id, t]));
  const groupIds = new Set(data.groups.map(g => g.id));
  ensure(new Set(data.groups.map(g => g.name.trim().toLowerCase())).size === data.groups.length, 'Group names must be unique, ignoring case and surrounding spaces.');
  const validOrder = (records: { order: number }[]) => [...records].sort((a, b) => a.order - b.order).every((record, index) => record.order === index);
  ensure(validOrder(data.groups), 'Group order must contain each position from zero exactly once.');
  for (const group of data.groups) {
    ensure(group.name.trim().length > 0, 'Enter a group name.');
    ensure(validOrder(data.accounts.filter(a => a.groupId === group.id)), `Invalid account order in group ${group.name}.`);
  }
  for (const a of data.accounts) {
    ensure(groupIds.has(a.groupId), `Account ${a.name} must belong to one existing group.`);
    digits(a.currency); ensure(validDate(a.openedOn), `Invalid opening date for ${a.name}.`);
    ensure(a.creditLimit >= 0, 'Credit limit cannot be negative.');
    ensure(a.statementDay >= 1 && a.statementDay <= 31 && a.dueDay >= 1 && a.dueDay <= 31, 'Statement and due days must be from 1 to 31.');
  }
  for (const c of data.categories) {
    if (c.parentId !== null) {
      const parent = categories.get(c.parentId);
      ensure(parent && parent.parentId === null && parent.kind === c.kind && parent.id !== c.id, 'Subcategories need a top-level parent of the same type.');
    }
  }
  const refunds = new Map<string, bigint>();
  for (const t of data.transactions) {
    const account = accounts.get(t.accountId);
    ensure(account, `Missing account for transaction ${t.id}.`);
    ensure(validDate(t.date) && t.date >= account.openedOn, 'Transaction date must be valid and on/after the account opening date.');
    ensure(tags.has(t.tagId), `Transaction ${t.id} must have one existing tag.`);
    ensure(t.kind === 'adjustment' ? t.amount !== 0 : t.amount > 0, 'Transaction amount must be positive (adjustments may be negative).');
    rateFraction(t.reportingRate);
    ensure(account.currency !== data.reportingCurrency || t.reportingRate === '1', 'Same-currency reporting rate must be 1.');
    convert(t.amount, account.currency, data.reportingCurrency, t.reportingRate);
    if (t.kind === 'income' || t.kind === 'expense' || t.kind === 'refund') {
      const category = categories.get(t.categoryId ?? '');
      ensure(category && category.kind === (t.kind === 'income' ? 'income' : 'expense'), 'Choose a category matching the transaction type.');
    } else ensure(t.categoryId === null, 'Transfers and adjustments do not have spending categories.');
    if (t.kind === 'transfer') {
      const destination = accounts.get(t.toAccountId ?? '');
      ensure(destination && destination.id !== account.id, 'Choose a different destination account.');
      ensure(t.date >= destination.openedOn, 'Transfer precedes destination account opening date.');
      ensure(t.transferRate !== null, 'Enter a transfer exchange rate.');
      ensure(account.currency !== destination.currency || t.transferRate === '1', 'Same-currency transfers must use rate 1.');
      ensure(convert(t.amount, account.currency, destination.currency, t.transferRate) > 0, 'Transfer rounds to zero in the destination currency.');
    } else ensure(t.toAccountId === null && t.transferRate === null, 'Only transfers can have a destination or transfer rate.');
    if (t.kind === 'refund') {
      const original = transactions.get(t.expenseId ?? '');
      ensure(original && original.kind === 'expense' && original.accountId === t.accountId, 'Refund must reference an expense in the same account.');
      ensure(t.date >= original.date && t.categoryId === original.categoryId, 'Refund must follow the expense date and retain its category.');
      const total = (refunds.get(original.id) ?? 0n) + BigInt(t.amount);
      ensure(total <= BigInt(original.amount), 'Refunds cannot exceed the original expense amount.');
      refunds.set(original.id, total);
    } else ensure(t.expenseId === null, 'Only refunds can reference an expense.');
  }
  for (const r of data.rates) { digits(r.currency); ensure(validDate(r.date), 'Invalid exchange-rate date.'); rateFraction(r.rate); ensure(r.currency !== data.reportingCurrency, 'Reporting currency does not need a valuation rate.'); }
  for (const v of data.valuations) {
    const a = accounts.get(v.accountId);
    ensure(a?.kind === 'asset' && validDate(v.date) && v.date >= a.openedOn && v.amount >= 0, 'Asset valuation must have a valid asset, date, and nonnegative amount.');
  }
  ensure(new Set(data.valuations.map(v => `${v.accountId}:${v.date}`)).size === data.valuations.length, 'Only one valuation per asset and date is allowed.');
  ensure(new Set(data.rates.map(r => `${r.currency}:${r.date}`)).size === data.rates.length, 'Only one valuation rate per currency and date is allowed.');
}

export function firstConflict(existing: FinancialData, incoming: FinancialData): string | null {
  if (existing.reportingCurrency !== incoming.reportingCurrency) return `Reporting currency: ${existing.reportingCurrency} -> ${incoming.reportingCurrency}`;
  for (const key of ['groups', 'accounts', 'categories', 'tags', 'transactions', 'rates', 'valuations'] as const) {
    const old = new Map<string, object>(existing[key].map(record => [record.id, record]));
    for (const record of incoming[key]) {
      const previous = old.get(record.id);
      if (!previous) continue;
      const oldFields = Object.fromEntries(Object.entries(previous));
      const differences = Object.entries(record).filter(([field, value]) => JSON.stringify(oldFields[field]) !== JSON.stringify(value));
      if (differences.length) return `${key} / ${record.id}\n${differences.map(([field, value]) => `${field}: ${JSON.stringify(oldFields[field])} -> ${JSON.stringify(value)}`).join('\n')}`;
    }
  }
  return null;
}
