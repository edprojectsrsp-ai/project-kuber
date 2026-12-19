import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleRegister } from '../src/lib/store/seed.ts';
import { applyAction, visibleData, normalizeRooms, migratePersonRoomsV2 } from './domain.mjs';
import { consumableDescriptions, replaceConsumables } from './consumables.mjs';

const store = {personId:'p5',name:'Storekeeper',role:'store'};
const employee = {personId:'p1',name:'Employee',role:'employee'};
const incharge = {personId:'p_admin',name:'In-charge',role:'admin'};
const act = (data,user,action,...args) => applyAction(data,user,action,args);

test('store deactivation removes active custody, preserves history and allows explicit reactivation', () => {
  const data=sampleRegister(),asset=data.assets.find(a=>a.holderId==='p1');
  const original={assetNo:asset.assetNo,asr:asset.asr,location:asset.location,make:asset.make};
  assert.throws(()=>act(data,employee,'deactivateAsset',asset.id,'Not authorised'),/storekeeper/);
  assert.throws(()=>act(data,store,'deactivateAsset',asset.id,''),/reason/);
  act(data,store,'deactivateAsset',asset.id,'Beyond economic repair');
  assert.equal(asset.status,'deactivated');assert.equal(asset.holderId,null);
  for(const [key,value] of Object.entries(original))assert.equal(asset[key],value);
  assert.equal(asset.deactivationReason,'Beyond economic repair');
  assert.equal(data.events[0].fromHolderId,'p1');assert.equal(data.events[0].type,'deactivated');
  assert.ok(!visibleData(data,employee).assets.some(a=>a.id===asset.id));
  assert.throws(()=>act(data,store,'transferAsset',asset.id,'p2','Invalid'),/deactivated/);
  assert.throws(()=>act(data,incharge,'auditAssign',asset.id,'p2','101'),/deactivated/);
  assert.throws(()=>act(data,store,'requestAssetChange',{assetId:asset.id,room:'101',reason:'Invalid'}),/deactivated/);
  act(data,store,'updateAsset',asset.id,{notes:'Kept for spares',holderId:null,location:asset.location});
  assert.equal(asset.status,'deactivated');assert.equal(asset.notes,'Kept for spares');
  assert.throws(()=>act(data,incharge,'reactivateAsset',asset.id,''),/reason/);
  assert.throws(()=>act(data,store,'reactivateAsset',asset.id,'Repaired and inspected'),/administrator/);
  act(data,incharge,'reactivateAsset',asset.id,'Repaired and inspected');
  assert.equal(asset.status,'unallocated');assert.equal(asset.holderId,null);assert.equal(data.events[0].type,'reactivated');
  assert.throws(()=>act(data,incharge,'reactivateAsset',asset.id,'Retry'),/Only a deactivated/);
});

test('deactivation cancels source changes and sends an unavailable replacement back to the store', () => {
  const data=sampleRegister(),cpu=data.assets.find(a=>a.holderId==='p1'&&a.kind==='CPU'),replacement=data.assets.find(a=>!a.holderId&&a.kind==='CPU');
  const change=act(data,employee,'requestAssetChange',{assetId:cpu.id,toHolderId:'p1',room:'101',reason:'Replace CPU',requestType:'Change of asset'});
  act(data,store,'prepareAssetRequest',change,{toHolderId:'p1',room:'101',replacementId:replacement.id});
  act(data,store,'deactivateAsset',replacement.id,'Failed inspection');
  const request=data.assetRequests.find(r=>r.id===change);
  assert.equal(request.status,'requested');assert.equal(request.replacementId,undefined);assert.match(request.resolutionNote,/replacement was deactivated/);
  assert.throws(()=>act(data,incharge,'approveAssetRequest',change,'Invalid'),/prepare/);
  assert.throws(()=>act(data,store,'prepareAssetRequest',change,{toHolderId:'p1',room:'101',replacementId:replacement.id}),/unallocated replacement/);
  act(data,store,'deactivateAsset',cpu.id,'Taken out of service');
  assert.equal(request.status,'cancelled');assert.match(request.resolutionNote,/Asset deactivated/);
  assert.throws(()=>act(data,incharge,'approveAssetRequest',change,'Invalid'),/prepare/);
});

