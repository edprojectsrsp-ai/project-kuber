import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleRegister } from '../src/lib/store/seed.ts';
import { applyAction,visibleData } from './domain.mjs';
const store={personId:'p5',name:'Storekeeper',role:'store'},employee={personId:'p1',name:'Employee',role:'employee'};
const admin={...store,role:'admin'};
const run=(d,a,args,u=store)=>applyAction(d,u,a,args);

test('editing stock cannot create duplicate identities or partially mutate a rejected item',()=>{
 const d=sampleRegister();
 const first=run(d,'addItem',[{name:'Duplicate check paper',make:'Brand',unit:'ream',qty:0}]);
 const second=run(d,'addItem',[{name:'Other check paper',make:'Brand',unit:'ream',qty:0}]);
 const original=structuredClone(d.items.find(i=>i.id===second));
 assert.throws(()=>run(d,'updateItem',[second,{name:'  DUPLICATE   CHECK PAPER ',make:'brand',unit:'REAM'}]),/already exist/);
 assert.deepEqual(d.items.find(i=>i.id===second),original);
 run(d,'updateItem',[first,{name:'Duplicate check paper',icon:'paper'}]);
 assert.equal(d.items.find(i=>i.id===first).icon,'paper');
});

test('catalogue additions reuse the canonical case of existing and built-in options',()=>{
 const d=sampleRegister();
 assert.equal(run(d,'addCatalogOption',['makes','hp']),'HP');
 assert.equal(run(d,'addCatalogOption',['acTypes','split']),'Split');
 run(d,'addCatalogOption',['materials','Fabric']);
 assert.equal(run(d,'addCatalogOption',['materials','fabric']),'Fabric');
 assert.deepEqual(d.catalogs.materials,['Fabric']);
});

