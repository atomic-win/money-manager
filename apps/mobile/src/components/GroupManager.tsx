import React, { useState } from 'react';
import { deleteGroup, orderedGroups, saveGroup } from '../core/groups';
import { uid } from '../core/model';
import { useApp } from '../state/AppState';
import { Button, Card, ErrorText, Field, Label, Row, useAction } from './ui';

export function GroupManager() {
  const { data, update, busy } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const action = useAction();
  const d = data!;
  return <>
    <Label muted>Drag group headings on Accounts to reorder. Move accounts between groups using Edit account.</Label>
    <Card><Label bold>{editing ? 'Rename group' : 'New group'}</Label><Field label="Group name" value={name} onChangeText={setName} /><Row><Button title={editing ? 'Save name' : 'Create group'} disabled={busy || action.pending} onPress={() => { void action.run(async () => { await update(current => saveGroup(current, editing ?? uid(), name)); setEditing(null); setName(''); }); }} />{editing && <Button title="Cancel rename" onPress={() => { setEditing(null); setName(''); }} />}</Row></Card>
    <ErrorText error={action.error} />
    {orderedGroups(d).map(group => {
      const count = d.accounts.filter(a => a.groupId === group.id).length;
      return <Card key={group.id}><Row><Label bold>{group.name}</Label><Label muted>{count} accounts</Label></Row><Row><Button title={`Rename ${group.name}`} disabled={busy || action.pending} onPress={() => { setEditing(group.id); setName(group.name); setDeleting(null); }} /><Button title={`Delete ${group.name}`} danger disabled={count > 0 || busy || action.pending} onPress={() => setDeleting(group.id)} /></Row>{count > 0 && <Label muted>Move all accounts elsewhere before deleting this group.</Label>}{deleting === group.id && <><Label>Delete this empty group?</Label><Row><Button title="Cancel deletion" onPress={() => setDeleting(null)} /><Button title="Confirm delete group" danger disabled={busy || action.pending} onPress={() => { void action.run(async () => { await update(current => deleteGroup(current, group.id)); if (editing === group.id) { setEditing(null); setName(''); } setDeleting(null); }); }} /></Row></>}</Card>;
    })}
    {!d.groups.length && <Label muted>No groups. Create one before adding an account.</Label>}
  </>;
}
