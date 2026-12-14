import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {CORE_BY_ID,CORE_FAMILIES,coreMovement} from '../public/fitness-taxonomy.mjs';import {adaptiveFacets,filterMovement,facetOptions,selectMovement,reconcileMovement,movementAttributes,filterPictogram,equipmentPictogram,pictogramChoices,workoutPictogram,WORKOUT_PICKER_LABELS} from '../public/fitness-facets.mjs';import {exerciseMatrix,EQUIPMENT_TOGGLES} from '../public/fitness-search.mjs';
const rows=JSON.parse(readFileSync(new URL('./fixtures/movement-catalog.json',import.meta.url)));
test('all 880 pinned records map exactly once to 32 roots, with no hidden or duplicate leaf',()=>{assert.equal(rows.length,880);assert.equal(new Set(rows.map(x=>x.id)).size,880);assert.equal(Object.keys(CORE_BY_ID).length,880);assert.equal(CORE_FAMILIES.length,32);const matrix=exerciseMatrix(rows);assert.equal(matrix.length,32);const leaves=matrix.flatMap(x=>x.variants);assert.equal(leaves.length,880);assert.equal(new Set(leaves.map(x=>x.id)).size,880);assert.ok(leaves.every(x=>CORE_FAMILIES.some(f=>f.name===x.family)));});
test('every record can be reached by exact ID and every attribute on its path',()=>{const groups=exerciseMatrix(rows);for(const g of groups)for(const e of g.variants){const a=movementAttributes(e);let selected={};for(const {fields} of adaptiveFacets(g.variants))for(const f of fields){const v=a[f.key][0];selected=selectMovement(g.variants,selected,f.key,v);assert.ok(filterMovement(g.variants,selected).some(x=>x.id===e.id));}selected=selectMovement(g.variants,selected,'specific',String(e.id));assert.deepEqual(filterMovement(g.variants,selected).map(x=>x.id),[e.id]);}});
test('cross-filter options never offer a combination with no records',()=>{const g=rows.filter(x=>coreMovement(x)==='Press');const chest={bodyGroup:'Chest'};for(const group of adaptiveFacets(g,chest))for(const f of group.fields)for(const o of f.options)assert.ok(filterMovement(g,{...chest,[f.key]:o.value}).length>0);assert.ok(facetOptions(g,chest,'equipment').length>1);assert.deepEqual(reconcileMovement(g,{equipment:'Nonexistent'}),{});});
test('explicit semantic examples and future unknowns',()=>{const map=Object.fromEntries(rows.map(e=>[e.name,coreMovement(e)]));for(const [n,f] of [['Barbell Bench Press - Medium Grip','Press'],['Barbell Deadlift','Deadlift / Hinge'],['Clean Deadlift','Deadlift / Hinge'],['Snatch Pull','Pull'],['Kipping Muscle Up','Combination'],['Calf Press','Raise'],['Barbell Curl','Curl'],['Bicycling','Cycle'],['Calves-SMR','Release'],['90/90 Hamstring','Stretch']])assert.equal(map[n],f,n);assert.equal(coreMovement({name:'Future unknown movement'}),'Unclassified');});
test('singleton filters are hidden; selected filters remain editable',()=>{const g=rows.filter(x=>x.name==='Barbell Deadlift');assert.equal(adaptiveFacets(g).length,0);assert.ok(adaptiveFacets(g,{equipment:'Barbell'}).some(x=>x.group==='Equipment'));});

test('every current non-equipment menu choice has a distinct pictogram, including Any and unknown',()=>{
 for(const key of ['position','angle','direction','placement','grip','gripWidth','stance','category']){
  const values=['',...facetOptions(rows,{},key).map(o=>o.value)];
  const signatures=values.map(v=>filterPictogram(key,v).replace(/steel-[a-zA-Z0-9_-]+/g,'steel'));
  assert.ok(signatures.every(s=>s.startsWith('<svg')&&s.includes('</svg>')),key);
  assert.equal(new Set(signatures).size,values.length,key+' icon collision: '+values.join(', '));
 }
});
test('merged grip choices independently constrain orientation and spacing',()=>{
 const row={id:'fixture-grip',name:'Wide Grip Overhand Barbell Row',equipment:'barbell',primaryMuscles:['middle back'],secondaryMuscles:[]};
 assert.equal(filterMovement([row],{grip:'Overhand',gripWidth:'Wide'}).length,1);
 assert.equal(filterMovement([row],{grip:'Underhand',gripWidth:'Wide'}).length,0);
});

test('All uses an inclusive checked-list pictogram instead of a generic grid',()=>{
 const svg=filterPictogram('position','');assert.match(svg,/M32 17l4 4 7-8/);assert.match(svg,/viewBox="-4 -4 104 72"/);assert.notEqual(svg,filterPictogram('position','Standing'));
});

test('all twelve equipment illustrations are distinct scalable vector paths',()=>{
 const icons=EQUIPMENT_TOGGLES.map(([id])=>equipmentPictogram(id));
 assert.equal(icons.length,12);assert.ok(icons.every(s=>s.includes('<svg')&&s.includes('viewBox=')&&!s.includes('<image')));
 assert.equal(new Set(icons.map(s=>s.replace(/equipment-steel-[a-z0-9-]+/g,'steel'))).size,12);
});

test('all recorded menu values have explicitly authored artwork, not a fallback',()=>{
 const choices=pictogramChoices();
 for(const key of ['position','angle','direction','placement','grip','gripWidth','stance','category']){
  for(const {value} of facetOptions(rows,{},key)){
   if(/^not (specified|recorded)$/i.test(value))continue;
   assert.ok(choices[key].includes(value),key+': '+value);
  }
 }
});
test('every pose and direction shows a complete articulated figure with connected torso and four limbs',()=>{
 for(const key of ['position','direction'])for(const value of pictogramChoices()[key]){
  const svg=filterPictogram(key,value);
  assert.ok(svg.includes('data-figure="complete"'),value);
  assert.ok((svg.match(/<path /g)||[]).length>=13,value);
 }
});

test('multi-select OR within facets, AND across facets, and explicit none',()=>{const fixture=[{id:'1',name:'Standing Barbell Curl',equipment:'barbell',category:'strength'},{id:'2',name:'Seated Dumbbell Curl',equipment:'dumbbell',category:'strength'},{id:'3',name:'Standing Stretch',equipment:'body only',category:'stretching'}];assert.deepEqual(filterMovement(fixture,{position:['Standing','Seated'],category:['Strength']}).map(x=>x.id),['1','2']);assert.equal(filterMovement(fixture,{position:[]}).length,0);assert.equal(filterMovement(fixture,{}).length,3);assert.equal(facetOptions(fixture,{position:[]},'position').length,2);assert.equal(filterMovement(fixture,{position:'Standing'}).length,2)});

test('workout picker shares the filter steel artwork and has exactly nine distinct icons',()=>{assert.deepEqual(WORKOUT_PICKER_LABELS,['Full','Upper','Lower','Arms','Legs','Chest','Core','Cardio','Stretch']);const icons=WORKOUT_PICKER_LABELS.map(workoutPictogram);assert.ok(icons.every(x=>x.includes('class="fit-filter-pictogram"')&&x.includes('data-figure="complete"')&&x.includes('stop-color="#f6fbff"')&&x.includes('viewBox="-4 -4 104 72"')));assert.equal(new Set(icons.map(x=>x.replace(/workout-steel-[a-z]+/g,'steel'))).size,9);assert.throws(()=>workoutPictogram('Push'));});
