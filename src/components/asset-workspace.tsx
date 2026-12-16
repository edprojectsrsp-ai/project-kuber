import { SerialMatches } from "./serial-matches";
import { confirmRoomChange } from "@/lib/confirm-room-change";
import { useMemo, useState, type DragEvent } from 'react';
import { ArrowLeftRight, Check, GripVertical, Pencil, Plus, Search, X, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AssetLifecycleDialog } from '@/components/asset-lifecycle-dialog';
import { CustomFields, useBuiltinVisibility } from '@/components/form-builder';
import { ItemIcon } from '@/components/catalog-controls';
import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRegister, personName } from '@/lib/store/use-register';
import { useSession } from '@/lib/session';
import { isActiveAsset } from '@/lib/store/asset-status';
import type { Asset, Person } from '@/lib/store/types';

import { askText } from '@/components/text-prompt';

const dragType = 'application/x-kuber-asset';

/** One shared board: the server remains responsible for custody and approval rules. */
export function AssetWorkspace({ onAdd, onOpen }: { onAdd: (person?: Person) => void; onOpen: (asset: Asset) => void }) {
  const updateRoom = useRegister(s => s.updateRoom);
  async function editRoom(person: Person) {
    const room = await askText("Room number for " + person.name + " and their assigned assets", person.room || "");
    if (room === null || !confirmRoomChange(person, room)) return;
    try {
      await updateRoom(person.id, room.trim());
      toast.success("Employee and assigned asset rooms updated");
    } catch (error) { toast.error((error as Error).message); }
  }
  const assets = useRegister(s => s.assets);
  const people = useRegister(s => s.people);
  const requests = useRegister(s => s.assetRequests || []);
  const approvalRequired = useRegister(s => s.settings.assetApprovalRequired === true);
  const [query, setQuery] = useState('');
  const [assetQuery, setAssetQuery] = useState('');
  const [kind, setKind] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [move, setMove] = useState<{ assetId: string; personId: string | null } | null>(null);
  const [chooser, setChooser] = useState<Person | null>(null);
  const active = assets.filter(isActiveAsset);
  const pending = new Set(requests.filter(r => ['requested', 'pending-approval'].includes(r.status)).map(r => r.assetId));
  const employees = useMemo(() => people.filter(p => p.status === 'active' && p.id !== 'p_admin').filter(p =>
    [p.name, p.personnelNo, p.sailPersonnelNo, p.designation, p.room, p.roomName].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a, b) => (a.room || '').localeCompare(b.room || '', undefined, { numeric: true }) || a.name.localeCompare(b.name)), [people, query]);
  const matchingAssets = active.filter(a => (!kind || a.kind === kind) && [a.assetNo, a.asr, a.kind, a.make, a.model, a.serialNo, a.location].join(' ').toLowerCase().includes(assetQuery.trim().toLowerCase()));
  const kinds = [...new Set(active.map(a => a.kind))].sort();
  const beginMove = (assetId: string, personId: string | null) => {
    const a = assets.find(a => a.id === assetId);
    if (!a || !isActiveAsset(a) || pending.has(a.id)) { toast.error('This asset is unavailable or already has a pending change.'); return; }
    if (a.holderId === personId) { toast.info('This asset is already assigned here.'); return; }
    setMove({ assetId, personId }); setChooser(null); setSelected(null);
  };
  const drop = (event: DragEvent, personId: string | null) => {
    event.preventDefault(); setOver(null);
    const id = event.dataTransfer.getData(dragType);
    if (id) beginMove(id, personId);
  };
  const device = (a: Asset) => <WorkspaceAsset key={a.id} asset={a} pending={pending.has(a.id)} selected={selected === a.id}
    onSelect={() => setSelected(selected === a.id ? null : a.id)} onOpen={onOpen} />;

  return <section className="space-y-4" aria-label="Asset allocation workspace">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
      <div><h2 className="font-semibold">Allocation workspace</h2><p className="text-sm text-muted-foreground">Drag a device onto an employee, or select it and choose Assign here. {!approvalRequired ? 'Review each move before saving.' : 'Allocation changes require independent approval.'}</p></div>
      <span className="text-sm text-muted-foreground">{people.filter(p => p.status === 'active' && p.id !== 'p_admin').length} employees · {active.length} active assets</span>
    </div>
    {selected && <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"><span><strong>{assets.find(a => a.id === selected)?.assetNo}</strong> selected. Choose an employee or return it to the store.</span><Button size="sm" variant="outline" onClick={() => setSelected(null)}>Cancel selection</Button></div>}
    <div className="flex flex-col items-start gap-4 xl:flex-row">
      <aside className={'w-full shrink-0 rounded-2xl border bg-card p-4 xl:sticky xl:top-4 xl:w-[280px] xl:min-w-[220px] xl:max-w-[45%] xl:resize-x xl:overflow-auto ' + (over === 'store' ? 'ring-2 ring-primary' : '')}
        onDragOver={e => { if (e.dataTransfer.types.includes(dragType)) { e.preventDefault(); setOver('store'); } }} onDragLeave={() => setOver(null)} onDrop={e => drop(e, null)}>
        <div className="flex items-center justify-between"><h3 className="font-semibold">Unallocated assets</h3><span className="rounded-full bg-muted px-2 text-xs">{active.filter(a => !a.holderId).length}</span></div>
        <p className="mt-1 text-xs text-muted-foreground">Drop here to propose a return. Physical location is confirmed before saving.</p>
        <Input aria-label="Search workspace assets" placeholder="Tag, make, serial…" value={assetQuery} onChange={e => setAssetQuery(e.target.value)} className="mt-3" />
        <select aria-label="Workspace equipment type" className="mt-2 w-full rounded-lg border bg-background p-2 text-sm" value={kind} onChange={e => setKind(e.target.value)}><option value="">All equipment types</option>{kinds.map(k => <option key={k}>{k}</option>)}</select>
        {selected && assets.find(a => a.id === selected)?.holderId && <Button className="mt-3 w-full" size="sm" variant="outline" onClick={() => beginMove(selected, null)}>Return selected to store</Button>}
        <div className="mt-3 grid max-h-[55vh] gap-2 overflow-y-auto">{matchingAssets.filter(a => !a.holderId).map(device)}{!matchingAssets.some(a => !a.holderId) && <p className="py-5 text-center text-sm text-muted-foreground">No matching unallocated assets.</p>}</div>
        <Button className="mt-3 w-full" variant="outline" onClick={() => onAdd()}><Plus />Add asset</Button>
      </aside>
      <div className="w-full min-w-0 flex-1 space-y-3">
        <div className="flex items-center gap-2 rounded-xl border bg-card px-3"><Search className="size-4 text-muted-foreground"/><Input aria-label="Search employees on allocation board" className="border-0 shadow-none" placeholder="Find name, personnel number, designation or room" value={query} onChange={e => setQuery(e.target.value)} /><span className="shrink-0 text-xs text-muted-foreground">{employees.length} people</span></div>
        <div className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {employees.map(p => {
            const owned = matchingAssets.filter(a => a.holderId === p.id);
            const total = active.filter(a => a.holderId === p.id).length;
            return <article key={p.id} className={'min-w-0 rounded-2xl border bg-card p-4 transition-colors ' + (over === p.id ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : '')}
              onDragOver={e => { if (e.dataTransfer.types.includes(dragType)) { e.preventDefault(); setOver(p.id); } }} onDragLeave={() => setOver(null)} onDrop={e => drop(e, p.id)}>
              <header className="flex items-start gap-3"><PersonAvatar name={p.name} className="size-10 shrink-0"/><div className="min-w-0 flex-1"><h3 className="font-semibold">{p.name}</h3><p className="text-xs text-muted-foreground">{p.personnelNo} · {p.designation}</p><p className="mt-1 text-xs text-muted-foreground">Room {p.room || 'not set'}{p.roomName ? ` · ${p.roomName}` : ''} · {total} assets</p></div></header>
              <div className="mt-3 flex flex-wrap gap-1.5"><Button size="sm" variant={selected ? 'default' : 'outline'} onClick={() => selected ? beginMove(selected, p.id) : setChooser(p)}><Plus />{selected ? 'Assign here' : 'Assign asset'}</Button><Button size="sm" variant="ghost" onClick={() => onAdd(p)}>New asset</Button><Button size="sm" variant="ghost" onClick={() => void editRoom(p)}>Edit room</Button></div>
              <div className="mt-3 space-y-2">{owned.map(device)}{!owned.length && <p className="rounded-xl border border-dashed p-5 text-center text-xs text-muted-foreground">{total ? 'No assets match the equipment filter.' : 'No assets assigned. Drop a device here.'}</p>}</div>
            </article>;
          })}
        </div>
        {!employees.length && <p className="rounded-xl border p-8 text-center text-muted-foreground">No employees match this search.</p>}
      </div>
    </div>
    <Dialog open={!!chooser} onOpenChange={open => !open && setChooser(null)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Assign to {chooser?.name}</DialogTitle><DialogDescription>Select an asset to review its new holder and location.</DialogDescription></DialogHeader><Input aria-label="Search assets to assign" placeholder="Tag, make, serial…" value={assetQuery} onChange={e => setAssetQuery(e.target.value)}/><div className="grid max-h-96 gap-2 overflow-y-auto">{matchingAssets.filter(a => a.holderId !== chooser?.id).map(a => <Button key={a.id} disabled={pending.has(a.id)} variant="outline" className="h-auto justify-start whitespace-normal text-left" onClick={() => chooser && beginMove(a.id, chooser.id)}><ItemIcon name={a.kind} className="size-5"/><span>{a.assetNo} · {a.make} {a.kind}<small className="block text-muted-foreground">{personName(people, a.holderId)}{pending.has(a.id) ? ' · Change pending' : ''}</small></span></Button>)}</div></DialogContent></Dialog>
    {move && <WorkspaceMove key={move.assetId + ':' + move.personId} assetId={move.assetId} personId={move.personId} onClose={() => setMove(null)} />}
  </section>;
}

function WorkspaceAsset({ asset: a, pending, selected, onSelect, onOpen }: { asset: Asset; pending: boolean; selected: boolean; onSelect: () => void; onOpen: (asset: Asset) => void }) {
  const [serial, setSerial] = useState(a.serialNo || "");
  const [editing, setEditing] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string,string>>(a.customFields || {});
  const [lifecycle, setLifecycle] = useState(false);
  const [busy, setBusy] = useState(false);
  const update = useRegister(s => s.updateAsset);
  const show = useBuiltinVisibility('asset', a.kind);
  return <div className={'rounded-xl border p-2.5 ' + (selected ? 'border-primary bg-primary/5' : 'bg-background')}
    draggable={!editing && !pending} onDragStart={e => { e.dataTransfer.setData(dragType, a.id); e.dataTransfer.effectAllowed = 'move'; }}>
    <div className="flex items-start gap-2"><GripVertical aria-hidden className="mt-2 size-3 shrink-0 cursor-grab text-muted-foreground"/><ItemIcon name={a.kind} badge className="size-8 shrink-0"/><button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(a)}><strong className="block break-words font-mono text-xs">{a.assetNo}</strong><span className="block text-xs text-muted-foreground">{a.kind} · {a.make} {a.model}</span><span className="block text-xs text-muted-foreground">Room {a.location || 'not set'}</span></button></div>
    {pending && <p className="mt-2 text-xs text-amber-700">Allocation change awaiting approval</p>}
    <div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant={selected ? 'secondary' : 'ghost'} disabled={pending} onClick={onSelect}><ArrowLeftRight className="size-3"/>{selected ? 'Selected' : 'Move'}</Button><Button size="sm" variant="ghost" onClick={() => {setSerial(a.serialNo || "");setCustomFields(a.customFields || {});setEditing(!editing)}} aria-label={'Edit inline ' + a.assetNo}><Pencil className="size-3"/>Edit</Button><Button size="sm" variant="ghost" onClick={() => setLifecycle(true)} aria-label={"Delete " + a.assetNo}><Trash2 className="size-3"/>Delete</Button></div>
    {lifecycle && <AssetLifecycleDialog asset={a} onClose={() => setLifecycle(false)}/>}
    {editing && <form className="mt-2 space-y-2 border-t pt-3" onSubmit={async e => {
      e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true);
      try { await update(a.id, {...Object.fromEntries(['make','model','serialNo','asr','notes'].filter(k=>form.has(k)).map(k => [k, String(form.get(k) || '').trim()])),customFields}); setEditing(false); toast.success(a.assetNo + ' updated'); }
      catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
    }}><p className="text-xs text-muted-foreground">Asset identity stays fixed. Update the person’s room to move all their assets.</p>{[['make','Make'],['model','Description / model'],['serialNo','Serial number'],['asr','ASR'],['notes','Remarks']].filter(([key])=>show(key)).map(([key,label]) => <label key={key} className="block text-xs">{label}<Input name={key} onChange={key === "serialNo" ? event => setSerial(event.target.value) : undefined} defaultValue={String(a[key as keyof Asset] || '')} maxLength={2000}/></label>)}{show("serialNo") && <SerialMatches serial={serial} assetId={a.id} onOpen={onOpen}/>}<CustomFields entity="asset" kind={a.kind} value={customFields} onChange={setCustomFields}/><div className="flex gap-1"><Button size="sm" disabled={busy} type="submit"><Check/>Save</Button><Button size="sm" disabled={busy} variant="ghost" onClick={() => setEditing(false)} type="button"><X/>Cancel</Button></div></form>}
  </div>;
}

