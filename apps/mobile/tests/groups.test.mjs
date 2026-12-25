import test from 'node:test';
import assert from 'node:assert/strict';
import { createData, firstConflict, parseData } from '../src/core/model.ts';
import { deleteGroup, dragPlacement, groupAccounts, groupBalance, orderedGroups, reorderAccounts, reorderGroups, saveAccount, saveGroup } from '../src/core/groups.ts';
import { aggregate, netWorth } from '../src/core/reports.ts';

const account = (id, groupId = 'general', overrides = {}) => ({ id, name: id, groupId, order: 0, kind: 'bank', currency: 'USD', openingBalance: 10000, openedOn: '2026-01-01', creditLimit: 0, statementDay: 25, dueDay: 15, ...overrides });
function fixture() {
  let d = saveGroup(createData('USD'), 'travel', 'Travel');
  d = saveAccount(d, account('bank'));
  d = saveAccount(d, account('cash'));
  return saveAccount(d, account('wallet', 'travel'));
}
const ids = items => items.map(item => item.id);

test('new setup has ordinary General group and saving requires an explicit existing group', () => {
  const d = createData('USD');
  assert.deepEqual(d.groups, [{ id: 'general', name: 'General', order: 0 }]);
  assert.throws(() => saveAccount(d, account('bank', '')), /Choose a group/);
  assert.throws(() => saveAccount(d, account('bank', 'missing')), /Choose a group/);
  const renamed = saveGroup(d, 'general', '  Personal  ');
  assert.equal(renamed.groups[0].name, 'Personal');
  const empty = deleteGroup(renamed, 'general');
  assert.deepEqual(parseData(empty).groups, []);
  assert.throws(() => saveAccount(empty, account('bank')), /Choose a group/);
});

test('group management trims names, rejects duplicates, appends and only deletes empty groups', () => {
  const d = fixture(); const original = JSON.stringify(d);
  assert.throws(() => saveGroup(d, 'new', ' travel '), /already exists/);
  assert.throws(() => saveGroup(d, 'general', 'TRAVEL'), /already exists/);
  assert.throws(() => saveGroup(d, 'new', '  '), /name/);
  assert.throws(() => deleteGroup(d, 'general'), /Move all accounts/);
  let next = saveGroup(d, 'empty', 'Empty');
  assert.deepEqual(ids(orderedGroups(next)), ['general', 'travel', 'empty']);
  next = reorderGroups(next, ['empty', 'general', 'travel']);
  next = deleteGroup(next, 'empty');
  assert.deepEqual(orderedGroups(next).map(g => g.order), [0, 1]);
  parseData(next); assert.equal(JSON.stringify(d), original);
});

test('editing preserves position, moving appends and compacts old order without changing financial records', () => {
  const d = fixture(); const original = structuredClone(d);
  let next = saveAccount(d, { ...d.accounts[0], name: 'Renamed' });
  assert.deepEqual(ids(groupAccounts(next, 'general')), ['bank', 'cash']);
  next = saveAccount(next, { ...next.accounts[0], groupId: 'travel' });
  assert.deepEqual(ids(groupAccounts(next, 'general')), ['cash']);
  assert.deepEqual(ids(groupAccounts(next, 'travel')), ['wallet', 'bank']);
  assert.equal(groupAccounts(next, 'general')[0].order, 0);
  assert.equal(groupAccounts(next, 'travel')[1].order, 1);
  next = saveAccount(next, account('new', 'travel'));
  assert.deepEqual(ids(groupAccounts(next, 'travel')), ['wallet', 'bank', 'new']);
  assert.deepEqual(next.transactions, original.transactions);
  assert.equal(next.accounts.find(a => a.id === 'bank').openingBalance, original.accounts[0].openingBalance);
  assert.deepEqual(d, original); parseData(next);
});