test('physical audits exclude inactive assets and record deactivation during an open audit', () => {
  const data=sampleRegister(),first=data.assets[0],second=data.assets[1];
  act(data,store,'deactivateAsset',first.id,'Archived');
  act(data,store,'startAudit');assert.ok(!data.audit.baseline.some(a=>a.id===first.id));
  act(data,store,'deactivateAsset',second.id,'Removed during audit');assert.equal(data.audit.results[second.id],'deactivated');assert.throws(()=>act(data,store,'markAudit',second.id,'verified'),/Inactive assets/);
  assert.ok(data.assets.some(a=>a.id===second.id));
});

test('catalogue replacement retains history, cancels obsolete pending requests and runs once', () => {
  const data=sampleRegister(), oldItems=structuredClone(data.items), moves=structuredClone(data.moves);
  assert.equal(consumableDescriptions.length,71);
  assert.equal(replaceConsumables(data),true);
  assert.equal(data.items.length,70);
  assert.ok(data.items.every(item=>item.qty===0));
  assert.deepEqual(data.archivedItems,oldItems);
  assert.deepEqual(data.moves,moves);
  assert.ok(data.slips.every(slip=>!['open','approved'].includes(slip.status)));
  assert.equal(replaceConsumables(data),false);
  assert.equal(data.archivedItems.length,oldItems.length);
});

test('employee request, store amendment and independent approval update only the requested asset', () => {
  const data=sampleRegister(), asset=data.assets.find(a=>a.holderId==='p1'), other=data.assets.find(a=>a.holderId==='p1'&&a.id!==asset.id);
  data.assets.filter(a=>a.holderId==='p2'&&a.kind===asset.kind).forEach(a=>{a.holderId=null;});
  const request=act(data,employee,'requestAssetChange',{assetId:asset.id,toHolderId:'p2',room:'205',reason:'Seat transfer',requestType:'Transfer'});
  assert.equal(asset.holderId,'p1');
  assert.throws(()=>act(data,incharge,'approveAssetRequest',request,''),/store must prepare/i);
  act(data,store,'prepareAssetRequest',request,{toHolderId:'p2',room:'206',storeNote:'Verified'});
  assert.throws(()=>act(data,store,'approveAssetRequest',request,''),/in-charge/);
  const otherRoom=other.location;
  act(data,incharge,'approveAssetRequest',request,'Approved');
  assert.equal(asset.holderId,'p2');assert.equal(asset.location,data.people.find(p=>p.id==='p2').room);assert.equal(other.location,otherRoom);
  assert.equal(data.assetRequests[0].status,'approved');
  assert.throws(()=>act(data,incharge,'approveAssetRequest',request,''),/prepare/);
  act(data,store,'receiveStock',data.items[0].id,1,'Receipt');
  assert.equal(asset.location,data.people.find(p=>p.id==='p2').room);
  assert.match(data.events[0].note,/Approved asset request/);
});

test('nominated in-charge can approve but cannot submit or approve their own preparation', () => {
  const data=sampleRegister(), asset=data.assets.find(a=>a.holderId==='p1');
  data.assets.filter(a=>a.holderId==='p2'&&a.kind===asset.kind).forEach(a=>{a.holderId=null;});
  act(data,incharge,'updateSettings',{storeInchargeId:'p2'});
  const reviewer={personId:'p2',name:'Reviewer',role:'employee'};
  const request=act(data,store,'requestAssetChange',{assetId:asset.id,toHolderId:'p2',room:'202',reason:'Transfer'});
  act(data,reviewer,'approveAssetRequest',request,'Checked');assert.equal(asset.holderId,'p2');
  const second=act(data,reviewer,'requestAssetChange',{assetId:asset.id,toHolderId:null,room:'Store',reason:'Return'});
  act(data,store,'prepareAssetRequest',second,{toHolderId:null,room:'Store'});
  assert.throws(()=>act(data,reviewer,'approveAssetRequest',second,''),/Another authorised/);
  act(data,incharge,'approveAssetRequest',second,'Checked');assert.equal(asset.holderId,null);
});