function WorkspaceMove({ assetId, personId, onClose }: { assetId: string; personId: string | null; onClose: () => void }) {
  const state = useRegister();
  const admin = useSession(s => s.user?.role === 'admin');
  const direct = state.settings.assetApprovalRequired !== true;
  const asset = state.assets.find(a => a.id === assetId)!;
  const person = state.people.find(p => p.id === personId);
  const [room, setRoom] = useState(personId ? (person?.room || '') : 'Store');
  const [resolution, setResolution] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const occupied = /^(cpu|monitor)$/i.test(asset.kind.trim()) ? state.assets.filter(a => a.id !== assetId && a.holderId === personId && personId && a.kind.trim().toLowerCase() === asset.kind.trim().toLowerCase() && isActiveAsset(a)) : [];
  const canSwap = !!asset.holderId && occupied.length === 1 && state.assets.filter(a => a.holderId === asset.holderId && a.kind === asset.kind && isActiveAsset(a)).length === 1;
  const blocked = (state.assetRequests || []).some(r => ['requested','pending-approval'].includes(r.status) && [assetId, ...(direct && resolution !== 'keep' ? occupied.map(a => a.id) : [])].includes(r.assetId));
  return <Dialog open onOpenChange={v => !v && !busy && onClose()}><DialogContent><DialogHeader><DialogTitle>Review allocation · {asset.assetNo}</DialogTitle><DialogDescription>{direct ? 'Initial reconciliation. Confirm physical custody before saving.' : 'This proposal goes to an independent approver; saved custody stays unchanged until approval.'}</DialogDescription></DialogHeader>
    <div className="rounded-xl bg-muted p-3 text-sm"><p><strong>From:</strong> {personName(state.people, asset.holderId)} · {asset.location || 'Room not set'}</p><p className="mt-1"><strong>To:</strong> {person?.name || 'Unallocated / store'} · {room || 'Room not set'}</p><p className="mt-2 text-xs text-muted-foreground">{asset.kind} · {asset.make} {asset.model} · Permanent asset number stays {asset.assetNo}.</p></div>
    <label className="text-sm">{personId ? 'Room follows employee' : 'Store location'}<Input aria-label="Confirm physical room" disabled={!!personId} value={room} onChange={e => setRoom(e.target.value)} maxLength={2000}/></label>
    {personId && !person?.room && <p className="text-sm text-amber-700">The employee has no room number recorded. Their assets will show room not set until an administrator adds it.</p>}
    {!!occupied.length && <div className="space-y-2 rounded-xl border border-amber-300 p-3 text-sm"><p>{person?.name} already has {occupied.map(a => a.assetNo).join(', ')} of this type.</p>{direct ? <><select aria-label="Resolve existing assets" className="w-full rounded-lg border bg-background p-2" value={resolution} onChange={e => setResolution(e.target.value)}><option value="">Choose what happens to existing assets</option>{! /^(cpu|monitor)$/i.test(asset.kind.trim()) && <option value="keep">Keep existing assets with this employee</option>}<option value="replace">Replace: mark existing assets unallocated</option>{admin && canSwap && <option value="swap">Swap the two assets</option>}</select>{resolution === 'replace' && <p>These assets become unallocated: {occupied.map(a => `${a.assetNo} (last recorded room: ${a.location || 'not set'})`).join(', ')}. Their physical rooms stay recorded for verification; no return to store is assumed.</p>}{resolution === 'swap' && <p>{occupied[0].assetNo} → {personName(state.people, asset.holderId)}, room {state.people.find(p => p.id === asset.holderId)?.room || 'not set'}. {asset.assetNo} → {person?.name}, room {person?.room || 'not set'}.</p>}</> : <p>Existing assets stay with this employee. To replace equipment, use the Change of asset approval workflow.</p>}</div>}
    <label className="text-sm">Reason / note<Input aria-label="Allocation reason" value={note} onChange={e => setNote(e.target.value)} placeholder="Initial allocation, physical verification…" maxLength={1500}/></label>
    {blocked && <p role="alert" className="text-sm text-destructive">An affected asset has a pending approval. Resolve that request before changing its allocation.</p>}
    <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || blocked || (!personId && !room.trim()) || !note.trim() || (direct && occupied.length > 0 && !resolution)} onClick={async () => {
      setBusy(true);
      try {
        if (direct && resolution === 'swap') await state.swapAssets(assetId, occupied[0].id, note.trim());
        else if (direct) await state.auditAssign(assetId, personId, room.trim(), note.trim(), resolution === 'keep');
        else await state.saveAssetChange({ approvalRequired:true, assetId, toHolderId: personId, room: room.trim(), reason: note.trim(), requestType: personId ? 'Transfer' : 'Return to store' });
        toast.success(direct ? 'Allocation saved' : 'Submitted for independent approval'); onClose();
      } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
    }}>{busy ? 'Saving…' : direct ? 'Confirm allocation' : 'Submit for approval'}</Button></div>
  </DialogContent></Dialog>;
}

