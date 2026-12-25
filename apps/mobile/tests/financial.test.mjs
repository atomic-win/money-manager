import test from 'node:test';
import assert from 'node:assert/strict';
import { amountInput, convert, createData, firstConflict, parseAmount, parseData, validDate } from '../src/core/model.ts';
import { accountBalance, aggregate, cardStatement, monthWindow, netWorth, shiftPeriod, valuationRate } from '../src/core/reports.ts';

const account = (id = 'cash', overrides = {}) => ({ id, name: id, groupId: 'general', order: 0, kind: 'cash', currency: 'USD', openingBalance: 0, openedOn: '2026-01-01', creditLimit: 0, statementDay: 25, dueDay: 15, ...overrides });
const transaction = (id, overrides = {}) => ({ id, kind: 'expense', accountId: 'cash', toAccountId: null, categoryId: 'expense-0', tagId: 'general', amount: 10000, date: '2026-01-10', note: '', reportingRate: '1', transferRate: null, expenseId: null, ...overrides });
function fixture() { return { ...createData('USD'), accounts: [account()] }; }
const year = { start: '2026-01-01', end: '2026-12-31' };

test('money parsing preserves minor units, precision and safe integer boundaries', () => {
  assert.equal(parseAmount('0.29', 'USD'), 29);
  assert.equal(parseAmount('-1234.567', 'KWD'), -1234567);
  assert.equal(amountInput(-1234567, 'KWD'), '-1234.567');
  assert.equal(parseAmount('123', 'JPY'), 123);
  assert.throws(() => parseAmount('1.01', 'JPY'), /decimal/);
  assert.throws(() => parseAmount('1,000', 'USD'), /valid amount/);
  assert.throws(() => parseAmount('9007199254740992', 'USD'), /range/);
});

test('currency conversions use exact decimal rates and round half away from zero', () => {
  assert.equal(convert(29, 'USD', 'USD', '1'), 29);
  assert.equal(convert(1, 'USD', 'USD', '0.5'), 1);
  assert.equal(convert(-1, 'USD', 'USD', '0.5'), -1);
  assert.equal(convert(10000, 'USD', 'JPY', '150.25'), 15025);
  assert.equal(convert(100, 'USD', 'KWD', '0.305'), 305);
  assert.throws(() => convert(100, 'USD', 'JPY', ''), /positive exchange rate/);
  assert.throws(() => convert(100, 'USD', 'JPY', '0'), /greater than zero/);
});

test('invalid dates are rejected without normalizing impossible dates', () => {
  assert.equal(validDate('2026-99-01'), false);
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(monthWindow('2024-02').end, '2024-02-29');
});

test('transfers affect both balances but never income or expense reports', () => {
  const d = fixture(); d.accounts.push(account('euro', { currency: 'EUR', order: 1 }));
  d.transactions.push(transaction('transfer', { kind: 'transfer', categoryId: null, toAccountId: 'euro', transferRate: '0.9' }));
  parseData(d);
  assert.equal(accountBalance(d, d.accounts[0], '2026-12-31'), -10000);
  assert.equal(accountBalance(d, d.accounts[1], '2026-12-31'), 9000);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, undefined, '2026-12-31'), 0);
  assert.equal(aggregate(d, 'income', 'sum', year, 0.2, undefined, '2026-12-31'), 0);
  d.transactions[0].toAccountId = 'cash';
  assert.throws(() => parseData(d), /different destination/);
});

test('foreign transactions require a rate and never inherit the current valuation rate', () => {
  const d = fixture(); d.accounts[0].currency = 'EUR';
  d.rates.push({ id: 'rate', currency: 'EUR', date: '2026-01-01', rate: '1.2' });
  d.transactions.push(transaction('x', { reportingRate: '' }));
  assert.throws(() => parseData(d), /Reporting rate/);
  d.transactions[0].reportingRate = '1.1'; parseData(d);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, undefined, '2026-12-31'), 11000);
  d.rates.push({ id: 'later', currency: 'EUR', date: '2026-06-01', rate: '2' });
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, undefined, '2026-12-31'), 11000);
  assert.equal(netWorth(d, '2026-12-31'), -20000);
});

test('multiple partial refunds reduce spending on receipt dates and cannot exceed expense', () => {
  const d = fixture(); d.transactions = [transaction('purchase'), transaction('r1', { kind: 'refund', amount: 3000, expenseId: 'purchase', date: '2026-02-01' }), transaction('r2', { kind: 'refund', amount: 7000, expenseId: 'purchase', date: '2026-03-01' })];
  parseData(d);
  assert.equal(aggregate(d, 'expense', 'sum', monthWindow('2026-01'), 0.2, undefined, '2026-12-31'), 10000);
  assert.equal(aggregate(d, 'expense', 'sum', monthWindow('2026-02'), 0.2, undefined, '2026-12-31'), -3000);
  assert.equal(accountBalance(d, d.accounts[0], '2026-12-31'), 0);
  d.transactions[2].amount = 7001;
  assert.throws(() => parseData(d), /cannot exceed/);
  d.transactions = d.transactions.slice(1);
  assert.throws(() => parseData(d), /reference an expense/);
});

