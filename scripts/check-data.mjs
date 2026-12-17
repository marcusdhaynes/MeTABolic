import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';const [foods,exercise]=await Promise.all(['catalog','exercises'].map(async n=>JSON.parse(await readFile(new URL('../public/'+n+'.json',import.meta.url),'utf8'))));assert.ok(foods.items.length>=6000);assert.ok(foods.items.some(x=>x.name.toLowerCase().includes('rice')&&Number.isFinite(x.nutrients.kcal)));assert.ok(foods.items.every(x=>Array.isArray(x.portions)&&x.basisUnit==='g'));assert.ok(foods.items.some(x=>/pizza/i.test(x.name)&&x.portions.some(p=>p.amount>0)));assert.ok(foods.items.every(x=>x.portions.every(p=>p.amount>0&&p.unit==='g'&&p.label)));console.log('Source-listed portions:',foods.items.filter(x=>x.portions.length).length,'of',foods.items.length);assert.ok(exercise.items.length>=800);assert.ok(exercise.items.some(x=>Array.isArray(x.images)&&x.images.length),'Exercise images missing from bundled catalog');assert.ok(exercise.items.some(x=>x.name.toLowerCase().includes('squat')&&x.instructions?.length));console.log('Verified '+foods.items.length+' foods and '+exercise.items.length+' exercises');
 // Exhaustive production catalog scoring qualification; no fabricated missing targets.
 const {exerciseScores,workoutScore,workoutScoreLabel,workoutPrescription}=await import('../public/exercise-score.mjs');
 const {readFile:readExerciseCatalog}=await import('node:fs/promises');
 const catalogForScores=JSON.parse(await readExerciseCatalog(new URL('../public/exercises.json',import.meta.url),'utf8'));
 function qualifyDeck(d,id){
  const fail=msg=>{throw Error('Invalid workout score '+id+': '+msg)};
  if(d.score===null||!Number.isFinite(d.score)||d.score<0||d.score>7)fail('expected finite decimal progress in [0,7]');
  if(![d.earned,d.required,d.remaining,d.coverage,d.excess].every(Number.isFinite)||d.required<0||d.earned<0||d.earned>d.required+1e-9||d.remaining<0||d.excess<0||d.coverage<0||d.coverage>1)fail('invalid dose totals');
  if(Math.abs(d.remaining-Math.max(0,d.required-d.earned))>1e-9||Math.abs(d.coverage-(d.required?Math.min(1,d.earned/d.required):0))>1e-9)fail('inconsistent coverage');
  const complete=d.required>0&&d.remaining<1e-9,expected=complete?7:Math.min(6.99,7*d.coverage);
  if(Math.abs(d.score-expected)>1e-9||(d.score===7)!==complete)fail('incorrect progress or saturation');
  if(!/^(?:[0-6](?:\.\d{1,2})?|7)$/.test(workoutScoreLabel(d.score)))fail('invalid display label');
  for(const [muscle,v] of Object.entries(d.muscleDose)){
   if(![v.earned,v.raw,v.target,v.remaining].every(Number.isFinite)||v.target<=0||v.earned<0||v.raw<0||Math.abs(v.earned-Math.min(v.target,v.raw))>1e-9||Math.abs(v.remaining-Math.max(0,v.target-v.raw))>1e-9)fail('invalid muscle dose '+muscle);
  }
 }
 
 let qualifiedScores=0;const overallHistogram=Array(8).fill(0);
 for(const exercise of catalogForScores.items){const r=exerciseScores(exercise);if(![r.difficulty,r.demand].every(n=>Number.isInteger(n)&&n>=1&&n<=10)||!Number.isInteger(r.overall)||r.overall<1||r.overall>7)throw Error('Missing or invalid overall exercise score '+exercise.id);if(![...r.primary,...r.secondary].every(x=>Number.isInteger(x.score)&&x.score>=0&&x.score<=10))throw Error('Invalid exercise score '+exercise.id);const d=workoutScore([exercise]);qualifyDeck(d,exercise.id);
 const prescription=workoutPrescription({},exercise),dose=n=>workoutScore([{exercise,...prescription,...(prescription.timeBased?{minutes:n*5}:{sets:n,reps:10,rir:3})}],d.type);
 let prior=-1;for(const n of [1,2,3,4,8]){const next=dose(n);qualifyDeck(next,exercise.id+' dose '+n);if(next.score+1e-9<prior)throw Error('Non-monotonic workout dose '+exercise.id);prior=next.score;}overallHistogram[r.overall]++;qualifiedScores++}
 if(qualifiedScores<800)throw Error('Incomplete rated exercise catalog: '+qualifiedScores);
 const occupied=overallHistogram.filter(n=>n>0).length;
 if(occupied!==7||!overallHistogram[1]||!overallHistogram[7]||Math.max(...overallHistogram)>qualifiedScores*.5)throw Error('Exercise scores compressed: '+JSON.stringify(overallHistogram));
 console.log('PASS all '+qualifiedScores+' whole-number exercise ratings and decimal 0–7 workout scores (including five dose scenarios per exercise); distribution '+JSON.stringify(overallHistogram));