test('both ordering levels persist through serialization without cross-group account movement', () => {
  let d = fixture();
  d = reorderGroups(d, ['travel', 'general']);
  d = reorderAccounts(d, 'general', ['cash', 'bank']);
  const restored = parseData(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(ids(orderedGroups(restored)), ['travel', 'general']);
  assert.deepEqual(ids(groupAccounts(restored, 'general')), ['cash', 'bank']);
  assert.deepEqual(ids(groupAccounts(restored, 'travel')), ['wallet']);
  assert.throws(() => reorderAccounts(d, 'general', ['wallet', 'bank']), /list changed/);
  assert.throws(() => reorderGroups(d, ['general', 'general']), /list changed/);
  assert.throws(() => reorderAccounts(d, 'general', ['cash']), /list changed/);
  assert.throws(() => reorderGroups(d, ['general']), /list changed/);
});

test('version 2 import validates memberships, group names and complete ordering', () => {
  const d = fixture();
  assert.throws(() => parseData({ ...d, schemaVersion: 1 }), /Older data is not migrated or erased/);
  for (const change of [
    copy => { delete copy.groups; },
    copy => { copy.accounts[0].groupId = 'missing'; },
    copy => { delete copy.accounts[0].groupId; },
    copy => { copy.groups[1].name = ' GENERAL '; },
    copy => { copy.groups[1].order = 0; },
    copy => { copy.groups[1].order = -1; },
    copy => { copy.groups[1].order = 1.5; },
    copy => { copy.accounts[1].order = 0; },
    copy => { copy.accounts[1].order = 3; },
    copy => { copy.groups.push({ ...copy.groups[0] }); },
  ]) {
    const invalid = structuredClone(d); change(invalid); assert.throws(() => parseData(invalid));
  }
  assert.deepEqual(parseData(d), d);
});

test('first conflict includes changed group names, ordering or account membership', () => {
  const d = fixture();
  assert.match(firstConflict(d, saveGroup(d, 'general', 'Personal')), /groups \/ general\nname: "General" -> "Personal"/);
  assert.match(firstConflict(d, reorderGroups(d, ['travel', 'general'])), /order: 0 -> 1/);
  assert.match(firstConflict(d, reorderAccounts(d, 'general', ['cash', 'bank'])), /accounts \/ bank\norder: 0 -> 1/);
  assert.match(firstConflict(d, saveAccount(d, { ...d.accounts[0], groupId: 'travel' })), /groupId: "general" -> "travel"/);
  assert.equal(firstConflict(d, parseData(JSON.parse(JSON.stringify(d)))), null);
});

test('group totals preserve transfer sources outside a group, liability signs and manual asset valuations', () => {
  let d = fixture();
  d = saveAccount(d, account('euro', 'travel', { currency: 'EUR', openingBalance: 0 }));
  d = saveAccount(d, account('card', 'general', { kind: 'credit', openingBalance: -5000 }));
  d = saveAccount(d, account('asset', 'travel', { kind: 'asset', openingBalance: 0 }));
  d.transactions.push({ id: 'transfer', kind: 'transfer', accountId: 'bank', toAccountId: 'euro', amount: 1000, date: '2026-02-01', categoryId: null, tagId: 'general', note: '', reportingRate: '1', transferRate: '0.5', expenseId: null });
  d.rates.push({ id: 'eur', currency: 'EUR', date: '2026-01-01', rate: '2' });
  d.valuations.push({ id: 'value', accountId: 'asset', date: '2026-01-01', amount: 3000 });
  parseData(d);
  const date = '2026-03-01';
  assert.equal(groupBalance(d, 'general', date), 14000);
  assert.equal(groupBalance(d, 'travel', date), 14000);
  assert.equal(netWorth(d, date), 28000);
  const moved = saveAccount(d, { ...d.accounts.find(a => a.id === 'bank'), groupId: 'travel' });
  assert.equal(netWorth(moved, date), netWorth(d, date));
  assert.equal(groupBalance(moved, 'general', date) + groupBalance(moved, 'travel', date), netWorth(d, date));
  assert.equal(aggregate(moved, 'expense', 'sum', { start: '2026-01-01', end: date }, 0.2, undefined, date), 0);
});

test('empty groups total zero and missing foreign valuation rates remain explicit', () => {
  let d = saveGroup(fixture(), 'empty', 'Empty');
  assert.equal(groupBalance(d, 'empty', '2026-03-01'), 0);
  d = saveAccount(d, account('foreign', 'empty', { currency: 'EUR' }));
  assert.throws(() => groupBalance(d, 'empty', '2026-03-01'), /Missing EUR/);
  assert.equal(groupBalance(d, 'general', '2026-03-01'), 20000);
});

test('drag placement respects variable section heights and clamps within its own list', () => {
  const tops = [0, 130, 800];
  assert.deepEqual(dragPlacement(tops, 0, 129), { target: 0, dy: 129 });
  assert.deepEqual(dragPlacement(tops, 0, 130), { target: 1, dy: 130 });
  assert.deepEqual(dragPlacement(tops, 0, 900), { target: 2, dy: 800 });
  assert.deepEqual(dragPlacement(tops, 2, -670), { target: 1, dy: -670 });
  assert.deepEqual(dragPlacement(tops, 2, -900), { target: 0, dy: -800 });
  assert.deepEqual(dragPlacement(tops, 1, 0), { target: 1, dy: 0 });
  assert.deepEqual(dragPlacement([0], 0, 100), { target: 0, dy: 0 });
});
