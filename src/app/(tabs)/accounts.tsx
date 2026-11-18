import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { accountKinds, amountInput, currencies, ensure, money, parseAmount, today, uid } from '../../core/model';
import type { Account } from '../../core/model';
import { accountBalance, cardStatement, netWorth } from '../../core/reports';
import { message, useApp } from '../../state/AppState';
import { Button, Card, Choice, ErrorText, Field, Label, Row, Screen, Sheet, useAction } from '../../components/ui';
import { Ledger } from '../../components/Ledger';

function AccountForm({ existing, onClose }: { existing?: Account; onClose: () => void }) {
  const { data, update, busy } = useApp();
  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState(existing?.kind ?? 'bank');
  const [currency, setCurrency] = useState(existing?.currency ?? data!.reportingCurrency);
  const [opening, setOpening] = useState(existing ? amountInput(existing.openingBalance, existing.currency) : '0');
  const [openedOn, setOpenedOn] = useState(existing?.openedOn ?? today());
  const [limit, setLimit] = useState(existing ? amountInput(existing.creditLimit, existing.currency) : '0');
  const [statementDay, setStatementDay] = useState(String(existing?.statementDay ?? 25));
  const [dueDay, setDueDay] = useState(String(existing?.dueDay ?? 15));
  const action = useAction();
  return <><Field label="Account name" value={name} onChangeText={setName} />{existing ? <Label muted>{kind} | {currency} (type and currency are fixed)</Label> : <><Choice label="Type" value={kind} options={accountKinds.map(k => ({ value: k, label: k === 'credit' ? 'Credit card' : k === 'asset' ? 'Investment / other asset' : k }))} onChange={value => { const next = accountKinds.find(k => k === value); if (next) setKind(next); }} /><Choice label="Currency" value={currency} options={currencies.map(c => ({ value: c, label: c }))} onChange={setCurrency} /></>}
    <Field label={`Opening balance (${currency})${kind === 'credit' ? ' - enter debt as a negative amount' : ''}`} value={opening} onChangeText={setOpening} keyboardType="numbers-and-punctuation" />
    <Field label="Opening date (YYYY-MM-DD)" value={openedOn} onChangeText={setOpenedOn} />
    {kind === 'credit' && <><Field label={`Credit limit (${currency})`} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" /><Field label="Statement closing day (1-31)" value={statementDay} onChangeText={setStatementDay} keyboardType="number-pad" /><Field label="Payment due day (1-31)" value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" /><Label muted>Days past month-end use the last day. Payment is due on the first configured due day after statement close.</Label></>}
    <ErrorText error={action.error} /><Button title="Save account" disabled={busy || action.pending} onPress={() => { void action.run(async () => {
      ensure(name.trim(), 'Enter an account name.');
      const account: Account = { id: existing?.id ?? uid(), name: name.trim(), kind, currency, openingBalance: parseAmount(opening, currency), openedOn, creditLimit: parseAmount(limit, currency), statementDay: Number(statementDay), dueDay: Number(dueDay) };
      await update(d => ({ ...d, accounts: existing ? d.accounts.map(a => a.id === existing.id ? account : a) : [...d.accounts, account] })); onClose();
    }); }} /></>;
}
function AssetValuations({ account }: { account: Account }) {
  const { data, update, busy } = useApp();
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState('');
  const action = useAction();
  return <Card><Label bold>Manual asset valuation</Label><Label muted>Set its total end-of-day value. This replaces earlier balance calculations through that date, not income.</Label><Field label="Valuation date (YYYY-MM-DD)" value={date} onChangeText={setDate} /><Field label={`Total asset value (${account.currency})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" /><ErrorText error={action.error} /><Button title="Save valuation" disabled={busy || action.pending} onPress={() => { void action.run(async () => { const value = { id: data!.valuations.find(v => v.accountId === account.id && v.date === date)?.id ?? uid(), accountId: account.id, date, amount: parseAmount(amount, account.currency) }; await update(d => ({ ...d, valuations: [...d.valuations.filter(v => !(v.accountId === account.id && v.date === date)), value] })); setAmount(''); }); }} />{data!.valuations.filter(v => v.accountId === account.id).sort((a, b) => b.date.localeCompare(a.date)).map(v => <Row key={v.id}><Label>{v.date}: {money(v.amount, account.currency)}</Label><Button title="Edit value" small onPress={() => { setDate(v.date); setAmount(amountInput(v.amount, account.currency)); }} /></Row>)}</Card>;
}
export default function AccountsScreen() {
  const { data, colors } = useApp();
  const d = data!;
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const account = d.accounts.find(a => a.id === selectedId);
  let worth: string;
  try { worth = money(netWorth(d), d.reportingCurrency); } catch (e) { worth = message(e); }
  const statement = account?.kind === 'credit' ? cardStatement(d, account) : null;
  return <Screen title="Accounts" action={<Button title="Add account" small onPress={() => setEditing('new')} />}><Card><Label muted>Net worth today</Label><Label bold size={22}>{worth}</Label></Card>
    {!d.accounts.length && <Label muted>Add your first cash, bank, credit-card, wallet, or asset account.</Label>}
    {d.accounts.map(a => <Pressable key={a.id} accessibilityRole="button" onPress={() => setSelectedId(a.id)}><Card><Row><Label bold>{a.name}</Label><Label bold color={accountBalance(d, a) < 0 ? colors.expense : colors.text}>{money(accountBalance(d, a), a.currency)}</Label></Row><Label muted>{a.kind} | {a.currency}</Label></Card></Pressable>)}
    <Sheet title={account?.name ?? 'Account'} visible={!!account} onClose={() => setSelectedId(null)}>{account && <><Row><Label bold size={20}>{money(accountBalance(d, account), account.currency)}</Label><Button title="Edit account" onPress={() => setEditing(account)} /></Row>{statement && <Card><Label bold>Credit card</Label><Label>Limit: {money(account.creditLimit, account.currency)} | Available: {money(account.creditLimit + Math.min(0, accountBalance(d, account)), account.currency)}</Label><Label>Latest statement closed: {statement.close}</Label><Label>Statement amount owed: {money(statement.owed, account.currency)}</Label><Label color={colors.expense}>Remaining: {money(statement.remaining, account.currency)} | Due: {statement.due}</Label><Label muted>Based on recorded transactions. Verify against your card statement.</Label></Card>}{account.kind === 'asset' && <AssetValuations account={account} />}<Ledger accountId={account.id} /></>}</Sheet>
    <Sheet title={editing === 'new' ? 'New account' : 'Edit account'} visible={editing !== null} onClose={() => setEditing(null)}>{editing && <AccountForm key={editing === 'new' ? 'new' : editing.id} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}</Sheet>
  </Screen>;
}
