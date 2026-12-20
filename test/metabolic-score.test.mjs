import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fviScore,foodAspects,combineFactors,recoveryScore,interactionModeration,fviReferences,foodLight,foodLights} from '../public/metabolic-score.mjs';
import {evaluateThreeFactor} from '../public/metabolic-index.mjs';
import {normalize,totals} from '../public/core.mjs';

const profile={sex:'male',age:30,weight:70};
const rich=normalize({kcal:2000,protein:56,fiber:38,calcium:1000,iron:8,magnesium:400,potassium:3400,zinc:11,vitaminC:90,vitaminD:15,vitaminB12:2.4,folate:400,vitaminA:900,vitaminE:15,vitaminK:120,thiamin:1.2,riboflavin:1.3,niacin:16,pantothenicAcid:5,vitaminB6:1.3,biotin:30,phosphorus:700,copper:.9,manganese:2.3,selenium:55,iodine:150,choline:550,fluoride:4000,chloride:2300,chromium:35,molybdenum:45,linoleicAcid:17,alphaLinolenicAcid:1.6,water:2000,histidine:.7,isoleucine:1.4,leucine:2.73,lysine:2.1,methionine:1.05,phenylalanine:1.75,threonine:1.05,tryptophan:.28,valine:1.82,sodium:1000,saturatedFat:10,addedSugar:10,transFat:0});
const item=nutrients=>({nutrients});

test('FVI references include the tracked amino acids and water',()=>{
 const refs=fviReferences(profile);
 for(const k of ['histidine','isoleucine','leucine','lysine','methionine','phenylalanine','threonine','tryptophan','valine','water'])assert.ok(refs[k]>0,k);
 assert.ok(Object.keys(refs).length>=42);
});

test('a nutritionally complete food scores 100 individually',()=>{
 const r=fviScore([item(rich)],profile);
 assert.equal(r.score,100);
 assert.ok(r.coverage>.9);
});

test('sugar+fat+salt together are worse than the sum of independent penalties',()=>{
 const base={kcal:2000,protein:56,fiber:38,calcium:1000,iron:8,magnesium:400,potassium:3400,zinc:11,vitaminC:90,vitaminD:15,vitaminB12:2.4,folate:400};
 const sugarOnly=fviScore([item(normalize({...base,addedSugar:75}))],profile);
 const fatOnly=fviScore([item(normalize({...base,saturatedFat:33.3}))],profile);
 const saltOnly=fviScore([item(normalize({...base,sodium:3450}))],profile);
 const allThree=fviScore([item(normalize({...base,addedSugar:75,saturatedFat:33.3,sodium:3450}))],profile);
 // Each single excess leaves moderation partly intact; all three together
 // trigger the interaction term and score strictly lower than any single one.
 assert.ok(allThree.score<sugarOnly.score&&allThree.score<fatOnly.score&&allThree.score<saltOnly.score);
 const inter=interactionModeration(totals([item(normalize({addedSugar:75,saturatedFat:33.3,sodium:3450}))]),1);
 assert.ok(inter.factor<1);
 const single=interactionModeration(totals([item(normalize({addedSugar:75}))]),1);
 assert.equal(single.factor,1);
});

test('food aspects cover protein/amino acids, vitamins, minerals, moderation',()=>{
 const a=foodAspects([item(rich)],profile);
 for(const k of ['Protein & Amino Acids','Fiber','Vitamins','Minerals','Essential Fats','Hydration','Moderation'])assert.equal(a[k],100,k);
});

test('score is always provided when only one factor has data',()=>{
 const r=combineFactors({energy:.8,recovery:NaN,nourishment:NaN});
 assert.ok(Number.isFinite(r.score));
 assert.deepEqual(r.estimated.sort(),['nourishment','recovery']);
 assert.equal(combineFactors({}).score,null);
});

test('factors interact pairwise before combining',()=>{
 // Same energy, but low recovery+nourishment must drag the result below
 // the result with high recovery+nourishment.
 const supported=combineFactors({energy:.6,recovery:1,nourishment:1});
 const dragged=combineFactors({energy:.6,recovery:.1,nourishment:.1});
 assert.ok(dragged.score<supported.score);
 assert.ok(dragged.factors.energy<supported.factors.energy);
});

test('recovery uses sleep quality, with duration fallback',()=>{
 const withQuality=recoveryScore({sleepHours:7,sleepQuality:20,hydration:NaN});
 const fallback=recoveryScore({sleepHours:7,sleepQuality:NaN,hydration:NaN});
 assert.ok(withQuality<fallback);
 assert.ok(recoveryScore({sleepHours:NaN,sleepQuality:NaN,hydration:.5})>0);
});

test('QuickRead and Precision both drive the same 3-factor system',()=>{
 const answers={age:30,movement:'regular',strength:'two',sleepDuration:'7to8',sleepQuality:'regular',foodVariety:'regular',foodAdequacy:'regular',energy:'regular'};
 const q=evaluateThreeFactor(answers,'QuickRead');
 assert.ok(Number.isFinite(q.score));
 assert.deepEqual(Object.keys(q.factors).sort(),['energy','nourishment','recovery']);
 const p=evaluateThreeFactor({...answers,sleepHours:8,moderateMinutes:150,vigorousMinutes:0},'Precision');
 assert.ok(Number.isFinite(p.score));
 assert.equal(p.mode,'Precision');
 // One answer alone still yields a score (estimated factors flagged).
 const sparse=evaluateThreeFactor({age:30,sleepQuality:'regular'},'QuickRead');
 assert.ok(Number.isFinite(sparse.score));
 assert.ok(sparse.estimated.length>0);
});

