import { ensure } from './model.ts';
import type { Account, AccountGroup, FinancialData } from './model.ts';
import { netWorth } from './reports.ts';

export function orderedGroups(data: FinancialData) {
  return [...data.groups].sort((a, b) => a.order - b.order);
}
export function groupAccounts(data: FinancialData, groupId: string) {
  return data.accounts.filter(a => a.groupId === groupId).sort((a, b) => a.order - b.order);
}
export function saveGroup(data: FinancialData, id: string, name: string): FinancialData {
  name = name.trim();
  ensure(name.length > 0, 'Enter a group name.');
  ensure(!data.groups.some(g => g.id !== id && g.name.trim().toLowerCase() === name.toLowerCase()), 'A group with this name already exists.');
  const existing = data.groups.find(g => g.id === id);
  return { ...data, groups: existing ? data.groups.map(g => g.id === id ? { ...g, name } : g) : [...data.groups, { id, name, order: data.groups.length }] };
}
export function deleteGroup(data: FinancialData, id: string): FinancialData {
  ensure(data.groups.some(g => g.id === id), 'Group no longer exists.');
  ensure(!data.accounts.some(a => a.groupId === id), 'Move all accounts to another group before deleting this group.');
  return { ...data, groups: orderedGroups(data).filter(g => g.id !== id).map((g, order) => ({ ...g, order })) };
}
export function saveAccount(data: FinancialData, account: Account): FinancialData {
  ensure(data.groups.some(g => g.id === account.groupId), 'Choose a group for the account.');
  const existing = data.accounts.find(a => a.id === account.id);
  const moved = existing && existing.groupId !== account.groupId;
  const updated = { ...account, order: existing && !moved ? existing.order : groupAccounts(data, account.groupId).length };
  let accounts = existing ? data.accounts.map(a => a.id === account.id ? updated : a) : [...data.accounts, updated];
  if (moved) {
    const remaining = accounts.filter(a => a.groupId === existing.groupId).sort((a, b) => a.order - b.order);
    const positions = new Map(remaining.map((a, index) => [a.id, index]));
    accounts = accounts.map(a => a.groupId === existing.groupId ? { ...a, order: positions.get(a.id)! } : a);
  }
  return { ...data, accounts };
}
function reorder<T extends Account | AccountGroup>(records: T[], ids: string[]): T[] {
  ensure(ids.length === records.length && new Set(ids).size === ids.length && records.every(record => ids.includes(record.id)), 'The list changed while reordering. Please try again.');
  const positions = new Map(ids.map((id, index) => [id, index]));
  return records.map(record => ({ ...record, order: positions.get(record.id)! }));
}
export function reorderGroups(data: FinancialData, ids: string[]): FinancialData { return { ...data, groups: reorder(data.groups, ids) }; }
export function reorderAccounts(data: FinancialData, groupId: string, ids: string[]): FinancialData {
  ensure(data.groups.some(g => g.id === groupId), 'Group no longer exists.');
  const ordered = new Map(reorder(groupAccounts(data, groupId), ids).map(a => [a.id, a]));
  return { ...data, accounts: data.accounts.map(a => ordered.get(a.id) ?? a) };
}
export function groupBalance(data: FinancialData, groupId: string, date?: string) {
  ensure(data.groups.some(g => g.id === groupId), 'Group no longer exists.');
  return netWorth(data, date, groupAccounts(data, groupId));
}

export function dragPlacement(tops: number[], from: number, delta: number) {
  ensure(from >= 0 && from < tops.length, 'Dragged item is missing.');
  const y = Math.max(tops[0], Math.min(tops[tops.length - 1], tops[from] + delta));
  let target = from;
  if (y >= tops[from]) {
    for (let index = from + 1; index < tops.length; index++) if (y >= tops[index]) target = index;
  } else {
    for (let index = from - 1; index >= 0; index--) if (y <= tops[index]) target = index;
  }
  return { target, dy: y - tops[from] };
}