test('a stock receipt cannot overflow a safe whole-number balance',()=>{
 const d=sampleRegister(),i=d.items[0];i.qty=Number.MAX_SAFE_INTEGER;
 const moves=d.moves.length;
 assert.throws(()=>run(d,'receiveStock',[i.id,1,'Overflow']),/whole number/);
 assert.equal(i.qty,Number.MAX_SAFE_INTEGER);assert.equal(d.moves.length,moves);
});
test('direct issue, recipient receipt and retry protection',()=>{const d=sampleRegister(),i=d.items[0],before=i.qty;const request=run(d,'createSlip',[{personId:'p2',lines:[{itemId:i.id,qty:1}],purpose:'Test'}],employee);const s=d.slips.find(s=>s.id===request);assert.equal(s.personId,'p1');assert.throws(()=>run(d,'approveSlip',[request],employee),/storekeeper/);run(d,'issueSlip',[request]);assert.equal(i.qty,before-1);assert.throws(()=>run(d,'issueSlip',[request]));assert.throws(()=>run(d,'confirmSlip',[request]),/requesting employee/);run(d,'confirmSlip',[request],employee);assert.equal(s.status,'closed');assert.equal(i.qty,before-1);});
test('duplicate request lines aggregate before availability check',()=>{const d=sampleRegister(),i=d.items[0];i.qty=5;const request=run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:4},{itemId:i.id,qty:4}]}]);assert.throws(()=>run(d,'approveSlip',[request]),/Not enough/);assert.equal(i.qty,5);});
test('invalid quantities and direct balance editing are rejected',()=>{const d=sampleRegister(),i=d.items[0];for(const q of [-1,0,1.5,Infinity,NaN])assert.throws(()=>run(d,'receiveStock',[i.id,q,'Test']));assert.throws(()=>run(d,'updateItem',[i.id,{qty:999}]));});
test('assets have unique tags and audit displacement remains unverified',()=>{const d=sampleRegister();d.assets.filter(a=>a.kind==='CPU'&&['p1','p2'].includes(a.holderId)).forEach(a=>{a.holderId=null;});const a=run(d,'addAsset',[{assetNo:'CPU-TEST-A',kind:'CPU',holderId:'p1',location:'101'}]),b=run(d,'addAsset',[{assetNo:'CPU-TEST-B',kind:'CPU',holderId:'p2',location:'102'}]);assert.throws(()=>run(d,'addAsset',[{assetNo:'cpu-test-a',kind:'CPU',holderId:null}]));run(d,'startAudit',[]);run(d,'auditAssign',[a,'p2','102'],admin);assert.equal(d.assets.find(x=>x.id===a).holderId,'p2');assert.equal(d.assets.find(x=>x.id===b).holderId,null);assert.equal(d.assets.find(x=>x.id===b).status,'unallocated');assert.equal(d.audit.results[b],'needs-review');assert.throws(()=>run(d,'finishAudit',['']),/unchecked/);run(d,'finishAudit',['Unvisited rooms require follow-up']);assert.throws(()=>run(d,'markAudit',[a,'verified']),/Start an audit/);});
test('swapping preserves asset identity and exchanges assignments',()=>{const d=sampleRegister();d.assets.filter(a=>a.kind==='Monitor'&&['p1','p2'].includes(a.holderId)).forEach(a=>{a.holderId=null;});const a=run(d,'addAsset',[{assetNo:'SWAP-A',kind:'Monitor',make:'Dell',holderId:'p1',location:'101'}]),b=run(d,'addAsset',[{assetNo:'SWAP-B',kind:'Monitor',make:'HP',holderId:'p2',location:'102'}]);run(d,'swapAssets',[a,b,'Swap'],admin);const first=d.assets.find(x=>x.id===a);assert.equal(first.assetNo,'SWAP-A');assert.equal(first.make,'Dell');assert.equal(first.holderId,'p2');assert.equal(first.location,d.people.find(p=>p.id==='p2').room);});
test('employee sees own records and cannot change stock or settings',()=>{const d=sampleRegister();assert.throws(()=>run(d,'receiveStock',[d.items[0].id,1,'Test'],employee),/storekeeper/);const view=visibleData(d,employee);assert.ok(view.slips.every(s=>s.personId==='p1'));assert.ok(view.assets.every(a=>a.holderId==='p1'));assert.equal(view.people.length,1);assert.equal(view.moves.length,0);});
test('retirement requires handover and remains one operation',()=>{const d=sampleRegister();assert.throws(()=>run(d,'updatePerson',['p1',{status:'retired'}],admin),/handover/);run(d,'retirePerson',['p1',{}],admin);assert.equal(d.people.find(p=>p.id==='p1').status,'retired');assert.ok(d.assets.every(a=>a.holderId!=='p1'));});
test('downward stock counts require independent administrator approval',()=>{const d=sampleRegister(),i=d.items[0],before=i.qty;d.settings.stockCorrectionApprovalRequired=true;const result=run(d,'adjustStock',[i.id,before-1,'Shelf count']);assert.equal(result.pending,true);assert.equal(i.qty,before);assert.throws(()=>run(d,'reviewStockCorrection',[result.id,'approve']),/administrator/);run(d,'reviewStockCorrection',[result.id,'approve'],{...admin,personId:'p_admin'});assert.equal(i.qty,before-1);assert.equal(d.moves[0].type,'out');assert.throws(()=>run(d,'reviewStockCorrection',[result.id,'approve'],{...admin,personId:'p_admin'}),/already/);assert.throws(()=>run(d,'adjustStock',[i.id,0,'']),/reason/);});
test('import validates personnel references and unique numbers',()=>{const d=sampleRegister();run(d,'importRows',[{kind:'people',rows:[{personnel_no:'TEST-P',name:'Test Person'}]}],admin);run(d,'importRows',[{kind:'assets',rows:[{asset_no:'TEST-CPU',type:'CPU',brand:'Dell',holder_pno:'TEST-P'}]}]);assert.equal(d.assets[0].holderId,d.people[0].id);assert.throws(()=>run(d,'importRows',[{kind:'assets',rows:[{asset_no:'TEST-CPU-2',type:'CPU',holder_pno:'unknown'}]}]),/Unknown personnel/);});

