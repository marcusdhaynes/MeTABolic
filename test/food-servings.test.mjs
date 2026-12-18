import test from 'node:test';import assert from 'node:assert/strict';import {foodTitle,foodPortions,fdcPortions,fromOFF,servingFacts,foodUnits,foodQuantity,displayFoodAmount} from '../public/core.mjs';
test('title case and food-specific USDA portion',()=>{assert.equal(foodTitle('PIZZA HUT 12" CHEESE PIZZA, PAN CRUST'),'Pizza Hut 12" Cheese Pizza, Pan Crust');const p=fdcPortions({foodPortions:[{portionDescription:'1 slice',gramWeight:125},{amount:1,modifier:'cup',measureUnit:{name:'undetermined'},gramWeight:180},{portionDescription:'Quantity not specified',gramWeight:99}]});const food={nutrients:{kcal:280,protein:10},portions:p};const opts=foodPortions(food);assert.equal(opts[0].amount,125);assert.equal(opts[1].amount,180);assert.equal(opts.length,3);const f=servingFacts(food,opts[0],2,2000);assert.equal(f.nutrients.kcal,700);assert.equal(f.tabs,7);assert.equal(f.nutrients.protein,25)});
test('label portion and package use same units',()=>{const f=fromOFF({product_name:'PIZZA ROLLS',serving_size:'6 rolls (85 g)',serving_quantity:85,serving_quantity_unit:'g',product_quantity:510,product_quantity_unit:'g',nutriments:{'energy-kcal_100g':345}});assert.equal(foodPortions(f)[0].amount,85);assert.equal(foodPortions(f)[1].amount,510);assert.ok(Math.abs(servingFacts(f,foodPortions(f)[0],1,2000).tabs-2.9325)<1e-8)});
test('volume is not mislabeled as mass',()=>{const f=fromOFF({serving_size:'250 ml',serving_quantity:250,serving_quantity_unit:'ml',product_quantity:1000,product_quantity_unit:'ml',nutriments:{'energy-kcal_100g':40}});assert.equal(f.basisUnit,'mL');assert.equal(foodPortions(f)[0].unit,'mL');assert.equal(servingFacts(f,foodPortions(f)[0],1,2000).tabs,1)});
test('unknown serving clearly falls back to reference; no invented slice or cup',()=>{const f={nutrients:{kcal:274}};assert.equal(foodPortions(f)[0].kind,'reference');assert.equal(foodPortions(f)[0].amount,100);assert.equal(servingFacts(f,foodPortions(f)[0],1,null).tabs,2.74);assert.equal(servingFacts(f,foodPortions(f)[0],1,3300).tabs,2.74)});

test('all compatible measurements preserve energy and forbid invented density',()=>{const food={nutrients:{kcal:100},portions:[{label:'1 slice',amount:30,unit:'g',kind:'source'}]};assert.equal(foodQuantity(food,2,'portion:0').amount,60);assert.equal(foodQuantity(food,2,'oz','imperial').amount,56.69904625);assert.equal(foodQuantity(food,.1,'kg').amount,100);assert.equal(foodUnits(food).find(x=>x.key==='cup').kind,'conversion-required');assert.equal(foodQuantity(food,2,'cup','metric',150).amount,300);assert.throws(()=>foodQuantity(food,2,'cup'));assert.throws(()=>foodQuantity(food,1,'ml'));assert.throws(()=>foodQuantity(food,0,'g'));const drink={basisUnit:'mL',nutrients:{kcal:50}};assert.ok(Math.abs(foodQuantity(drink,2,'floz').amount-59.147059125)<1e-9);assert.equal(foodQuantity(drink,2,'cup-metric').amount,500);assert.equal(foodUnits(drink).find(x=>x.key==='g').kind,'conversion-required');assert.equal(displayFoodAmount(28.349523125,'g','imperial').value,1)});

test('meal search offers only the chosen measurement system',async()=>{
 const {foodSearchUnits}=await import('../public/core.mjs');
 const food={basisUnit:'g',portions:[{label:'Slice',amount:30,unit:'g'}]};
 for(const system of ['metric','imperial']){
  const units=foodSearchUnits(food,system);
  assert.ok(units.every(u=>!u.system||u.system===system));
  assert.ok(units.some(u=>u.key===(system==='metric'?'g':'oz')));
  assert.ok(!units.some(u=>u.key===(system==='metric'?'oz':'g')));
 }
});
