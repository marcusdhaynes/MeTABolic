// Catalog-derived estimates of specificity, NOT measured activation, injury safety or clinical outcomes.
const arr=x=>Array.isArray(x)?x:[], clean=x=>String(x??'').trim().toLowerCase(), unique=x=>[...new Set(arr(x).map(clean).filter(Boolean))];
const upper=['chest','shoulders','biceps','triceps','forearms','lats','middle back','traps','neck'],lower=['glutes','quadriceps','hamstrings','calves','abductors','adductors'],core=['abdominals','lower back'],arms=['biceps','triceps','forearms'];
const clamp=(n,min=0,max=10)=>Math.max(min,Math.min(max,n));
const numeric=(n,fallback)=>typeof n==='number'&&Number.isFinite(n)?clamp(n):fallback;
// Separate skill/coordination difficulty from a structural demand estimate.
// Actual fatigue requires the user's load, repetitions, pace and rest.
export function exerciseCost(e={},types=[]){
 const level=clean(e.level),category=clean(e.category),mechanic=clean(e.mechanic),equipment=clean(e.equipment);
 const difficulty=({beginner:2,intermediate:5,expert:9})[level]??5;
 let demand=({stretching:2,mobility:2,cardio:5,plyometrics:7,strongman:9,powerlifting:7,'olympic weightlifting':8})[category]??(mechanic==='compound'?4:mechanic==='isolation'?2:3);
 if(category==='strength'&&mechanic==='compound'&&types.includes('Full'))demand++;
 // Supported/guided resistance generally needs less stabilization. This is
 // a small structural adjustment, not a statement about actual exertion.
 if(category==='strength'&&['machine','cable','bands'].includes(equipment))demand--;
 return {difficulty,demand:clamp(demand,1,10)};
}
export function exerciseManageability(profile={}){
 const difficulty=numeric(profile.difficulty,5),demand=numeric(profile.demand,5);
 // Ordinary skill and demand together cost at most 15%; unusually high
 // simultaneous costs incur an additional nonlinear penalty.
 const skill=Math.max(0,difficulty-2)/8,effort=Math.max(0,demand-3)/7;
 return clamp(1-.08*skill**1.6-.07*effort**1.6-.35*skill**2*effort**2,.5,1);
}
export const SCORE_TYPES=['Full','Upper','Lower','Arms','Chest','Legs','Cardio','Stretch','Core'];
export function exerciseScores(e={}){
 const primary=unique(e.primaryMuscles),secondary=unique(e.secondaryMuscles).filter(m=>!primary.includes(m)),support=unique(e.supportMuscles).filter(m=>!primary.includes(m)&&!secondary.includes(m));
 const category=clean(e.category),mechanic=clean(e.mechanic),kind=category==='cardio'?'cardio':/stretch|mobility/.test(category)?'stretch':/plyometric|power|olympic|strongman/.test(category)?'power':'strength';
 const all=[...primary,...secondary],has=list=>all.some(m=>list.includes(m)),types=SCORE_TYPES.filter(t=>({Full:has(upper)&&has(lower),Upper:has(upper),Lower:has(lower),Arms:has(arms),Chest:all.includes('chest'),Legs:has(lower),Cardio:kind==='cardio',Stretch:kind==='stretch',Core:has(core)})[t]);
 // Estimated muscular contribution, not measured activation. Stretching
 // and cardio are useful for their own goals but are not equivalent
 // resistance stimuli; specialization is rewarded on the primary target.
 const direct=kind==='stretch'?7:kind==='cardio'?6:category==='plyometrics'?7:mechanic==='isolation'?9:mechanic==='compound'||kind==='power'?8:7;
 const indirect=kind==='stretch'?3:kind==='cardio'||category==='plyometrics'?4:mechanic==='isolation'?3:mechanic==='compound'||kind==='power'?5:4;
 const rated=(ms,score,role)=>ms.map(muscle=>({muscle,score,role}));
 // Structural loading proxy, not a judgment of equipment efficacy. Band-only
 // lower-body compound work has less predictable heavy-load progression.
 const stimulusFactor=category==='strength'&&mechanic==='compound'&&clean(e.equipment)==='bands'&&primary.some(m=>lower.includes(m))?.88:kind==='cardio'?.8:1;
 const r={types,kind,stimulusFactor,primary:rated(primary,direct,'primary'),secondary:rated(secondary,indirect,'secondary'),support,known:primary.length>0&&Array.isArray(e.secondaryMuscles),...exerciseCost(e,types)};
 return {...r,overall:overallExerciseScore(r)};
}
// Absolute muscular usefulness; contribution combines role count and
// effectiveness, with diminishing returns for additional targets.
export function overallExerciseScore(r){
 if(!r.known||!r.primary.length)return null;
 const normalized=x=>numeric(x.score,0)/10;
 const quality=r.primary.reduce((sum,x)=>sum+normalized(x),0)/r.primary.length;
 const contribution=(rows,weight)=>rows.map(normalized).sort((a,b)=>b-a).reduce((sum,x,i)=>sum+weight*x*.90**i,0);
 const dose=contribution(r.primary,1)+contribution(r.secondary,.9);
 const factor=typeof r.stimulusFactor==='number'&&Number.isFinite(r.stimulusFactor)?clamp(r.stimulusFactor,0,1):1;
 const benefit=Math.min(1,(dose/2.55)**.85)*(.9+.1*quality)*factor;
 // A perfect rating requires exceptional breadth, strong targets and
 // manageable difficulty/demand, not merely rounding up.
 const ceiling=dose>=2.8&&quality>=.8&&numeric(r.difficulty,5)<=2&&numeric(r.demand,5)<=5&&factor===1?10:9;
 const raw=clamp(Math.round(10*benefit*exerciseManageability(r)),1,ceiling);
 // Fixed seven-band presentation: legacy 3–9 become 1–7.
 // Future outliers saturate at the endpoints; unknown remains null.
 return clamp(raw-2,1,7);
}
export function cleanSelections(value){return Object.fromEntries(Object.entries(value&&typeof value==='object'?value:{}).filter(([k,v])=>/^[a-z ]+\|(left|right)$/.test(k)&&['target','light','avoid','eliminate'].includes(v)))}
export function projectedSelections(value){const out={},rank={target:1,light:2,avoid:3,eliminate:4};for(const [key,v] of Object.entries(value||{})){const m=key.split('|')[0];if(rank[v]&&(!out[m]||rank[v]>rank[out[m]]))out[m]=v}return out}
export function excluded(e,selection={}){const blocked=Object.keys(selection).filter(k=>['avoid','eliminate'].includes(selection[k])),r=exerciseScores(e);return !!blocked.length&&(!r.known||blocked.some(m=>[...r.primary,...r.secondary].some(x=>x.muscle===m)||r.support.includes(m)))}
export function targetFit(e,selection={}){const r=exerciseScores(e);return r.primary.reduce((s,x)=>s+(selection[x.muscle]==='target'?x.score:0),0)*2+r.secondary.reduce((s,x)=>s+(selection[x.muscle]==='light'?x.score:0),0)}
const targetGroups={Full:[...upper,...lower,...core],Upper:upper,Lower:lower,Arms:arms,Chest:['chest'],Legs:lower,Core:core,Push:['chest','shoulders','triceps'],Pull:['lats','middle back','traps','biceps','forearms']};
export function inferWorkoutType(exercises){const types=exercises.map(exerciseScores);if(types.length&&types.every(x=>x.kind==='cardio'))return 'Cardio';if(types.length&&types.every(x=>x.kind==='stretch'))return 'Stretch';const m=new Set(types.flatMap(x=>x.primary.map(v=>v.muscle))),has=a=>a.some(x=>m.has(x));if(has(upper)&&has(lower))return 'Full';if(m.size&&[...m].every(x=>arms.includes(x)))return 'Arms';if(m.size===1&&m.has('chest'))return 'Chest';if(has(lower))return 'Lower';if(has(upper))return 'Upper';return has(core)?'Core':'Full'}
// Planning reference, not measured activation or a personalized prescription.
// Minimum-effective-dose planning proxy: three moderate working sets of
// ten reps per intended muscle. Real effective load depends on the person,
// resistance, proximity to fatigue, recovery and training history.
export const WORKOUT_DOSE_TARGET=3;
export function workoutPrescription(entry={},exercise=entry.exercise||entry){
 const kind=exerciseScores(exercise).kind,timeBased=kind==='cardio'||kind==='stretch';
 const integer=(n,fallback,max)=>Number.isInteger(n)&&n>0?Math.min(max,n):fallback;
 return {sets:timeBased?0:integer(entry.sets,3,100),reps:timeBased?0:integer(entry.reps,10,200),minutes:Number.isFinite(entry.minutes)&&entry.minutes>0?entry.minutes:10,intensity:['light','moderate','vigorous'].includes(entry.intensity)?entry.intensity:'moderate',timeBased};
}
// Evidence-informed planning conventions, not validated individual MED.
// ACSM 2026 PMID 41843416; Pelland 41343037; Robinson 38970765; Lopez 33433148.
export function effectiveSetCredit(prescription,plan={}){
 const reps=prescription.reps;
 const repFactor=reps<5?.65+.05*reps:reps<10?.9+.02*(reps-5):reps<=30?1:Math.max(.65,1-(reps-30)*.007);
 const explicit=Number.isInteger(plan.rir)&&plan.rir>=0&&plan.rir<=10;
 const rir=explicit?plan.rir:({light:6,moderate:3,vigorous:1}[prescription.intensity]??3);
 const effort=rir<=3?1:Math.max(.15,1-.15*(rir-3));
 return {credit:prescription.sets*repFactor*effort,repFactor,effort,rir,estimated:!explicit};
}
export function workoutScoreLabel(score){return score===null?'—':score===7?'7':score===0?'0':Math.min(6.99,Math.floor((score+1e-10)*100)/100).toFixed(2).replace(/0$/,'').replace(/\.$/,'')}
export function workoutScore(entries,type,selection={}){
 const plans=arr(entries),rows=plans.map(e=>e.exercise||e),kind=type?.replace(/ Body$/,'')||inferWorkoutType(rows),goals=targetGroups[kind]||[],allowed=goals.filter(m=>!['avoid','eliminate'].includes(selection[m])),explicit=allowed.filter(m=>['target','light'].includes(selection[m])),permitted=explicit.length?explicit:allowed;
 const all=new Set(),dose=Object.create(null),seen=new Set();let known=0,blocked=0,minutes=0;
 const targets=Object.fromEntries(permitted.map(m=>[m,selection[m]==='light'?WORKOUT_DOSE_TARGET/2:WORKOUT_DOSE_TARGET]));
 const timeTarget=kind==='Cardio'?20:kind==='Stretch'?10:0;
 const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
 for(let i=0;i<rows.length;i++){
  const e=rows[i],plan=plans[i],r=exerciseScores(e);
  if(r.known)known++;
  for(const x of [...r.primary,...r.secondary])all.add(x.muscle);
  for(const m of r.support)all.add(m);
  if(excluded(e,selection)){blocked++;continue}
  if(!r.known||!(kind==='Cardio'?r.kind==='cardio':kind==='Stretch'?r.kind==='stretch':r.kind==='strength'||r.kind==='power'))continue;
  const prescribed=positive(plan.sets)||positive(plan.minutes),id=String(e.id||e.name||i);
  if(!prescribed&&seen.has(id))continue;
  if(!prescribed)seen.add(id);
  const prescription=workoutPrescription(plan,e);
  if(timeTarget){minutes+=positive(plan.minutes)?plan.minutes*(prescription.intensity==='light'?.5:1):0;continue}
  const effective=effectiveSetCredit(prescription,plan);
  for(const x of [...r.primary,...r.secondary])if(Object.hasOwn(targets,x.muscle)){
   const credit=effective.credit*(x.role==='primary'?1:.5);
   dose[x.muscle]=(dose[x.muscle]||0)+credit;
  }
 }
 const required=timeTarget||Object.values(targets).reduce((s,n)=>s+n,0);
 const earned=timeTarget?Math.min(timeTarget,minutes):permitted.reduce((s,m)=>s+Math.min(targets[m],dose[m]||0),0);
 const coverage=required?Math.min(1,earned/required):0;
 // Seven milestones on a cumulative budget, never an exercise average.
 // Full credit is only possible when every required muscle reaches its cap.
 const complete=required>0&&required-earned<1e-9;const score=blocked||(!known&&rows.length)?null:complete?7:Math.min(6.99,required?7*earned/required:0);
 return {score,type:kind,muscles:[...all],coverage,known,total:rows.length,blocked,earned,required,remaining:Math.max(0,required-earned),excess:timeTarget?Math.max(0,minutes-timeTarget):permitted.reduce((s,m)=>s+Math.max(0,(dose[m]||0)-targets[m]),0),muscleDose:Object.fromEntries(permitted.map(m=>[m,{earned:Math.min(targets[m],dose[m]||0),raw:dose[m]||0,target:targets[m],remaining:Math.max(0,targets[m]-(dose[m]||0))}])),unit:timeTarget?'minutes':'effective sets'};
}
