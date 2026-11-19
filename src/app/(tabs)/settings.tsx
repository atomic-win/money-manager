import React, { useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { currencies, ensure, firstConflict, parseData, today, uid } from '../../core/model';
import type { FinancialData } from '../../core/model';
import { useApp } from '../../state/AppState';
import { Button, Card, Choice, ErrorText, Field, Label, Row, Screen, Sheet, useAction } from '../../components/ui';
import { Taxonomy } from '../../components/Taxonomy';

export default function SettingsScreen() {
  const { data, preferences, update, replace, setPreferences, setLock, busy } = useApp();
  const d = data!;
  const [alpha, setAlpha] = useState(String(preferences.alpha));
  const [rateCurrency, setRateCurrency] = useState('');
  const [rate, setRate] = useState('');
  const [date, setDate] = useState(today());
  const [imported, setImported] = useState<FinancialData | null>(null);
  const [formatVisible, setFormatVisible] = useState(false);
  const [success, setSuccess] = useState('');
  const action = useAction();
  async function exportFile() {
    ensure(await Sharing.isAvailableAsync(), 'Android sharing is unavailable on this device.');
    const file = new File(Paths.cache, `money-manager-${today()}-${Date.now()}.json`);
    try { await file.write(JSON.stringify(d, null, 2)); await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save or share Money Manager JSON' }); setSuccess('Export opened in Android sharing. Save it to your chosen destination.'); }
    catch (error) { if (file.exists) file.delete(); throw error; }
    // Keep successful exports in app cache: a receiving Android app may still be reading.
  }
  async function importFile() {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const file = new File(result.assets[0].uri);
    try { const parsed = parseData(JSON.parse(await file.text())); setImported(parsed); }
    finally { if (file.uri.startsWith(Paths.cache.uri) && file.exists) file.delete(); }
  }
  const conflict = imported ? firstConflict(d, imported) : null;
  return <Screen title="Settings"><Card><Label bold>Reporting currency: {d.reportingCurrency}</Label><Label muted>Fixed after setup. Account currencies may differ. All financial data stays on this phone unless you export it.</Label><Choice label="Appearance" value={preferences.theme} options={[{ value: 'system', label: 'Follow device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} onChange={theme => { if (theme === 'system' || theme === 'light' || theme === 'dark') void action.run(() => setPreferences({ ...preferences, theme })); }} /></Card>
    <Card><Label bold>Report calculations</Label><Field label="EMA alpha (greater than 0, up to 1; max 6 decimals)" value={alpha} onChangeText={setAlpha} keyboardType="decimal-pad" /><Button title="Save EMA setting" disabled={action.pending} onPress={() => { void action.run(async () => { ensure(/^0?\.\d{1,6}$|^1(\.0{1,6})?$/.test(alpha), 'Enter alpha above 0 and up to 1, with at most 6 decimal places.'); await setPreferences({ ...preferences, alpha: Number(alpha) }); setSuccess('EMA setting saved.'); }); }} /><Label muted>EMA uses monthly totals and all earlier history. Annualized display multiplies the same result by 12.</Label></Card>
    <Card><Label bold>App lock</Label><Label muted>{preferences.lock ? 'Enabled' : 'Disabled'} | Biometrics with device PIN/password fallback.</Label><Button title={preferences.lock ? 'Disable app lock' : 'Enable app lock'} disabled={action.pending} onPress={() => { void action.run(() => setLock(!preferences.lock)); }} /></Card>
    <Card><Label bold>JSON export / import</Label><Row><Button title="Export all data" disabled={action.pending} onPress={() => { void action.run(exportFile); }} /><Button title="Import JSON" disabled={busy || action.pending} onPress={() => { void action.run(importFile); }} /></Row><Button title="JSON format details" small onPress={() => setFormatVisible(true)} /><Label muted>Imports replace all financial records after warning and confirmation. There is no merge mode.</Label></Card>
    <ErrorText error={action.error} />{success !== '' && <Label>{success}</Label>}
    <Card><Label bold>Current balance exchange rates</Label><Label muted>Rate updates change balance valuations, not saved transaction amounts. New transactions still require their own rate.</Label><Choice label="Currency" value={rateCurrency} options={currencies.filter(c => c !== d.reportingCurrency).map(c => ({ value: c, label: c }))} onChange={setRateCurrency} /><Field label="Effective date (YYYY-MM-DD)" value={date} onChangeText={setDate} /><Field label={`1 ${rateCurrency || 'currency'} = ? ${d.reportingCurrency}`} value={rate} onChangeText={setRate} keyboardType="decimal-pad" /><Button title="Save valuation rate" disabled={busy || action.pending} onPress={() => { void action.run(async () => { const item = { id: d.rates.find(r => r.currency === rateCurrency && r.date === date)?.id ?? uid(), currency: rateCurrency, date, rate: rate.trim() }; await update(current => ({ ...current, rates: [...current.rates.filter(r => !(r.currency === rateCurrency && r.date === date)), item] })); setRate(''); setSuccess('Valuation rate saved.'); }); }} />{[...d.rates].sort((a, b) => b.date.localeCompare(a.date)).map(r => <Row key={r.id}><Label>{r.date}: 1 {r.currency} = {r.rate} {d.reportingCurrency}</Label><Button title="Edit rate" small onPress={() => { setRateCurrency(r.currency); setDate(r.date); setRate(r.rate); }} /></Row>)}</Card>
    <Taxonomy type="tags" /><Taxonomy type="categories" />
    <Sheet title="Replace all financial data?" visible={imported !== null} onClose={() => setImported(null)}>{imported && <><Card><Label bold>Warning: existing financial records will be replaced.</Label><Label>This is not a merge. All groups, account memberships and ordering, accounts, transactions, categories, tags, exchange rates, and asset valuations will be replaced by this file. Your appearance and device-lock settings stay on this device.</Label><Label>Incoming: {imported.groups.length} groups, {imported.accounts.length} accounts, {imported.transactions.length} transactions | Reporting currency: {imported.reportingCurrency}</Label></Card><Card><Label bold>{conflict ? 'First conflict (existing -> imported)' : 'No conflicting matching records found'}</Label><Label>{conflict ?? 'Confirmation is still required: records absent from the file will be removed.'}</Label></Card><ErrorText error={action.error} /><Button title="Cancel - keep existing data" onPress={() => setImported(null)} /><Button title="Confirm: replace ALL financial data" danger disabled={busy || action.pending} onPress={() => { void action.run(async () => { await replace(imported); setImported(null); setSuccess('Financial data replaced successfully.'); }); }} /></>}</Sheet>
    <Sheet title="JSON format version 2" visible={formatVisible} onClose={() => setFormatVisible(false)}>
      <Label>Export an existing setup to obtain a complete example. The root contains schemaVersion (2), reportingCurrency, and arrays named groups, accounts, categories, tags, transactions, rates, valuations. Older formats are not supported or migrated.</Label>
      <Label>Groups contain id, name, and order. Names must be unique ignoring case and surrounding spaces. Each account requires a groupId and an order within that group. Group order and account order within each group must contain all positions from zero exactly once. Order fields, not JSON array positions, determine display order.</Label>
      <Label>Amounts are integer minor units of each account currency (100 = 1.00 for a 2-decimal currency). Dates use YYYY-MM-DD. Rates are positive decimal strings: one source currency unit equals rate destination units. IDs must be unique within each collection. Relationships use the exported IDs.</Label>
      <Label>Transactions include kind, accountId, toAccountId, categoryId, tagId, amount, date, note, reportingRate, transferRate, expenseId. Unused relationship fields are null. Each transaction requires exactly one existing tag. Transfers and adjustments have no spending category. Refunds reference their expense and category.</Label>
      <Label>Accounts include their type, currency, opening balance/date, and credit-card limit, statement day, and due day. Categories include their income/expense type, parentId, and archived flag. Tags contain name and archived flag. Valuations contain accountId, date, amount. Rates contain currency, date, rate.</Label>
      <Label>Unsupported schema versions, duplicate IDs, invalid orders, missing relationships, and invalid amounts/rates are rejected before any financial data is changed.</Label>
    </Sheet>
  </Screen>;
}