test('asset rooms follow their holders and store transfers require approval',()=>{
 const d=sampleRegister();run(d,'updateRoom',['p1','Room 301'],admin);
 const a=d.assets.find(a=>a.holderId==='p1');
 d.assets.filter(x=>x.holderId==='p2'&&x.kind===a.kind).forEach(x=>{x.holderId=null;});
 run(d,'updateRoom',['p2','Room 402'],admin);
 const request=run(d,'transferAsset',[a.id,'p2','Transfer']);
 assert.equal(a.holderId,'p1');assert.equal(a.location,'Room 301');
 run(d,'approveAssetRequest',[request,'Approved'],{...admin,personId:'p_admin'});
 assert.equal(a.location,'Room 402');
 assert.throws(()=>run(d,'updateAsset',[a.id,{location:'Unauthorised room'}]),/change request/);
 assert.throws(()=>run(d,'updateAsset',[a.id,{location:'Separate room'}],admin),/person’s room/);
 run(d,'updateRoom',['p2','Separate room'],admin);
 run(d,'receiveStock',[d.items[0].id,1,'Check']);
 assert.equal(a.location,'Separate room');
 const returned=run(d,'transferAsset',[a.id,null,'Return','Rack B']);
 run(d,'approveAssetRequest',[returned,'Approved'],{...admin,personId:'p_admin'});
 assert.equal(a.location,'Rack B');
});

test('partial approval reserves stock, issues only the approved quantity and cancellation releases it',()=>{const d=sampleRegister(),i=d.items[0];i.qty=2;const make=()=>run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:2}]}]);const a=make(),b=make();run(d,'approveSlip',[a,[{itemId:i.id,qty:1}],'One bundle for now']);let view=visibleData(d,store);assert.equal(i.qty,2);assert.equal(view.items[0].availableQty,1);assert.equal(view.items[0].reservedQty,1);assert.throws(()=>run(d,'approveSlip',[b,[{itemId:i.id,qty:2}]]),/unreserved/);run(d,'approveSlip',[b,[{itemId:i.id,qty:1}]]);assert.equal(visibleData(d,store).items[0].availableQty,0);run(d,'issueSlip',[a]);assert.equal(i.qty,1);const line=d.slips.find(s=>s.id===a).lines[0];assert.equal(line.qty,2);assert.equal(line.approvedQty,1);assert.equal(line.issuedQty,1);run(d,'cancelSlip',[b]);assert.equal(visibleData(d,store).items[0].availableQty,1);run(d,'confirmSlip',[a],employee);assert.equal(i.qty,1);});
test('approval rejects excess, fractional, negative, empty and mismatched line quantities',()=>{const d=sampleRegister(),i=d.items[0];i.qty=10;const a=run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:2}]}]);for(const qty of [-1,1.2,3,0])assert.throws(()=>run(d,'approveSlip',[a,[{itemId:i.id,qty}]]));assert.throws(()=>run(d,'approveSlip',[a,[{itemId:'unknown',qty:1}]]));assert.equal(d.slips.find(s=>s.id===a).status,'open');});
test('stock count cannot consume quantities reserved for approved requests',()=>{const d=sampleRegister(),i=d.items[0];i.qty=5;const a=run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:3}]}]);run(d,'approveSlip',[a]);assert.throws(()=>run(d,'adjustStock',[i.id,2,'Shelf check']),/reserved/);assert.equal(i.qty,5);});