test('replacement is atomic and stale or occupied replacements are rejected before any allocation change', () => {
  const data=sampleRegister(), asset=data.assets.find(a=>a.holderId==='p1'&&a.kind==='CPU');
  const replacement=data.assets.find(a=>!a.holderId&&a.kind==='CPU');
  const request=act(data,employee,'requestAssetChange',{assetId:asset.id,toHolderId:'p1',room:'101',reason:'CPU replacement',requestType:'Change of asset'});
  act(data,store,'prepareAssetRequest',request,{toHolderId:'p1',room:'101',replacementId:replacement.id});
  replacement.holderId='p2';
  assert.throws(()=>act(data,incharge,'approveAssetRequest',request,''),/no longer available/);
  assert.equal(asset.holderId,'p1');replacement.holderId=null;
  act(data,incharge,'approveAssetRequest',request,'Verified replacement');
  assert.equal(asset.holderId,null);assert.equal(asset.location,'Store');
  assert.equal(replacement.holderId,'p1');assert.equal(replacement.location,data.people.find(p=>p.id==='p1').room);
});

test('ownership, pending duplicates, cancellation, rejection and preparation permissions', () => {
  const data=sampleRegister(), asset=data.assets.find(a=>a.holderId==='p1');
  assert.throws(()=>act(data,{...employee,personId:'p2'},'requestAssetChange',{assetId:asset.id,room:'101',reason:'Invalid'}),/only for your/);
  const draft={assetId:asset.id,toHolderId:null,room:'Store',reason:'Return'};
  const first=act(data,employee,'requestAssetChange',draft);
  assert.throws(()=>act(data,employee,'requestAssetChange',draft),/pending/);
  assert.throws(()=>act(data,employee,'prepareAssetRequest',first,{}),/storekeeper/);
  act(data,employee,'cancelAssetRequest',first);
  const second=act(data,store,'requestAssetChange',draft);
  assert.throws(()=>act(data,incharge,'rejectAssetRequest',second,''),/remarks/);
  act(data,incharge,'rejectAssetRequest',second,'Retain with employee');
  assert.equal(asset.holderId,'p1');assert.equal(data.assetRequests[0].status,'rejected');
  const third=act(data,store,'requestAssetChange',draft);
  act(data,incharge,'updateRoom','p1','Moved elsewhere');
  assert.throws(()=>act(data,incharge,'approveAssetRequest',third,''),/changed after/);
});

test('ASR, AC specifications, furniture material and room options persist', () => {
  const data=sampleRegister();
  const id=act(data,store,'addAsset',{assetNo:'AC-TEST',asr:'ASR/123',kind:'Air conditioner',make:'Brand',model:'Office AC',acType:'Split',capacity:'1.5',location:'501',notes:'Verified'});
  const sofa=act(data,store,'addAsset',{assetNo:'SOFA-TEST',asr:'ASR/124',kind:'Sofa',make:'Brand',model:'Three seater',material:'Wood',location:'502'});
  let view=visibleData(data,store);assert.equal(data.assets.find(a=>a.id===id).capacity,'1.5');
  assert.equal(data.assets.find(a=>a.id===sofa).material,'Wood');
  for(const [field,value] of [['asrs','ASR/123'],['assetIds','AC-TEST'],['rooms','501'],['materials','Wood'],['acTypes','Split'],['capacities','1.5']])assert.ok(view.catalogs[field].includes(value));
  act(data,store,'addCatalogOption','materials','Fabric');view=visibleData(data,store);assert.ok(view.catalogs.materials.includes('Fabric'));
});