test('every transaction requires one valid tag, including transfers and adjustments', () => {
  const d = fixture(); d.transactions.push(transaction('one', { tagId: '' }));
  assert.throws(() => parseData(d), /Tag/);
  d.transactions[0].tagId = 'missing'; assert.throws(() => parseData(d), /existing tag/);
  d.transactions[0].tagId = 'general'; d.tags[0].archived = true;
  assert.equal(parseData(d).transactions[0].tagId, 'general');
});

test('arithmetic averages count calendar months and not individual transactions', () => {
  const d = fixture(); d.transactions = [transaction('a', { amount: 5000 }), transaction('b', { amount: 5000 }), transaction('c', { amount: 20000, date: '2026-03-10' })];
  const period = { start: '2026-01-01', end: '2026-03-31' };
  assert.equal(aggregate(d, 'expense', 'sum', period, 0.2, undefined, '2026-03-31'), 30000);
  assert.equal(aggregate(d, 'expense', 'average', period, 0.2, undefined, '2026-03-31'), 10000);
  const custom = { start: '2026-01-15', end: '2026-03-10' };
  assert.equal(aggregate(d, 'expense', 'average', custom, 0.2, undefined, '2026-03-31'), 6667);
});

test('EMA uses earlier monthly history, zero gaps, alpha and selected endpoint', () => {
  const d = fixture(); d.transactions = [transaction('jan'), transaction('mar', { amount: 20000, date: '2026-03-10' })];
  assert.equal(aggregate(d, 'expense', 'ema', monthWindow('2026-01'), 0.2, undefined, '2026-03-31'), 10000);
  assert.equal(aggregate(d, 'expense', 'ema', monthWindow('2026-02'), 0.2, undefined, '2026-03-31'), 8000);
  const monthly = aggregate(d, 'expense', 'ema', monthWindow('2026-03'), 0.2, undefined, '2026-03-31');
  assert.equal(monthly, 10400); assert.equal(monthly * 12, 124800);
  assert.equal(aggregate(d, 'expense', 'ema', monthWindow('2026-03'), 1, undefined, '2026-03-31'), 20000);
  assert.throws(() => aggregate(d, 'expense', 'ema', year, 0, undefined, '2026-03-31'), /alpha/);
});

test('partial current months use actual totals only and no future transactions', () => {
  const d = fixture(); d.transactions = [transaction('jan'), transaction('march', { amount: 20000, date: '2026-03-10' }), transaction('future', { amount: 99900, date: '2026-03-25' })];
  assert.equal(aggregate(d, 'expense', 'ema', monthWindow('2026-03'), 0.2, undefined, '2026-03-15'), 10400);
});

test('tag and category EMAs share the report origin when activity starts in different months', () => {
  const d = fixture(); d.tags.push({ id: 'later', name: 'Later', archived: false });
  d.transactions = [transaction('jan'), transaction('mar', { tagId: 'later', categoryId: 'expense-1', amount: 20000, date: '2026-03-10' })];
  const period = monthWindow('2026-03');
  const overall = aggregate(d, 'expense', 'ema', period, 0.2, undefined, '2026-03-31');
  const byTag = d.tags.reduce((sum, tag) => sum + aggregate(d, 'expense', 'ema', period, 0.2, { tagId: tag.id }, '2026-03-31'), 0);
  assert.equal(overall, 10400); assert.equal(byTag, overall);
  assert.equal(aggregate(d, 'expense', 'ema', period, 0.2, { categoryId: 'expense-1' }, '2026-03-31'), 4000);
});

test('current rate chooses the latest entered transaction rate on the same effective day', () => {
  const d = fixture(); d.accounts[0].currency = 'EUR';
  d.transactions = [transaction('first', { reportingRate: '1.1' }), transaction('last', { reportingRate: '1.2' })];
  assert.equal(valuationRate(d, 'EUR', '2026-01-10'), '1.2');
  d.rates.push({ id: 'override', currency: 'EUR', date: '2026-01-10', rate: '1.3' });
  assert.equal(valuationRate(d, 'EUR', '2026-01-10'), '1.3');
});

test('category drill-down includes subcategories and tag reports use the same calculations', () => {
  const d = fixture(); d.categories.push({ id: 'sub', name: 'Lunch', kind: 'expense', parentId: 'expense-0', archived: false });
  d.tags.push({ id: 'trip', name: 'Trip', archived: false });
  d.transactions = [transaction('a', { categoryId: 'sub', tagId: 'trip' }), transaction('b', { categoryId: 'expense-1' })];
  parseData(d);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, { categoryId: 'expense-0' }, '2026-12-31'), 10000);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, { tagId: 'trip' }, '2026-12-31'), 10000);
});