test('owner can edit before issue, duplicate lines aggregate, other users and post-issue edits fail',()=>{const d=sampleRegister(),i=d.items[0];i.qty=5;const request=run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:1}]}],employee);assert.throws(()=>run(d,'updateSlip',[request,{lines:[{itemId:i.id,qty:2}]}],store),/own/);run(d,'updateSlip',[request,{purpose:'Revised',lines:[{itemId:i.id,qty:1},{itemId:i.id,qty:2}]}],employee);let s=d.slips.find(s=>s.id===request);assert.equal(s.lines.length,1);assert.equal(s.lines[0].qty,3);assert.equal(s.purpose,'Revised');assert.equal(i.qty,5);run(d,'issueSlip',[request,[{itemId:i.id,qty:2}],'One short']);assert.equal(i.qty,3);assert.equal(s.lines[0].qty,3);assert.equal(s.lines[0].issuedQty,2);assert.equal(d.moves[0].qty,2);assert.throws(()=>run(d,'updateSlip',[request,{lines:[{itemId:i.id,qty:1}]}],employee),/no longer be edited/);});
test('direct partial issue enforces availability and does not consume another reservation',()=>{const d=sampleRegister(),i=d.items[0];i.qty=3;const create=()=>run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:3}]}],employee);const a=create(),b=create();run(d,'approveSlip',[a,[{itemId:i.id,qty:2}]]);assert.throws(()=>run(d,'issueSlip',[b,[{itemId:i.id,qty:2}]]),/Not enough/);assert.equal(i.qty,3);run(d,'issueSlip',[b,[{itemId:i.id,qty:1}]]);assert.equal(i.qty,2);run(d,'issueSlip',[a]);assert.equal(i.qty,0);});
test('storekeeper, store owner and administrator can add and edit users',()=>{
 const d=sampleRegister();
 const owner={personId:'p2',name:'Store Owner',role:'owner'};
 d.settings.edprojectsAdminPersonId='p_admin';
 for(const actor of [store,owner,admin]){
  const id=run(d,'addPerson',[{personnelNo:'QA-'+actor.role,name:'New user',room:'204'}],actor);
  run(d,'updatePerson',[id,{name:'Edited user',designation:'Engineer',email:'user@example.com'}],actor);
  assert.equal(visibleData(d,actor).people.find(p=>p.id===id).email,'user@example.com');
  assert.throws(()=>run(d,'addPerson',[{personnelNo:'edprojects',name:'Reserved'}],actor),/reserved/);
 }
 for(const actor of [store,owner]){
  assert.throws(()=>run(d,'updatePerson',['p1',{personnelNo:'Replacement login'}],actor),/administrator/);
  assert.throws(()=>run(d,'updatePerson',['p1',{status:'retired'}],actor),/administrator/);
  assert.throws(()=>run(d,'retirePerson',['p1',{}],actor),/administrator/);
 }
 assert.throws(()=>run(d,'addPerson',[{personnelNo:'QA-employee',name:'Denied'}],employee),/storekeeper/);
 assert.throws(()=>run(d,'updatePerson',['p1',{name:'Denied'}],employee),/storekeeper/);
 assert.throws(()=>run(d,'importRows',[{kind:'people',rows:[]}]),/administrator/);
 run(d,'updateRoom',['p1','204'],owner);
 assert.equal(d.people.find(p=>p.id==='p1').room,'204');
});
test('catalogue options persist and icons and minimum quantities validate',()=>{const d=sampleRegister();run(d,'addCatalogOption',['makes','New Brand']);run(d,'addCatalogOption',['makes','new brand']);assert.equal(d.catalogs.makes.length,1);assert.ok(visibleData(d,store).catalogs.makes.includes('New Brand'));const id=run(d,'addItem',[{name:'New paper',make:'New Brand',unit:'ream',minQty:1,qty:4,icon:'paper'}]);assert.equal(d.items.find(i=>i.id===id).icon,'paper');assert.throws(()=>run(d,'updateItem',[id,{minQty:0}]));assert.throws(()=>run(d,'addItem',[{name:'New paper',make:'New Brand',unit:'ream',minQty:1}]),/already exist/);assert.throws(()=>run(d,'addCatalogOption',['makes','Employee brand'],employee),/storekeeper/);});


test('stock correction rejects stale counts and leaves balance unchanged',()=>{const d=sampleRegister(),i=d.items[0],before=i.qty;d.settings.stockCorrectionApprovalRequired=true;const r=run(d,'adjustStock',[i.id,before-1,'Count']);run(d,'receiveStock',[i.id,2,'Delivery']);assert.throws(()=>run(d,'reviewStockCorrection',[r.id,'approve'],{...admin,personId:'p_admin'}),/Stock changed/);assert.equal(i.qty,before+2);run(d,'reviewStockCorrection',[r.id,'reject'],{...admin,personId:'p_admin'});assert.equal(d.stockCorrections[0].status,'rejected');});


test('stock correction approval defaults off and only an administrator can change it',()=>{const d=sampleRegister(),i=d.items[0],before=i.qty;assert.throws(()=>run(d,'adjustStock',[i.id,before-1,'Count'],admin),/storekeeper/);assert.throws(()=>run(d,'updateSettings',[{stockCorrectionApprovalRequired:true}]),/administrator/);const r=run(d,'adjustStock',[i.id,before-1,'Count']);assert.equal(r.pending,false);assert.equal(i.qty,before-1);});