test('directory upsert retains both personnel numbers and limits employee contact visibility', () => {
  const data=sampleRegister(), row={personnelNo:'999001',sailPersonnelNo:'E999001',name:'Directory Person',section:'Projects',designation:'Manager',address:'Residence',mobile:'0000000000',officeIntercom:'123',email:'directory'};
  assert.throws(()=>act(data,store,'importEmployeeDirectory',[row]),/administrator/);
  assert.deepEqual(act(data,incharge,'importEmployeeDirectory',[row]),{added:1,updated:0});
  assert.deepEqual(act(data,incharge,'importEmployeeDirectory',[{...row,name:'Updated Person'}]),{added:0,updated:1});
  const person=data.people.find(p=>p.personnelNo==='999001');assert.equal(person.sailPersonnelNo,'E999001');assert.equal(person.mobile,'0000000000');assert.equal(person.room,'');
  const view=visibleData(data,employee);assert.ok(view.people.every(p=>p.id==='p1'));
  const recipient=view.assetRecipients.find(p=>p.id===person.id);assert.equal(recipient.name,'Updated Person');assert.equal(recipient.address,undefined);assert.equal(recipient.mobile,undefined);
});


test('workspace reconciliation records the reason and explicitly keeps or displaces existing devices', () => {
  const data=sampleRegister();
  const incoming=data.assets.find(a=>!a.holderId&&a.kind==='CPU');
  const existing=data.assets.find(a=>a.holderId==='p1'&&a.kind==='CPU');
  const room=existing.location;
  data.settings.assetApprovalRequired=true;
  assert.throws(()=>act(data,store,'auditAssign',incoming.id,'p1',room,'Initial setup',true),/administrators/);
  assert.throws(()=>act(data,store,'updateSettings',{assetApprovalRequired:false}),/administrator/);
  act(data,incharge,'updateSettings',{assetApprovalRequired:false});
  assert.throws(()=>act(data,store,'auditAssign',incoming.id,'p1',room,'Initial setup',true),/already has/);
  act(data,incharge,'updateSettings',{assetApprovalRequired:true});
  assert.throws(()=>act(data,incharge,'auditAssign',incoming.id,'p1',room,'Additional workstation verified',true),/already has/);
  act(data,incharge,'auditAssign',incoming.id,'p1',room,'Replacement physically verified',false);
  assert.equal(existing.holderId,null);assert.equal(existing.status,'unallocated');
  assert.equal(existing.location,room);assert.equal(incoming.holderId,'p1');
  assert.equal(data.events[0].note,'Replacement physically verified');
  assert.throws(()=>act(data,incharge,'auditAssign',incoming.id,'p1',room,'',true),/reason/);
});


test('CPU and monitor are limited per holder while multiple printers are allowed', () => {
 const data=sampleRegister();
 for(const kind of ['CPU','Monitor']){
  const existing=data.assets.find(a=>a.holderId==='p1'&&a.kind===kind);
  assert.ok(existing);
  assert.throws(()=>act(data,store,'addAsset',{assetNo:'EXTRA-'+kind,kind,holderId:'p1'}),/already has/);
  const spare=act(data,store,'addAsset',{assetNo:'SPARE-'+kind,kind,holderId:null});
  assert.throws(()=>act(data,incharge,'auditAssign',spare,'p1','101','Keep both',true),/already has/);
 }
 const one=act(data,store,'addAsset',{assetNo:'TEST-PRINTER-1',kind:'Printer',holderId:'p1'});
 const two=act(data,store,'addAsset',{assetNo:'TEST-PRINTER-2',kind:'Printer',holderId:null});
 act(data,incharge,'auditAssign',two,'p1','101','Second printer');
 assert.equal(data.assets.find(a=>a.id===one).holderId,'p1');
 assert.equal(data.assets.find(a=>a.id===two).holderId,'p1');
});


test('fictitious Administrator cannot be allocated assets; real administrators remain eligible',()=>{
 const d=sampleRegister();d.people.push({id:'p_admin',personnelNo:'admin',name:'Administrator',status:'active'});
 const asset=d.assets.find(a=>!a.holderId);
 assert.throws(()=>act(d,incharge,'auditAssign',asset.id,'p_admin','101','Test'),/Administrator account/);
 assert.throws(()=>act(d,store,'addAsset',{assetNo:'ADMIN-ASSET',kind:'Laptop',holderId:'p_admin'}),/Administrator account/);
 assert.throws(()=>act(d,store,'requestAssetChange',{assetId:asset.id,toHolderId:'p_admin',room:'101',reason:'Test'}),/Administrator account/);
 assert.equal(asset.holderId,null);
});