test('FVI dashboard always renders, including the no-food empty state',()=>{
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
 // Regression: the dashboard used to be gated on todayFoods.length, so a
 // fresh session with nothing logged showed no dashboard at all.
 assert.ok(!app.includes("todayFoods.length?'<div class=\"fvi-dashboard\""));
 assert.ok(app.includes('class="fvi-dashboard"'));
 assert.ok(app.includes('data-fvi-toggle'));
 assert.ok(app.includes('No food logged for this day yet'));
 assert.ok(app.includes('fvi-aspects'));
});

test('bubble placement matches spec: Recovery bottom-left, Nourishment bottom-right',()=>{
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../public/metabolic-score.css',import.meta.url),'utf8');
 assert.ok(app.includes("bubble('mfi-top','Energy'"));
 assert.ok(app.includes("bubble('mfi-bl','Recovery'"));
 assert.ok(app.includes("bubble('mfi-br','Nourishment'"));
 assert.match(css,/\.mfi-bl\{[^}]*left:/);
 assert.match(css,/\.mfi-br\{[^}]*right:/);
});

test('bubble stage declares an explicit width so the bottom anchors cannot cross',()=>{
 const css=readFileSync(new URL('../public/metabolic-score.css',import.meta.url),'utf8');
 // Root cause of the live left/right swap: the dashboard panel is
 // display:grid (style.css), so .mfi-bubbles as a grid item with auto side
 // margins shrink-wraps to its content; every child is absolutely
 // positioned, so the stage collapsed to 0 wide and left:6px (Recovery)
 // and right:6px (Nourishment) both anchored to the same centre point,
 // rendering the two bottom bubbles crossed over. String checks on the
 // class mapping cannot catch that — the stage must keep a real width.
 assert.match(css,/\.mfi-bubbles\{[^}]*\bwidth:100%/);
});

test('metabolic score panel has its own 3-column factor grid',()=>{
 const css=readFileSync(new URL('../public/metabolic-score.css',import.meta.url),'utf8');
 // The shared .equation grid expects 5 cells + operator tracks; the panel's
 // 3 cells need their own equal grid or the middle cell is clipped.
 assert.match(css,/#mfi-panel \.equation\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('food light mapping: position and reverse-ROYGBIV colour encode the same score',()=>{
 // No score ("FVI —") -> no light.
 assert.equal(foodLight(null),null);
 assert.equal(foodLight(undefined),null);
 assert.equal(foodLight(NaN),null);
 // Worst food: red, at the top where the ring's arc starts.
 const worst=foodLight(0);
 assert.equal(worst.hue,0);
 assert.equal(worst.angleDeg,-90);
 assert.ok(Math.abs(worst.x-120)<1e-9&&Math.abs(worst.y-44)<1e-9);
 // Best food: violet, arc fully travelled (back at the top, colour tells
 // it apart from score 0).
 const best=foodLight(100);
 assert.equal(best.hue,275);
 assert.equal(best.angleDeg,270);
 assert.ok(Math.abs(best.x-120)<1&&Math.abs(best.y-44)<1);
 // Midpoint: halfway along the arc (bottom of the ring), halfway hue.
 const mid=foodLight(50);
 assert.equal(mid.hue,137.5);
 assert.equal(mid.angleDeg,90);
 assert.ok(Math.abs(mid.x-120)<1e-9&&Math.abs(mid.y-196)<1e-9);
 // Both encodings rise monotonically with the score.
 const seq=[0,25,50,75,100].map(s=>foodLight(s));
 for(let i=1;i<seq.length;i++){assert.ok(seq[i].hue>seq[i-1].hue);assert.ok(seq[i].angleDeg>seq[i-1].angleDeg)}
 // Out-of-range scores clamp to the ends.
 assert.equal(foodLight(140).score,100);
 assert.equal(foodLight(-5).score,0);
});

test('food lights: one per scored food, duplicates step inward',()=>{
 const lights=foodLights([null,50,50,50,undefined]);
 assert.equal(lights.length,3);
 assert.deepEqual(lights.map(l=>l.radius),[76,65,54]);
 assert.ok(lights.every(l=>l.hue===137.5));
 assert.deepEqual(foodLights([]),[]);
 assert.deepEqual(foodLights([null]),[]);
});

test('home layout: TDEE and metabolic panels live in their bubbles, not inline',()=>{
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
 const aurora=readFileSync(new URL('../public/aurora.mjs',import.meta.url),'utf8');
 // The TDEE dial opens the TDEE window; the Metabolic dial sits in the
 // tracker (before Streak) and opens the metabolic window.
 assert.ok(app.includes("'data-tdee-open'"));
 assert.ok(app.includes("dial('Metabolic'"));
 assert.ok(app.indexOf("dial('Metabolic'")<app.indexOf("dial('Streak'"));
 assert.ok(app.includes('data-mfi-bubble'));
 assert.ok(app.includes('function openTdee()'));
 assert.ok(app.includes('function openMfiWindow()'));
 // The summary stack on Home holds only the schedule again (its
 // pre-v0.2.0 content); neither panel is rendered inline anymore.
 assert.ok(app.includes("dashboard-summary-stack\">'+planner.schedule()+'</div>"));
 assert.ok(!app.includes('mfiPanel()+breakdown'));
 // The hero uses food-specific FVI colors proportional to TAB usage, without floating lights.
 assert.ok(aurora.includes('function foodArc('));
 assert.ok(aurora.includes('fviFill(food.score)'));
 assert.ok(app.includes('share:Math.max(0,Number(e.nutrients?.kcal)||0)/goal'));
 assert.ok(!aurora.includes('hero-lights'));
 assert.ok(!app.includes('foodLights('));
});
