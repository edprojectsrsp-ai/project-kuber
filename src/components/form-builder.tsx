import { useState } from 'react';
import { toast } from 'sonner';
import { useRegister } from '@/lib/store/use-register';
import type { FormField, RegisterData } from '@/lib/store/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';

type Entity = 'asset' | 'inventory';
const EMPTY_FIELDS: FormField[] = [];
export const OPTIONAL_BUILTINS: Record<Entity, ReadonlyArray<readonly [string,string]>> = {
  asset: [['asr','ASR'],['make','Make'],['model','Description / model'],['serialNo','Serial number'],['installedOn','Installation date'],['acType','Air conditioner type'],['capacity','Capacity'],['material','Material'],['sourceReference','Source reference'],['notes','Remarks']],
  inventory: [['make','Make'],['icon','Item icon']],
};
export function isBuiltinVisible(settings: RegisterData['builtinFields'], entity: Entity, kind: string, key: string): boolean {
  const rules = settings || [];
  const scope = kind.trim().toLowerCase();
  const matching = rules.filter(r=>r.entity===entity && r.key===key);
  return matching.find(r=>scope && r.kind.trim().toLowerCase()===scope)?.visible ?? matching.find(r=>!r.kind.trim())?.visible ?? true;
}
export function useBuiltinVisibility(entity: Entity, kind: string) {
  const fields = useRegister(s=>s.builtinFields);
  return (key:string) => isBuiltinVisible(fields, entity, kind, key);
}
export function CustomFields({entity,kind,value,onChange}:{entity:Entity;kind:string;value:Record<string,string>;onChange:(v:Record<string,string>)=>void}) {
  const fields=useRegister(s=>s.formFields||EMPTY_FIELDS).filter(f=>f.entity===entity&&f.enabled&&(!f.kind||f.kind.trim().toLowerCase()===kind.trim().toLowerCase()));
  return <>{fields.map(f=><label key={f.id} className="block space-y-1 text-sm">{f.label}{f.required?' *':''}<Input type={f.type} required={f.required} value={value[f.id]||''} onChange={e=>onChange({...value,[f.id]:e.target.value})}/></label>)}</>;
}
export function CustomFieldSummary({entity,kind,value}:{entity:Entity;kind:string;value?:Record<string,string>}) {
  const fields=useRegister(s=>s.formFields||EMPTY_FIELDS).filter(f=>f.entity===entity&&f.enabled&&(!f.kind||f.kind.trim().toLowerCase()===kind.trim().toLowerCase())&&!!value?.[f.id]);
  if(!fields.length)return null;
  return <dl className="grid gap-1 text-xs text-muted-foreground">{fields.map(f=><div key={f.id}><dt className="inline">{f.label}: </dt><dd className="inline text-foreground">{value?.[f.id]}</dd></div>)}</dl>;
}
export function FormBuilder(){
  const fields=useRegister(s=>s.formFields||EMPTY_FIELDS),builtin=useRegister(s=>s.builtinFields),catalogs=useRegister(s=>s.catalogs),save=useRegister(s=>s.saveFormField),saveBuiltin=useRegister(s=>s.saveBuiltinVisibility),addCatalogOption=useRegister(s=>s.addCatalogOption);
  const [entity,setEntity]=useState<Entity>('asset'),[kind,setKind]=useState(''),[label,setLabel]=useState(''),[type,setType]=useState<'text'|'number'|'date'>('text'),[required,setRequired]=useState(false),[busy,setBusy]=useState(false),[newKind,setNewKind]=useState('');
  const kinds=entity==='asset'?catalogs?.assetKinds||[]:catalogs?.categories||[];
  async function apply(draft:Partial<FormField>):Promise<boolean>{setBusy(true);try{await save(draft);toast.success('Form configuration saved');return true}catch(e){toast.error((e as Error).message);return false}finally{setBusy(false)}}
  async function toggleBuiltin(key:string,visible:boolean){setBusy(true);try{await saveBuiltin({entity,kind,key,visible});toast.success('Form configuration saved')}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
  return <Card><CardContent className="space-y-4 p-5"><h2 className="font-semibold">Asset and inventory forms</h2><p className="text-sm text-muted-foreground">Choose a form and type to configure. Hiding a field keeps its saved values. Essential identity, allocation and stock fields always stay visible.</p>
    <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Form<select aria-label="Form to configure" className="h-10 w-full rounded-lg border bg-background px-2" value={entity} onChange={e=>{setEntity(e.target.value as Entity);setKind('');setNewKind('')}}><option value="asset">Assets</option><option value="inventory">Inventory</option></select></label><label className="text-sm">Type or category<select aria-label="Type or category to configure" className="h-10 w-full rounded-lg border bg-background px-2" value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{kinds.map(k=><option key={k} value={k}>{k}</option>)}</select></label></div>
    <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-muted/30 p-3"><label className="min-w-48 flex-1 text-sm">{entity==='asset'?'New asset type':'New inventory category'}<Input aria-label={entity==='asset'?'New asset type':'New inventory category'} placeholder={entity==='asset'?'For example, Projector':'For example, Electrical'} value={newKind} maxLength={100} onChange={e=>setNewKind(e.target.value)}/></label><Button type="button" variant="outline" disabled={busy||!newKind.trim()} onClick={async()=>{setBusy(true);try{const added=await addCatalogOption(entity==='asset'?'assetKinds':'categories',newKind.trim());setKind(added);setNewKind('');toast.success(entity==='asset'?'Asset type added':'Inventory category added')}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}}>Add {entity==='asset'?'asset type':'category'}</Button></div>
    <h3 className="font-medium">Existing fields</h3><p className="text-xs text-muted-foreground">Type-specific settings override the all-types setting. Fields retain their saved values when hidden.</p><div className="grid gap-2 sm:grid-cols-2">{OPTIONAL_BUILTINS[entity].map(([key,name])=><label key={key} className="flex items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" disabled={busy} checked={isBuiltinVisible(builtin,entity,kind,key)} onChange={e=>void toggleBuiltin(key,e.target.checked)}/>{name}</label>)}</div>
    <h3 className="font-medium">Add a field</h3><div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Field name<Input value={label} onChange={e=>setLabel(e.target.value)}/></label><label className="text-sm">Field type<select aria-label="Field type" className="h-10 w-full rounded-lg border bg-background px-2" value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option></select></label></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/>Required</label><Button disabled={busy||!label.trim()} onClick={async()=>{if(await apply({entity,kind,label:label.trim(),type,required}))setLabel('')}}>Add field</Button>
    <div className="space-y-2">{fields.filter(f=>f.entity===entity && f.kind.toLowerCase()===kind.toLowerCase()).map(f=><FieldConfigRow key={f.id} field={f} busy={busy} onSave={apply}/>)}</div>
  </CardContent></Card>;
}
function FieldConfigRow({field,busy,onSave}:{field:FormField;busy:boolean;onSave:(draft:Partial<FormField>)=>Promise<boolean>}) {
  const [editing,setEditing]=useState(false),[label,setLabel]=useState(field.label),[required,setRequired]=useState(field.required);
  return <div className="space-y-2 rounded-lg border p-2"><div className="flex flex-wrap items-center gap-2"><span className="flex-1 text-sm">{field.label} · {field.type}{field.required?' · required':''}{field.enabled?'':' · hidden'}</span><Button size="sm" variant="outline" disabled={busy} onClick={()=>{setLabel(field.label);setRequired(field.required);setEditing(!editing)}}>Edit</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void onSave({...field,enabled:!field.enabled})}>{field.enabled?'Hide':'Restore'}</Button></div>{editing&&<div className="space-y-2"><label className="block text-sm">Field name<Input value={label} onChange={e=>setLabel(e.target.value)}/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/>Required</label><Button size="sm" disabled={busy||!label.trim()} onClick={async()=>{if(await onSave({...field,label:label.trim(),required}))setEditing(false)}}>Save field</Button></div>}</div>;
}