test('custom asset and inventory fields preserve hidden values and require administrator configuration',()=>{
 const d=sampleRegister();assert.throws(()=>act(d,store,'saveFormField',{entity:'asset',type:'text',label:'Serial label'}),/administrators/);
 const field=act(d,incharge,'saveFormField',{entity:'asset',type:'text',label:'Warranty',kind:'Laptop',required:true});
 assert.throws(()=>act(d,store,'addAsset',{assetNo:'LAP-CUSTOM',kind:'Laptop'}),/Warranty/);
 const a=act(d,store,'addAsset',{assetNo:'LAP-CUSTOM',kind:'Laptop',customFields:{[field]:'2027'}});
 act(d,incharge,'saveFormField',{...d.formFields[0],enabled:false});act(d,store,'updateAsset',a,{notes:'updated',customFields:{}});
 assert.equal(d.assets.find(x=>x.id===a).customFields[field],'2027');
 const field2=act(d,incharge,'saveFormField',{entity:'inventory',type:'number',label:'Weight',kind:'Other'});
 assert.throws(()=>act(d,store,'addItem',{name:'Custom item',category:'Other',unit:'nos',minQty:1,customFields:{[field2]:'not-number'}}),/valid number/);
});

test('room migration records prior locations, preserves unallocated assets and makes pending changes stale', () => {
  const data=sampleRegister(); normalizeRooms(data);
  const asset=data.assets.find(a=>a.holderId==='p1'), loose=data.assets.find(a=>!a.holderId);
  const previousLoose=loose.location, priorTag=asset.assetNo;
  asset.location='Previous physical room'; asset.updatedAt='2020-01-01T00:00:00.000Z';
  const request=act(data,store,'requestAssetChange',{assetId:asset.id,toHolderId:null,room:'Store',reason:'Return'});
  assert.equal(migratePersonRoomsV2(data),true);
  assert.equal(data.roomModelVersion,2);assert.equal(asset.location,data.people.find(p=>p.id==='p1').room);
  assert.equal(asset.assetNo,priorTag);assert.equal(loose.location,previousLoose);
  assert.match(data.events.find(e=>e.assetId===asset.id).note,/Previous physical room/);
  assert.throws(()=>act(data,incharge,'approveAssetRequest',request,'Checked'),/changed after/);
  const snapshot=structuredClone(data);assert.equal(migratePersonRoomsV2(data),false);assert.deepEqual(data,snapshot);
});

test('holder room changes follow all assets and stale recipient changes need preparation again', () => {
  const data=sampleRegister();normalizeRooms(data);migratePersonRoomsV2(data);
  const person=data.people.find(p=>p.id==='p1');const held=data.assets.filter(a=>a.holderId===person.id);
  held[0].location='Old mismatch';act(data,incharge,'updatePerson',person.id,{room:'101',roomName:''});
  assert.equal(person.roomName,'');assert.ok(held.every(a=>a.location==='101'));
  const a=held[0];data.assets.filter(x=>x.holderId==='p2'&&x.kind===a.kind).forEach(x=>{x.holderId=null;});
  const request=act(data,store,'requestAssetChange',{assetId:a.id,toHolderId:'p2',room:'ignored',reason:'Transfer'});
  act(data,incharge,'updateRoom','p2','202');
  assert.throws(()=>act(data,incharge,'approveAssetRequest',request,'Checked'),/room changed/);
  act(data,store,'prepareAssetRequest',request,{toHolderId:'p2',room:'ignored'});
  act(data,incharge,'approveAssetRequest',request,'Checked');assert.equal(a.location,'202');
  assert.throws(()=>act(data,incharge,'updateAsset',a.id,{location:'Another room'}),/person’s room/);
});

