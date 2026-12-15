// Catalog-derived estimates of specificity, NOT measured activation, injury safety or clinical outcomes.
const arr=x=>Array.isArray(x)?x:[], clean=x=>String(x??'').trim().toLowerCase(), unique=x=>[...new Set(arr(x).map(clean).filter(Boolean))];
const upper=['chest','shoulders','biceps','triceps','forearms','lats','middle back','traps','neck'],lower=['glutes','quadriceps','hamstrings','calves','abductors','adductors'],core=['abdominals','lower back'],arms=['biceps','triceps','forearms'];
export const SCORE_TYPES=['Full','Upper','Lower','Arms','Chest','Legs','Cardio','Stretch','Core'];
export function exerciseScores(e={}){
 const primary=unique(e.primaryMuscles),secondary=unique(e.secondaryMuscles).filter(m=>!primary.includes(m)),support=unique(e.supportMuscles).filter(m=>!primary.includes(m)&&!secondary.includes(m));
 const category=clean(e.category),mechanic=clean(e.mechanic),kind=category==='cardio'?'cardio':/stretch|mobility/.test(category)?'stretch':/plyometric|power|olympic|strongman/.test(category)?'power':'strength';
 const all=[...primary,...secondary],has=list=>all.some(m=>list.includes(m)),types=SCORE_TYPES.filter(t=>({Full:has(upper)&&has(lower),Upper:has(upper),Lower:has(lower),Arms:has(arms),Chest:all.includes('chest'),Legs:has(lower),Cardio:kind==='cardio',Stretch:kind==='stretch',Core:has(core)})[t]);
 const direct=kind==='stretch'?8:kind==='cardio'?7:mechanic==='isolation'?9:8,indirect=kind==='stretch'||kind==='cardio'||mechanic==='isolation'?4:5;
 const rated=(ms,score,role)=>ms.map(muscle=>({muscle,score,role}));
 const r={types,kind,primary:rated(primary,direct,'primary'),secondary:rated(secondary,indirect,'secondary'),support,known:primary.length>0&&Array.isArray(e.secondaryMuscles)};
 return {...r,overall:overallExerciseScore(r)};
}
// Absolute, whole-number contribution scale. Muscle count and effectiveness
// both matter; a narrowly targeted exercise is not an ineffective exercise.
// It can receive a high role rating while covering less total musculature.
export function overallExerciseScore(r){
 if(!r.known||!r.primary.length)return null;
 const normalized=x=>Math.max(0,Math.min(10,Number(x.score)||0))/10;
 const quality=r.primary.reduce((sum,x)=>sum+normalized(x),0)/r.primary.length;
 // Sort each distinct role by effectiveness; each additional target has
 // 94% of the preceding target's weight. Secondary contribution is 70%
 // of equivalent primary contribution. Never count overlapping type labels.
 const contribution=(rows,weight)=>rows.map(normalized).sort((a,b)=>b-a).reduce((sum,x,i)=>sum+weight*x*.94**i,0);
 const dose=contribution(r.primary,1)+contribution(r.secondary,.7);
 // Lower contribution references for cardio/stretch respect their narrower
 // documented roles. They do not claim to measure endurance or flexibility.
 const reference=r.kind==='stretch'?1.8:r.kind==='cardio'?2.2:2.8;
 const breadth=r.types.includes('Full')?1.05:1;
 return Math.round(10*Math.min(1,dose/reference*breadth)*(.85+.15*quality));
}
export function cleanSelections(value){return Object.fromEntries(Object.entries(value&&typeof value==='object'?value:{}).filter(([k,v])=>/^[a-z ]+\|(left|right)$/.test(k)&&['target','light','avoid','eliminate'].includes(v)))}
export function projectedSelections(value){const out={},rank={target:1,light:2,avoid:3,eliminate:4};for(const [key,v] of Object.entries(value||{})){const m=key.split('|')[0];if(rank[v]&&(!out[m]||rank[v]>rank[out[m]]))out[m]=v}return out}
export function excluded(e,selection={}){const blocked=Object.keys(selection).filter(k=>['avoid','eliminate'].includes(selection[k])),r=exerciseScores(e);return !!blocked.length&&(!r.known||blocked.some(m=>[...r.primary,...r.secondary].some(x=>x.muscle===m)||r.support.includes(m)))}
export function targetFit(e,selection={}){const r=exerciseScores(e);return r.primary.reduce((s,x)=>s+(selection[x.muscle]==='target'?x.score:0),0)*2+r.secondary.reduce((s,x)=>s+(selection[x.muscle]==='light'?x.score:0),0)}
const targetGroups={Full:[...upper,...lower,...core],Upper:upper,Lower:lower,Arms:arms,Chest:['chest'],Legs:lower,Core:core,Push:['chest','shoulders','triceps'],Pull:['lats','middle back','traps','biceps','forearms']};
export function inferWorkoutType(exercises){const types=exercises.map(exerciseScores);if(types.length&&types.every(x=>x.kind==='cardio'))return 'Cardio';if(types.length&&types.every(x=>x.kind==='stretch'))return 'Stretch';const m=new Set(types.flatMap(x=>x.primary.map(v=>v.muscle))),has=a=>a.some(x=>m.has(x));if(has(upper)&&has(lower))return 'Full';if(m.size&&[...m].every(x=>arms.includes(x)))return 'Arms';if(m.size===1&&m.has('chest'))return 'Chest';if(has(lower))return 'Lower';if(has(upper))return 'Upper';return has(core)?'Core':'Full'}
export function workoutScore(entries,type,selection={}){
 const rows=arr(entries).map(e=>e.exercise||e),kind=type?.replace(/ Body$/,'')||inferWorkoutType(rows),goals=targetGroups[kind]||[],permitted=goals.filter(m=>!['avoid','eliminate'].includes(selection[m])),all=new Set(),dose={},seen=new Set();let known=0,relevant=0,blocked=0;
 for(const e of rows){const r=exerciseScores(e);if(r.known)known++;for(const x of [...r.primary,...r.secondary])all.add(x.muscle);for(const m of r.support)all.add(m);if(excluded(e,selection)){blocked++;continue}
  if(!r.known||!(kind==='Cardio'?r.kind==='cardio':kind==='Stretch'?r.kind==='stretch':r.kind==='strength'||r.kind==='power'))continue;
  const id=String(e.id||e.name||'');if(seen.has(id))continue;seen.add(id);const hits=[...r.primary,...r.secondary].filter(x=>permitted.includes(x.muscle));if(goals.length&&!hits.length)continue;relevant++;
  for(const x of hits)dose[x.muscle]=1-(1-(dose[x.muscle]||0))*(1-x.score/10);
 }
 const weights=permitted.map(m=>selection[m]==='target'?2:1),coverage=permitted.length?permitted.reduce((s,m,i)=>s+(dose[m]||0)*weights[i],0)/weights.reduce((s,w)=>s+w,0):goals.length?0:Math.min(1,relevant/3);
 return {score:rows.length&&known&&!blocked?Math.round(10*(.8*coverage+.2*relevant/rows.length)):null,type:kind,muscles:[...all],coverage,known,total:rows.length,blocked};
}
