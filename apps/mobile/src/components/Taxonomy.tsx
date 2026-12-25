import React, { useState } from 'react';
import { ensure, uid } from '../core/model';
import type { Category, Tag } from '../core/model';
import { useApp } from '../state/AppState';
import { Button, Card, Choice, ErrorText, Field, Label, Row, Sheet, useAction } from './ui';

export function Taxonomy({ type }: { type: 'tags' | 'categories' }) {
  const { data, update, busy } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [parent, setParent] = useState('');
  const action = useAction();
  const items = data![type];
  const existing = items.find(item => item.id === editing);
  function edit(item?: Tag | Category) {
    setEditing(item?.id ?? 'new'); setName(item?.name ?? '');
    if (item && 'kind' in item) { setKind(item.kind); setParent(item.parentId ?? ''); }
    else { setKind('expense'); setParent(''); }
    action.setError(null);
  }
  return <Card><Row><Label bold>{type === 'tags' ? 'Tags' : 'Categories and subcategories'}</Label><Button title={type === 'tags' ? 'Add tag' : 'Add category'} small onPress={() => edit()} /></Row>
    {items.map(item => <Row key={item.id}><Label>{'kind' in item ? `${item.kind} | ${item.parentId ? `${data!.categories.find(c => c.id === item.parentId)?.name} / ` : ''}` : ''}{item.name}{item.archived ? ' (archived)' : ''}</Label><Button title={`Edit ${item.name}`} small onPress={() => edit(item)} /></Row>)}
    <Sheet title={type === 'tags' ? 'Tag' : 'Category'} visible={editing !== null} onClose={() => setEditing(null)}><Field label="Name" value={name} onChangeText={setName} />
      {type === 'categories' && <><Choice label="Category type" value={kind} options={[{ value: 'income', label: 'Income' }, { value: 'expense', label: 'Expense' }]} onChange={v => { setKind(v === 'income' ? 'income' : 'expense'); setParent(''); }} /><Choice label="Parent category" value={parent} options={[{ value: '', label: 'None (top-level category)' }, ...data!.categories.filter(c => c.parentId === null && c.kind === kind && c.id !== editing && !c.archived).map(c => ({ value: c.id, label: c.name }))]} onChange={setParent} /></>}
      <ErrorText error={action.error} /><Button title="Save" disabled={busy || action.pending} onPress={() => { void action.run(async () => { ensure(name.trim(), 'Enter a name.'); const base: Tag = { id: existing?.id ?? uid(), name: name.trim(), archived: existing?.archived ?? false }; await update(d => type === 'tags' ? { ...d, tags: existing ? d.tags.map(t => t.id === existing.id ? base : t) : [...d.tags, base] } : { ...d, categories: existing ? d.categories.map(c => c.id === existing.id ? { ...base, kind, parentId: parent || null } : c) : [...d.categories, { ...base, kind, parentId: parent || null }] }); setEditing(null); }); }} />
      {existing && <Button title={existing.archived ? 'Restore' : 'Archive (keep history)'} disabled={busy || action.pending} onPress={() => { void action.run(async () => { await update(d => type === 'tags' ? { ...d, tags: d.tags.map(t => t.id === existing.id ? { ...t, archived: !t.archived } : t) } : { ...d, categories: d.categories.map(c => c.id === existing.id || c.parentId === existing.id ? { ...c, archived: !existing.archived } : c) }); setEditing(null); }); }} />}
    </Sheet>
  </Card>;
}