test('old assets get distinct temporary references and can be identified after allocation', () => {
 const data = sampleRegister();
 const draft = {kind:'Chair',temporaryAssetNo:true,asr:'Not available',serialNo:'Not available',location:'R-14'};
 const first = act(data,store,'addAsset',draft);
 const second = act(data,store,'addAsset',{...draft,holderId:'p1'});
 const asset = data.assets.find(row => row.id === second);
 assert.notEqual(asset.assetNo,data.assets.find(row => row.id === first).assetNo);
 const reference = asset.assetNo;
 act(data,store,'updateAsset',second,{...draft,assetNo:'Not available',location:asset.location});
 assert.equal(asset.assetNo,reference);
 act(data,store,'updateAsset',second,{temporaryAssetNo:false,assetNo:'CHAIR-014',asr:'ASR-5',serialNo:'S-14'});
 assert.equal(asset.assetNo,'CHAIR-014');
 assert.equal(asset.temporaryAssetNo,false);
 assert.equal(asset.holderId,'p1');
});

for (const role of ['store','owner','admin']) {
 test(role + ' can enter successive assets for one holder or room and correct them', () => {
  const data = sampleRegister();
  const actor = {...store, role};
  act(data,actor,'updateRoom','p1','Room 14');
  for (const holderId of ['p1','p1',null,null]) {
   const id = act(data,actor,'addAsset',{temporaryAssetNo:true,kind:'Chair',holderId,location:'Room 14'});
   act(data,actor,'updateAsset',id,{notes:'Checked'});
   const saved = visibleData(data,actor).assets.find(asset => asset.id === id);
   assert.equal(saved.holderId,holderId);
   assert.equal(saved.location,'Room 14');
   assert.equal(saved.notes,'Checked');
  }
 });
}

for (const approvalRequired of [false,true]) {
 test('storekeeper replacement follows approval setting ' + approvalRequired, () => {
  const data=sampleRegister();
  data.settings.assetApprovalRequired=approvalRequired;
  const original=act(data,store,'addAsset',{kind:'Chair',assetNo:'CHAIR-OLD',holderId:'p1'});
  const spare=act(data,store,'addAsset',{kind:'Chair',assetNo:'CHAIR-SPARE'});
  const draft={approvalRequired,assetId:original,toHolderId:'p1',room:'',requestType:'Change of asset',reason:'Replace damaged chair',replacementId:spare};
  const id=act(data,store,'saveAssetChange',draft);
  const request=data.assetRequests.find(row=>row.id===id);
  assert.equal(request.status,approvalRequired?'pending-approval':'saved');
  if(approvalRequired){
   assert.equal(data.assets.find(row=>row.id===original).holderId,'p1');
   act(data,incharge,'approveAssetRequest',id,'Verified');
  }
  assert.equal(data.assets.find(row=>row.id===original).holderId,null);
  assert.equal(data.assets.find(row=>row.id===spare).holderId,'p1');
 });
}

test('catalogues show one missing-value choice without modifying legacy asset records', () => {
 const data=sampleRegister();
 const asset=data.assets[0];
 asset.serialNo='Not applicable';
 asset.asr='N/A';
 data.catalogs={...data.catalogs,serials:['NA','N/A','Not applicable','Not available','SERIAL-1']};
 const view=visibleData(data,store);
 assert.deepEqual(view.catalogs.serials.filter(value=>/^(?:n\/?a|not (?:available|applicable))$/i.test(value)),['Not available']);
 assert.ok(view.catalogs.serials.includes('SERIAL-1'));
 assert.ok(view.catalogs.asrs.includes('Not available'));
 assert.equal(asset.serialNo,'Not applicable');
 assert.equal(act(data,store,'addCatalogOption','serials','NA'),'Not available');
 act(data,store,'updateAsset',asset.id,{serialNo:'N/A',asr:'Not applicable'});
 assert.equal(asset.serialNo,'Not available');
 assert.equal(asset.asr,'Not available');
});