test('inventory deactivation retains history, requires zero stock and resolved requests, and can be reversed',()=>{
 const d=sampleRegister(),i=d.items[0]; d.slips=[]; d.moves=[]; i.qty=2;
 assert.throws(()=>run(d,'deactivateItem',[i.id]),/zero stock/);
 run(d,'adjustStock',[i.id,0,'Physical count']);
 const request=run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:1}]}],employee);
 assert.throws(()=>run(d,'deactivateItem',[i.id]),/open requests/);
 run(d,'cancelSlip',[request],employee);
 assert.throws(()=>run(d,'deactivateItem',[i.id],employee),/storekeeper/);
 run(d,'deactivateItem',[i.id]); assert.equal(i.inactive,true);assert.equal(d.moves[0].qty,2);
 assert.throws(()=>run(d,'receiveStock',[i.id,1,'delivery']),/deactivated/);
 assert.throws(()=>run(d,'createSlip',[{personId:'p1',lines:[{itemId:i.id,qty:1}]}],employee),/deactivated/);
 run(d,'reactivateItem',[i.id]);run(d,'receiveStock',[i.id,3,'delivery']);assert.equal(i.qty,3);assert.equal(d.moves.length>=2,true);
});

test('receipt corrections preserve the register, adjust balance and honor reduction approval',()=>{
 const d=sampleRegister(),i=d.items[0];d.slips=[];d.moves=[];i.qty=0;
 run(d,'receiveStock',[i.id,10,'Delivery']);const receipt=d.moves[0];
 assert.throws(()=>run(d,'correctStockReceipt',[receipt.id,9,'Typo'],employee),/storekeeper/);
 run(d,'correctStockReceipt',[receipt.id,8,'Typo']);assert.equal(i.qty,8);assert.equal(receipt.qty,10);assert.equal(d.moves[0].correctionOf,receipt.id);
 d.settings.stockCorrectionApprovalRequired=true;const pending=run(d,'correctStockReceipt',[receipt.id,5,'Recount']);assert.equal(pending.pending,true);assert.equal(i.qty,8);
 run(d,'reviewStockCorrection',[d.stockCorrections[0].id,'approve'],{...admin,personId:'p_admin'});assert.equal(i.qty,5);assert.equal(d.moves[0].correctionTo,5);
 run(d,'correctStockReceipt',[receipt.id,7,'Found two']);assert.equal(i.qty,7);assert.equal(d.moves[0].type,'in');
 assert.throws(()=>run(d,'correctStockReceipt',[d.moves[0].id,1,'Invalid']),/Only stock receipts/);
});


test('stock numbers are unique and receipt reference and quantity corrections respect all three roles',()=>{
 const d=sampleRegister();d.slips=[];d.moves=[];d.stockCorrections=[];const i=d.items[0];i.qty=0;
 run(d,'updateItem',[i.id,{stockNo:'ST-123'}]);assert.equal(i.stockNo,'ST-123');
 assert.throws(()=>run(d,'updateItem',[d.items[1].id,{stockNo:'st-123'}]),/Stock number already exists/);
 run(d,'receiveStock',[i.id,10,'REF-1']);const receipt=d.moves[0];
 const owner={personId:'owner1',name:'Owner',role:'owner'};
 run(d,'correctStockReceipt',[receipt.id,10,'Reference typo','REF-2'],owner);assert.equal(receipt.reference,'REF-2');assert.equal(receipt.referenceHistory[0].from,'REF-1');
 run(d,'correctStockReceipt',[receipt.id,8,'Quantity typo','REF-3'],admin);assert.equal(i.qty,8);assert.equal(receipt.reference,'REF-3');
 d.settings.stockCorrectionApprovalRequired=true;run(d,'correctStockReceipt',[receipt.id,6,'Recount','REF-4'],owner);assert.equal(receipt.reference,'REF-3');assert.equal(i.qty,8);
 run(d,'reviewStockCorrection',[d.stockCorrections[0].id,'approve'],{...admin,personId:'p_admin'});assert.equal(receipt.reference,'REF-4');assert.equal(i.qty,6);
 assert.equal(visibleData(d,owner).moves.length,d.moves.length);
});
