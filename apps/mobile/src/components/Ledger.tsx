import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { amountInput, convert, ensure, money, parseAmount, today, transactionKinds, uid } from '../core/model';
import type { Transaction } from '../core/model';
import { aggregate, categoryContains, monthWindow, shiftMonth } from '../core/reports';
import type { Period } from '../core/reports';
import { message, useApp } from '../state/AppState';
import { Button, Card, Choice, ErrorText, Field, Label, Row, Sheet, useAction } from './ui';

export function MonthControl({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return <Row><Button title="Previous month" small onPress={() => onChange(shiftMonth(month, -1))} /><Label bold>{month}</Label><Button title="Next month" small onPress={() => onChange(shiftMonth(month, 1))} /></Row>;
}
function TransactionForm({ existing, initialAccount, onClose }: { existing?: Transaction; initialAccount?: string; onClose: () => void }) {
  const { data, update, busy } = useApp();
  const d = data!;
  const [kind, setKind] = useState(existing?.kind ?? 'expense');
  const [accountId, setAccount] = useState(existing?.accountId ?? initialAccount ?? d.accounts[0]?.id ?? '');
  const [toAccountId, setDestination] = useState(existing?.toAccountId ?? '');
  const account = d.accounts.find(a => a.id === accountId);
  const destination = d.accounts.find(a => a.id === toAccountId);
  const [amount, setAmount] = useState(existing && account ? amountInput(existing.amount, account.currency) : '');
  const [date, setDate] = useState(existing?.date ?? today());
  const [note, setNote] = useState(existing?.note ?? '');
  const [tagId, setTag] = useState(existing?.tagId ?? d.tags.find(t => !t.archived)?.id ?? '');
  const [categoryId, setCategory] = useState(existing?.categoryId ?? '');
  const [reportingRate, setReportingRate] = useState(existing?.reportingRate ?? '');
  const [transferRate, setTransferRate] = useState(existing?.transferRate ?? '');
  const [expenseId, setExpense] = useState(existing?.expenseId ?? '');
  const [deleting, setDeleting] = useState(false);
  const action = useAction();
  const original = d.transactions.find(t => t.id === expenseId);
  const categories = d.categories.filter(c => c.kind === (kind === 'income' ? 'income' : 'expense') && (!c.archived || c.id === existing?.categoryId));
  let received = '';
  if (kind === 'transfer' && account && destination && amount) {
    try { received = money(convert(parseAmount(amount, account.currency), account.currency, destination.currency, account.currency === destination.currency ? '1' : transferRate), destination.currency); }
    catch (e) { received = message(e); }
  }
  async function save() {
    ensure(account, 'Create or choose an account first.');
    const record: Transaction = {
      id: existing?.id ?? uid(), kind, accountId, toAccountId: kind === 'transfer' ? toAccountId : null,
      categoryId: kind === 'refund' ? original?.categoryId ?? null : kind === 'income' || kind === 'expense' ? categoryId : null,
      tagId, amount: parseAmount(amount, account.currency), date, note,
      reportingRate: account.currency === d.reportingCurrency ? '1' : reportingRate.trim(),
      transferRate: kind === 'transfer' ? (account.currency === destination?.currency ? '1' : transferRate.trim()) : null,
      expenseId: kind === 'refund' ? expenseId : null,
    };
    await update(current => ({ ...current, transactions: existing ? current.transactions.map(t => t.id === existing.id ? record : t) : [...current.transactions, record] }));
    onClose();
  }
  return <>
    {!d.accounts.length && <ErrorText error="Add an account in the Accounts tab before recording transactions." />}
    <Choice label="Transaction type" value={kind} options={transactionKinds.map(k => ({ value: k, label: k.charAt(0).toUpperCase() + k.slice(1) }))} onChange={value => { const next = transactionKinds.find(k => k === value); if (next) { setKind(next); setCategory(''); setExpense(''); } }} />
    <Choice label="Account" value={accountId} options={d.accounts.map(a => ({ value: a.id, label: `${a.name} (${a.currency})` }))} onChange={id => { setAccount(id); setReportingRate(''); setTransferRate(''); setExpense(''); }} />
    {kind === 'refund' && <Choice label="Original expense" value={expenseId} options={d.transactions.filter(t => t.kind === 'expense' && t.accountId === accountId).map(t => ({ value: t.id, label: `${t.date} | ${money(t.amount, account!.currency)} | ${t.note || d.categories.find(c => c.id === t.categoryId)?.name}` }))} onChange={id => { setExpense(id); const expense = d.transactions.find(t => t.id === id); if (expense) setTag(expense.tagId); }} />}
    <Field label={`${kind === 'adjustment' ? 'Adjustment (+ adds, - subtracts)' : 'Amount'} (${account?.currency ?? 'choose account'})`} value={amount} onChangeText={setAmount} keyboardType={kind === 'adjustment' ? 'numbers-and-punctuation' : 'decimal-pad'} />
    <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCapitalize="none" />
    {(kind === 'income' || kind === 'expense') && <Choice label="Category / subcategory" value={categoryId} options={categories.map(c => ({ value: c.id, label: c.parentId ? `${d.categories.find(p => p.id === c.parentId)?.name} / ${c.name}` : c.name }))} onChange={setCategory} />}
    <Choice label="Tag (required)" value={tagId} options={d.tags.filter(t => !t.archived || t.id === existing?.tagId).map(t => ({ value: t.id, label: t.name }))} onChange={setTag} />
    {account && account.currency !== d.reportingCurrency && <Field label={`Exchange rate: 1 ${account.currency} = ? ${d.reportingCurrency} (enter every transaction)`} value={reportingRate} onChangeText={setReportingRate} keyboardType="decimal-pad" />}
    {kind === 'transfer' && <><Choice label="Destination account" value={toAccountId} options={d.accounts.filter(a => a.id !== accountId).map(a => ({ value: a.id, label: `${a.name} (${a.currency})` }))} onChange={id => { setDestination(id); setTransferRate(''); }} />{account && destination && account.currency !== destination.currency && <Field label={`Transfer rate: 1 ${account.currency} = ? ${destination.currency}`} value={transferRate} onChangeText={setTransferRate} keyboardType="decimal-pad" />}{received !== '' && <Label muted>Destination amount: {received}</Label>}</>}
    <Field label="Note" value={note} onChangeText={setNote} multiline />
    <ErrorText error={action.error} />
    <Button title={action.pending ? 'Saving...' : 'Save transaction'} disabled={busy || action.pending} onPress={() => { void action.run(save); }} />
    {existing && <Button title="Delete transaction" danger disabled={busy || action.pending} onPress={() => setDeleting(true)} />}
    {deleting && <Card><Label>Delete this transaction? Its balance effects will be removed. An expense with linked refunds cannot be deleted until its refunds are removed.</Label><Row><Button title="Cancel deletion" onPress={() => setDeleting(false)} /><Button title="Confirm delete" danger disabled={busy || action.pending} onPress={() => { void action.run(async () => { await update(current => ({ ...current, transactions: current.transactions.filter(t => t.id !== existing?.id) })); onClose(); }); }} /></Row></Card>}
  </>;
}
export function Ledger({ accountId, categoryId, period: fixedPeriod, readOnly = false }: { accountId?: string; categoryId?: string; period?: Period; readOnly?: boolean }) {
  const { data, colors, preferences } = useApp();
  const d = data!;
  const [month, setMonth] = useState(today().slice(0, 7));
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const period = fixedPeriod ?? monthWindow(month);
  const rows = d.transactions.filter(t => t.date >= period.start && t.date <= period.end && (!accountId || t.accountId === accountId || t.toAccountId === accountId) && (!categoryId || categoryContains(d, categoryId, t.categoryId))).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const scoped = accountId ? { ...d, transactions: d.transactions.filter(t => t.accountId === accountId) } : d;
  const scope = categoryId ? { categoryId } : undefined;
  return <>
    {!fixedPeriod && <MonthControl month={month} onChange={setMonth} />}
    <Card><Row><View><Label muted>Income</Label><Label bold color={colors.income}>{money(aggregate(scoped, 'income', 'sum', period, preferences.alpha, scope), d.reportingCurrency)}</Label></View><View><Label muted>Expenses (net refunds)</Label><Label bold color={colors.expense}>{money(aggregate(scoped, 'expense', 'sum', period, preferences.alpha, scope), d.reportingCurrency)}</Label></View></Row></Card>
    {!readOnly && <Button title="Add transaction" onPress={() => setEditing('new')} />}
    {!rows.length && <Card><Label muted>No transactions in this period.</Label></Card>}
    {rows.map((t, i) => {
      const account = d.accounts.find(a => a.id === t.accountId)!;
      const destination = d.accounts.find(a => a.id === t.toAccountId);
      return <View key={t.id} style={{ gap: 8 }}>{(i === 0 || rows[i - 1].date !== t.date) && <Label bold muted>{t.date}</Label>}<Pressable accessibilityRole="button" accessibilityLabel={`Edit ${t.kind} ${money(t.amount, account.currency)}`} onPress={() => setEditing(t)}><Card><Row><Label bold>{d.categories.find(c => c.id === t.categoryId)?.name ?? t.kind}</Label><Label bold color={t.kind === 'expense' ? colors.expense : t.kind === 'income' || t.kind === 'refund' ? colors.income : colors.text}>{money(t.amount, account.currency)}</Label></Row><Label muted>{account.name}{destination ? ` -> ${destination.name}` : ''} | {d.tags.find(tag => tag.id === t.tagId)?.name} | {t.kind}</Label>{t.note !== '' && <Label>{t.note}</Label>}</Card></Pressable></View>;
    })}
    <Sheet title={editing === 'new' ? 'New transaction' : 'Edit transaction'} visible={editing !== null} onClose={() => setEditing(null)}>{editing && <TransactionForm key={editing === 'new' ? 'new' : editing.id} existing={editing === 'new' ? undefined : editing} initialAccount={accountId} onClose={() => setEditing(null)} />}</Sheet>
  </>;
}
