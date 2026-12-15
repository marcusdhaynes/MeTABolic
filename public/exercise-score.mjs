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
export function workoutScore(entries,type,selection={}){
 const rows=arr(entries).map(e=>e.exercise||e),kind=type?.replace(/ Body$/,'')||inferWorkoutType(rows),goals=targetGroups[kind]||[],permitted=goals.filter(m=>!['avoid','eliminate'].includes(selection[m])),all=new Set(),dose={},seen=new Set();let known=0,relevant=0,blocked=0,manageability=0;
 for(const e of rows){const r=exerciseScores(e);if(r.known)known++;for(const x of [...r.primary,...r.secondary])all.add(x.muscle);for(const m of r.support)all.add(m);if(excluded(e,selection)){blocked++;continue}
  if(!r.known||!(kind==='Cardio'?r.kind==='cardio':kind==='Stretch'?r.kind==='stretch':r.kind==='strength'||r.kind==='power'))continue;
  const id=String(e.id||e.name||'');if(seen.has(id))continue;seen.add(id);const hits=[...r.primary,...r.secondary].filter(x=>permitted.includes(x.muscle));if(goals.length&&!hits.length)continue;relevant++;manageability+=exerciseManageability(r);
  for(const x of hits)dose[x.muscle]=1-(1-(dose[x.muscle]||0))*(1-x.score/10);
 }
 const weights=permitted.map(m=>selection[m]==='target'?2:1),coverage=permitted.length?permitted.reduce((s,m,i)=>s+(dose[m]||0)*weights[i],0)/weights.reduce((s,w)=>s+w,0):goals.length?0:Math.min(1,relevant/3);
 return {score:rows.length&&known&&!blocked?Math.round(10*(.8*coverage+.2*relevant/rows.length)*(relevant?manageability/relevant:1)):null,type:kind,muscles:[...all],coverage,known,total:rows.length,blocked};
}
