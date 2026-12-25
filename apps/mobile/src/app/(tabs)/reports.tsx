import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { money, today } from '../../core/model';
import { accountBalance, aggregate, monthWindow, monthsBetween, netWorth, shiftPeriod, validatePeriod } from '../../core/reports';
import type { Period } from '../../core/reports';
import { message, useApp } from '../../state/AppState';
import { Button, Card, Choice, ErrorText, Field, Label, Row, Screen, Sheet } from '../../components/ui';
import { Ledger } from '../../components/Ledger';

type Mode = 'sum' | 'average' | 'ema';
type WindowKind = 'monthly' | 'annual' | 'custom';
export default function ReportsScreen() {
  const { data, colors, preferences } = useApp();
  const d = data!;
  const [view, setView] = useState('expense');
  const [mode, setMode] = useState<Mode>('sum');
  const [windowKind, setWindowKind] = useState<WindowKind>('monthly');
  const [period, setPeriod] = useState<Period>(monthWindow(today().slice(0, 7)));
  const [annualized, setAnnualized] = useState(false);
  const [categoryId, setCategory] = useState<string | null>(null);
  const [navigationError, setNavigationError] = useState<string | null>(null);
  const flow = !['balances', 'networth'].includes(view);
  const isEma = flow && mode === 'ema';
  const factor = isEma && annualized ? 12 : 1;
  function changeWindow(kind: WindowKind) {
    setWindowKind(kind);
    if (kind === 'monthly') setPeriod(monthWindow(today().slice(0, 7)));
    if (kind === 'annual') setPeriod({ start: `${today().slice(0, 4)}-01-01`, end: `${today().slice(0, 4)}-12-31` });
  }
  function changeMode(value: string) {
    const next = (['sum', 'average', 'ema'] as const).find(m => m === value);
    if (!next) return;
    setMode(next);
    if (next === 'ema') { setWindowKind('monthly'); setPeriod(monthWindow(period.end.slice(0, 7))); }
  }
  function navigate(direction: number) {
    try { setNavigationError(null); const next = shiftPeriod(period, isEma ? 'monthly' : windowKind, direction); validatePeriod(next); setPeriod(next); }
    catch (e) { setNavigationError(message(e)); }
  }
  function value(kind: 'income' | 'expense', scope?: { categoryId?: string; tagId?: string }) { return aggregate(d, kind, mode, period, preferences.alpha, scope) * factor; }
  function renderReports() {
    try {
      validatePeriod(period);
      const end = period.end > today() ? today() : period.end;
      if (end < period.start && !isEma) return <Card><Label muted>No actual data in this future period.</Label></Card>;
      const months = monthsBetween(period.start, end);
      if (view === 'balances' || view === 'networth') return <>
        <Label muted>Point-in-time values at each month end (or the selected end date). Missing historical rates are shown explicitly.</Label>
        {months.map(month => { const date = monthWindow(month).end < end ? monthWindow(month).end : end; return <Card key={month}><Label bold>{date}</Label>{view === 'balances' ? d.accounts.map(a => <Row key={a.id}><Label>{a.name}</Label><Label>{money(accountBalance(d, a, date), a.currency)}</Label></Row>) : <Label bold>{money(netWorth(d, date), d.reportingCurrency)}</Label>}</Card>; })}
      </>;
      const income = value('income'); const expense = value('expense');
      const total = view === 'income' ? income : expense;
      return <>
        <Card><Row><View><Label muted>Income</Label><Label bold color={colors.income}>{money(income, d.reportingCurrency)}</Label></View><View><Label muted>Expenses</Label><Label bold color={colors.expense}>{money(expense, d.reportingCurrency)}</Label></View></Row><Label muted>{mode === 'average' ? 'Monthly average of selected totals' : isEma ? `EMA through ${period.end.slice(0, 7)} | alpha ${preferences.alpha}${annualized ? ' | annualized (not actual yearly spending)' : ''}` : 'Selected-period totals'}</Label></Card>
        {view === 'tags' ? d.tags.map(tag => <Card key={tag.id}><Label bold>{tag.name}{tag.archived ? ' (archived)' : ''}</Label><Row><Label color={colors.income}>Income {money(value('income', { tagId: tag.id }), d.reportingCurrency)}</Label><Label color={colors.expense}>Expense {money(value('expense', { tagId: tag.id }), d.reportingCurrency)}</Label></Row></Card>) : view === 'trend' ? months.map(month => {
          const window = monthWindow(month); const selected = { start: window.start > period.start ? window.start : period.start, end: window.end < end ? window.end : end };
          return <Card key={month}><Label bold>{month}</Label><Row><Label color={colors.income}>Income {money(aggregate(d, 'income', mode, selected, preferences.alpha) * factor, d.reportingCurrency)}</Label><Label color={colors.expense}>Expense {money(aggregate(d, 'expense', mode, selected, preferences.alpha) * factor, d.reportingCurrency)}</Label></Row></Card>;
        }) : d.categories.filter(c => !c.parentId && c.kind === view).map(category => {
          const amount = value(view === 'income' ? 'income' : 'expense', { categoryId: category.id });
          return <Pressable key={category.id} accessibilityRole="button" accessibilityLabel={`View ${category.name} transactions`} onPress={() => setCategory(category.id)}><Card><Row><Label bold>{category.name}</Label><Label>{money(amount, d.reportingCurrency)}</Label></Row><View style={{ height: 7, backgroundColor: colors.border, borderRadius: 4 }}><View style={{ height: 7, borderRadius: 4, width: `${total === 0 ? 0 : Math.min(100, Math.abs(amount / total) * 100)}%`, backgroundColor: view === 'income' ? colors.income : colors.expense }} /></View></Card></Pressable>;
        })}
      </>;
    } catch (e) { return <ErrorText error={message(e)} />; }
  }
  const category = d.categories.find(c => c.id === categoryId);
  return <Screen title="Reports"><Choice label="Report view" value={view} options={[{ value: 'expense', label: 'Expenses by category' }, { value: 'income', label: 'Income by category' }, { value: 'tags', label: 'Tags' }, { value: 'trend', label: 'Income versus expenses' }, { value: 'balances', label: 'Account balance history' }, { value: 'networth', label: 'Net worth history' }]} onChange={next => { setView(next); if (mode === 'ema' && !['balances', 'networth'].includes(next)) { setWindowKind('monthly'); setPeriod(monthWindow(period.end.slice(0, 7))); } }} />
    {flow && <Choice label="Calculation" value={mode} options={[{ value: 'sum', label: 'Sum' }, { value: 'average', label: 'Average (monthly)' }, { value: 'ema', label: 'EMA (monthly history)' }]} onChange={changeMode} />}
    {!isEma && <Choice label="Period" value={windowKind} options={(['monthly', 'annual', 'custom'] as const).map(v => ({ value: v, label: v }))} onChange={v => { const next = (['monthly', 'annual', 'custom'] as const).find(k => k === v); if (next) changeWindow(next); }} />}
    {isEma && <Choice label="EMA display" value={annualized ? 'annualized' : 'monthly'} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'annualized', label: 'Annualized (monthly EMA x 12)' }]} onChange={v => setAnnualized(v === 'annualized')} />}
    <Row><Button title="Previous period" small onPress={() => navigate(-1)} /><Button title="Next period" small onPress={() => navigate(1)} /></Row>
    {windowKind === 'custom' && !isEma ? <><Field label="Start date (YYYY-MM-DD)" value={period.start} onChangeText={start => setPeriod(p => ({ ...p, start }))} /><Field label="End date (YYYY-MM-DD)" value={period.end} onChangeText={end => setPeriod(p => ({ ...p, end }))} /></> : <Label bold>{period.start} to {period.end}</Label>}
    <ErrorText error={navigationError} />{renderReports()}
    <Sheet title={category?.name ?? 'Category'} visible={!!category} onClose={() => setCategory(null)}>{category && <>
      <Card><Label bold>{mode === 'ema' ? 'EMA' : mode} | {period.start} to {period.end}{annualized && isEma ? ' | annualized' : ''}</Label><Label bold size={22}>{money(value(category.kind, { categoryId: category.id }), d.reportingCurrency)}</Label></Card>
      {d.categories.filter(c => c.parentId === category.id).map(c => <Button key={c.id} title={`${c.name}: ${money(value(c.kind, { categoryId: c.id }), d.reportingCurrency)}`} onPress={() => setCategory(c.id)} />)}
      <Label muted>Transactions in the selected month/range. EMA also includes earlier history.</Label><Ledger categoryId={category.id} period={period} readOnly />
    </>}</Sheet>
  </Screen>;
}
