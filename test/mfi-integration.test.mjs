import test from 'node:test';
import assert from 'node:assert/strict';
import {fromOFF,fromFDC,totals} from '../public/core.mjs';
import {openMetabolicIndex} from '../public/metabolic-index-ui.mjs';
test('micronutrient units and missing data',()=>{
 const a=fromOFF({nutriments:{iodine_100g:.00015,phosphorus_100g:.1}});
 const b=fromFDC({foodNutrients:[{nutrientId:1099,unitName:'µg',value:400},{nutrientId:1100,unitName:'mg',value:20}]});
 assert.equal(a.nutrients.iodine,150);
 assert.equal(a.nutrients.phosphorus,100);
 assert.equal(b.nutrients.fluoride,400);
 assert.equal(totals([a,b]).iodine.missing,1);
});
test('assessment dialog renders both modes with a minimal DOM',()=>{
 const buttons=['QuickRead','Precision'].map(mode=>({dataset:{mode}}));
 const plan={};const dlg={querySelectorAll:s=>s==='[data-mode]'?buttons:[],querySelector:s=>s==='[data-plan]'?plan:s==='[data-file]'?{}:null,addEventListener(){},showModal(){}};
 globalThis.document={body:{append(){}},createElement:()=>dlg,querySelector:()=>null};
 try{
 openMetabolicIndex({getProfile:()=>({age:30})});
 assert.match(dlg.innerHTML,/data-age-form/);
 buttons[1].onclick();
 assert.match(dlg.innerHTML,/Start QuickRead/);
 plan.onclick();
 assert.match(dlg.innerHTML,/data-precision-form/);
 buttons[0].onclick();
 assert.match(dlg.innerHTML,/data-age-form/);
 }finally{delete globalThis.document}
});
