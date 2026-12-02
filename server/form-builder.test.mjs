import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleRegister} from '../src/lib/store/seed.ts';
import {applyAction} from './domain.mjs';
const admin={personId:'p_admin',name:'Administrator',role:'admin'};
const store={personId:'p5',name:'Storekeeper',role:'store'};
const run=(d,u,action,...args)=>applyAction(d,u,action,args);

test('only administrators configure optional built-in fields, with identity and stock fields protected',()=>{
 const d=sampleRegister();
 assert.throws(()=>run(d,store,'saveBuiltinVisibility',{entity:'asset',key:'asr',kind:'CPU',visible:false}),/administrators/);
 assert.throws(()=>run(d,admin,'saveBuiltinVisibility',{entity:'asset',key:'assetNo',kind:'CPU',visible:false}),/cannot be configured/);
 assert.throws(()=>run(d,admin,'saveBuiltinVisibility',{entity:'inventory',key:'qty',kind:'',visible:false}),/cannot be configured/);
 run(d,admin,'saveBuiltinVisibility',{entity:'asset',key:'asr',kind:'CPU',visible:false});
 const a=d.assets.find(x=>x.kind==='CPU');const before=a.asr;
 run(d,store,'updateAsset',a.id,{notes:'Reviewed'});
 assert.equal(a.asr,before);assert.equal(d.builtinFields[0].visible,false);
 run(d,admin,'saveBuiltinVisibility',{entity:'asset',key:'asr',kind:'cpu',visible:true});
 assert.equal(d.builtinFields.length,1);assert.equal(d.builtinFields[0].visible,true);
});

test('custom fields save and edit correctly, preserve hidden values, and enforce type-specific requirements',()=>{
 const d=sampleRegister();
 const warranty=run(d,admin,'saveFormField',{entity:'asset',kind:'Laptop',label:'Warranty',type:'date',required:true});
 assert.throws(()=>run(d,store,'addAsset',{assetNo:'CF-1',kind:'Laptop',customFields:{}}),/Warranty/);
 assert.throws(()=>run(d,store,'addAsset',{assetNo:'CF-1',kind:'Laptop',customFields:{[warranty]:'2026-02-30'}}),/valid date/);
 const id=run(d,store,'addAsset',{assetNo:'CF-1',kind:'Laptop',customFields:{[warranty]:'2027-01-20'}});
 assert.equal(d.assets.find(a=>a.id===id).customFields[warranty],'2027-01-20');
 assert.throws(()=>run(d,admin,'saveFormField',{entity:'asset',kind:'laptop',label:'warranty',type:'text'}),/already exists/);
 const f=d.formFields.find(x=>x.id===warranty);run(d,admin,'saveFormField',{...f,enabled:false});
 run(d,store,'updateAsset',id,{customFields:{},notes:'Checked'});
 assert.equal(d.assets.find(a=>a.id===id).customFields[warranty],'2027-01-20');
 const weight=run(d,admin,'saveFormField',{entity:'inventory',kind:'Test category',label:'Weight',type:'number',required:true});
 const item=run(d,store,'addItem',{name:'Config item',category:'Test category',unit:'nos',minQty:1,customFields:{[weight]:'12'}});
 run(d,store,'updateItem',item,{customFields:{[weight]:'15'}});
 assert.equal(d.items.find(i=>i.id===item).customFields[weight],'15');
 assert.throws(()=>run(d,store,'updateItem',item,{customFields:{[weight]:'bad'}}),/valid number/);
 assert.equal(d.items.find(i=>i.id===item).customFields[weight],'15');
 const other=run(d,store,'addItem',{name:'Other config item',category:'Other',unit:'nos',minQty:1});
 assert.throws(()=>run(d,store,'updateItem',other,{category:'Test category'}),/Weight/);
 assert.equal(d.items.find(i=>i.id===other).category,'Other');
});