test('custom periods move by their inclusive length without gaps or overlap', () => {
  const p = { start: '2024-02-28', end: '2024-03-01' };
  assert.deepEqual(shiftPeriod(p, 'custom', 1), { start: '2024-03-02', end: '2024-03-04' });
  assert.deepEqual(shiftPeriod(p, 'custom', -1), { start: '2024-02-25', end: '2024-02-27' });
  assert.deepEqual(shiftPeriod(monthWindow('2026-12'), 'monthly', 1), monthWindow('2027-01'));
});

test('asset valuations supersede old balances at end of day but do not become income', () => {
  const d = fixture(); d.accounts[0].kind = 'asset'; d.accounts[0].openingBalance = 100000;
  d.transactions = [transaction('before', { amount: 10000 }), transaction('after', { amount: 5000, date: '2026-03-01' })];
  d.valuations.push({ id: 'v', accountId: 'cash', date: '2026-02-01', amount: 200000 }); parseData(d);
  assert.equal(accountBalance(d, d.accounts[0], '2026-01-31'), 90000);
  assert.equal(accountBalance(d, d.accounts[0], '2026-03-31'), 195000);
  assert.equal(aggregate(d, 'income', 'sum', year, 0.2, undefined, '2026-12-31'), 0);
});

test('adjustments correct balances without being income or expenses', () => {
  const d = fixture(); d.transactions = [transaction('adjust', { kind: 'adjustment', categoryId: null, amount: -200 })]; parseData(d);
  assert.equal(accountBalance(d, d.accounts[0], '2026-12-31'), -200);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, undefined, '2026-12-31'), 0);
});

test('credit statement debt and transfer repayments avoid expense double-counting', () => {
  const d = fixture(); d.accounts.push(account('card', { kind: 'credit', creditLimit: 100000, statementDay: 31, dueDay: 15, order: 1 }));
  d.transactions = [transaction('spend', { accountId: 'card', date: '2026-02-10', amount: 10000 }), transaction('pay', { kind: 'transfer', categoryId: null, toAccountId: 'card', transferRate: '1', amount: 4000, date: '2026-03-01' })]; parseData(d);
  assert.deepEqual(cardStatement(d, d.accounts[1], '2026-03-10'), { close: '2026-02-28', due: '2026-03-15', owed: 10000, remaining: 6000 });
  assert.equal(netWorth(d, '2026-03-10'), -10000);
  assert.equal(aggregate(d, 'expense', 'sum', year, 0.2, undefined, '2026-03-10'), 10000);
});

test('historical net worth uses dated rates and missing rates fail explicitly', () => {
  const d = fixture(); d.accounts[0].currency = 'EUR'; d.accounts[0].openingBalance = 10000;
  assert.throws(() => netWorth(d, '2026-02-01'), /Missing EUR/);
  d.rates = [{ id: 'r1', currency: 'EUR', rate: '1.1', date: '2026-01-01' }, { id: 'r2', currency: 'EUR', rate: '1.2', date: '2026-03-01' }];
  assert.equal(netWorth(d, '2026-02-01'), 11000); assert.equal(netWorth(d, '2026-04-01'), 12000);
  assert.equal(valuationRate(d, 'USD'), '1');
});

test('JSON round trip preserves complete financial data and detects first real record conflict', () => {
  const d = fixture(); d.transactions.push(transaction('a')); const imported = parseData(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(imported, d); assert.equal(firstConflict(d, imported), null);
  imported.transactions[0].note = 'changed'; imported.transactions[0].amount = 9000;
  const warning = firstConflict(d, imported);
  assert.match(warning, /transactions \/ a/); assert.match(warning, /amount: 10000 -> 9000/); assert.match(warning, /note: "" -> "changed"/);
  assert.equal(d.transactions[0].note, '');
});

test('invalid import does not mutate original data and rejects schema, duplicates and relationships', () => {
  const d = fixture(); d.transactions.push(transaction('a')); const before = JSON.stringify(d);
  const invalid = structuredClone(d); invalid.transactions.push({ ...invalid.transactions[0] });
  assert.throws(() => parseData(invalid), /Duplicate/);
  assert.throws(() => parseData({ ...d, schemaVersion: 1 }), /schema version/);
  assert.throws(() => parseData({ ...d, extra: true }), /Unknown field/);
  invalid.transactions = [transaction('a', { accountId: 'missing' })]; assert.throws(() => parseData(invalid), /Missing account/);
  invalid.transactions = [transaction('a', { extra: 'unsupported' })]; assert.throws(() => parseData(invalid), /Unknown field/);
  assert.equal(JSON.stringify(d), before);
});
