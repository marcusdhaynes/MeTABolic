import test from 'node:test';
import assert from 'node:assert/strict';
import {rankVisualMatches,resizeIngredient,replaceIngredient} from '../public/meal-vision.mjs';
const item={id:'one',date:'2026-12-18',name:'Rice',source:'USDA',grams:100,basisUnit:'g',meal:'Lunch',nutrients:{kcal:130,protein:2.7,fat:null},serving:{amount:100,unit:'g'}};
test('close visual matches and non-food are explicitly uncertain',()=>{
 const mixed=rankVisualMatches([{label:'fried rice',score:.42},{label:'rice',score:.38},{label:'rice',score:.3},{label:'invented label',score:.99}]);
 assert.equal(mixed.uncertain,true);assert.deepEqual(mixed.candidates.map(x=>x.label),['fried rice','rice']);
 assert.equal(rankVisualMatches([{label:'empty plate',score:.95},{label:'rice',score:.02}]).nonFood,true);
 assert.equal(rankVisualMatches([{label:'pizza',score:.8},{label:'sandwich',score:.1}]).uncertain,false);
});
test('portion changes preserve missing nutrients and scale all known values',()=>{
 const next=resizeIngredient(item,150);assert.equal(next.nutrients.kcal,195);assert.ok(Math.abs(next.nutrients.protein-4.05)<1e-9);assert.equal(next.nutrients.fat,null);assert.equal(next.servings,1.5);assert.equal(item.grams,100);assert.throws(()=>resizeIngredient(item,0));
});
test('ingredient replacement uses verified food basis, resets old identity, preserves journal linkage',()=>{
 const next=replaceIngredient({...item,slotId:'slot',barcode:'old'},{name:'Milk',basisUnit:'mL',source:'USDA',nutrients:{kcal:60,protein:3}},200);
 assert.equal(next.id,'one');assert.equal(next.slotId,'slot');assert.equal(next.barcode,'');assert.equal(next.basisUnit,'mL');assert.equal(next.nutrients.kcal,120);assert.equal(next.nutrients.fat,null);
 assert.throws(()=>replaceIngredient(item,{name:'Unknown',nutrients:{}},100));
});
