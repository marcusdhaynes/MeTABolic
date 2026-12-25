import {workoutPrescription,workoutScoreLabel,exerciseScores,workoutScore,excluded,targetFit,projectedSelections,cleanSelections,SCORE_TYPES,inferWorkoutType} from './exercise-score.mjs';
import {anatomyMap} from './fitness-anatomy.mjs';
import {dayKey,totals,normalize,tabs,displayTabs,validEntry} from './core.mjs';
import {metabolicPlan} from './metabolism.mjs';
import {WORKOUT_PICKER_LABELS} from './fitness-facets.mjs';
import {ingredientIconHTML} from './meal-vision.mjs';
import {foodSourceLayout} from './catalog.mjs';
const arr=x=>Array.isArray(x)?x:[];
const clone=x=>JSON.parse(JSON.stringify(x));
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=0)=>Number(x).toLocaleString(undefined,{maximumFractionDigits:n});
const signed=x=>x===null?'—':(x>0?'+':'')+fmt(x);
const shift=(key,n)=>{const d=new Date(key+'T12:00:00');d.setDate(d.getDate()+n);return dayKey(d)};
const weekStart=(key,first)=>shift(key,-((new Date(key+'T12:00:00').getDay()-first+7)%7));
const kinds=['Workout','Light','Rest'];
export const MEAL_SECTIONS=['Routine','Recipes','Market','Store','Brand','Restaurant','Other Source'];
const legacyMealSections=['Breakfast','Lunch','Dinner','Snack','Snacks','Saved'];
const sectionKey=x=>String(x??'').trim().normalize('NFKC').toLocaleLowerCase('en');
export function mealCustomSections(data){
 const reserved=new Set(['All','Favorites',...MEAL_SECTIONS].map(sectionKey)),seen=new Set(),out=[];
 for(const raw of [...arr(data.boardTabs?.meal),...arr(data.meals).map(x=>x?.category).filter(x=>!legacyMealSections.some(t=>sectionKey(t)===sectionKey(x)))]){
  if(typeof raw!=='string')continue;const name=raw.trim().slice(0,40),key=sectionKey(name);
  if(!name||reserved.has(key)||seen.has(key)||legacyMealSections.some(t=>sectionKey(t)===key)&&!arr(data.boardTabs?.meal).includes(raw))continue;seen.add(key);out.push(name);
 }
 return out.slice(0,30)
}
export function mealPoolCategories(card,custom=[]){
 const name=sectionKey(card?.category),explicit=[...MEAL_SECTIONS,...custom].find(x=>sectionKey(x)===name),found=new Set([explicit||'Routine']);
 for(const item of arr(card?.items)){const sources=foodSourceLayout(item);for(const s of sources.chips){const category={market:'Market',other:'Other Source',store:'Store',brand:'Brand',restaurant:'Restaurant'}[s.type];if(category)found.add(category)}if(sources.dataSource)found.add('Other Source')}
 return [...MEAL_SECTIONS,...custom].filter(x=>found.has(x))
}
export function changeMealSection(data,action,name,value=''){
 const sections=mealCustomSections(data),index=sections.indexOf(name),next=String(value).trim().slice(0,40);
 if(action==='add'||action==='rename'){
  const candidate=action==='add'?String(name).trim().slice(0,40):next;
  if(!candidate||['All','Favorites',...MEAL_SECTIONS,...sections.filter((_,i)=>action!=='rename'||i!==index)].some(x=>sectionKey(x)===sectionKey(candidate)))throw Error('Choose a unique section name.');
  if(action==='add'){if(sections.length>=30)throw Error('Maximum 30 custom sections.');sections.push(candidate)}
  else{if(index<0)throw Error('Custom section not found.');sections[index]=candidate;for(const card of arr(data.meals))if(sectionKey(card.category)===sectionKey(name))card.category=candidate}
 }else if(action==='delete'){
  if(index<0)throw Error('Custom section not found.');sections.splice(index,1);for(const card of arr(data.meals))if(sectionKey(card.category)===sectionKey(name))card.category='Routine';
 }else if(action==='reorder'){
  if(!Array.isArray(value)||value.length!==sections.length||new Set(value).size!==sections.length||value.some(x=>!sections.includes(x)))throw Error('Invalid section order.');sections.splice(0,sections.length,...value)
 }else throw Error('Unknown section action.');
 data.boardTabs={...data.boardTabs,meal:sections};return sections
}
const categories={meal:MEAL_SECTIONS,workout:['Full','Upper','Lower','Arms','Chest','Legs','Light','Cardio','Stretch']};
export function workoutCustomSections(data){
 const reserved=new Set(['All',...categories.workout].map(sectionKey)),seen=new Set(),out=[];
 for(const raw of arr(data.boardTabs?.workout)){if(typeof raw!=='string')continue;const name=raw.trim().slice(0,40),key=sectionKey(name);if(!name||reserved.has(key)||seen.has(key))continue;seen.add(key);out.push(name)}
 return out.slice(0,30)
}
export function changeWorkoutSection(data,action,name,value=''){
 const sections=workoutCustomSections(data),index=sections.indexOf(name);
 if(action==='add'||action==='rename'){
  const candidate=String(action==='add'?name:value).trim().slice(0,40);
  if(!candidate||['All',...categories.workout,...sections.filter((_,i)=>action!=='rename'||i!==index)].some(x=>sectionKey(x)===sectionKey(candidate)))throw Error('Choose a unique section name.');
  if(action==='add'){if(sections.length>=30)throw Error('Maximum 30 custom sections.');sections.push(candidate)}
  else{if(index<0)throw Error('Custom section not found.');sections[index]=candidate;for(const card of arr(data.workoutCards))if(sectionKey(card.category)===sectionKey(name))card.category=candidate;for(const ex of arr(data.exercisePool))if(Array.isArray(ex.poolSections))ex.poolSections=ex.poolSections.map(x=>sectionKey(x)===sectionKey(name)?candidate:x)}
 }else if(action==='delete'){
  if(index<0)throw Error('Custom section not found.');sections.splice(index,1);
  for(const card of arr(data.workoutCards))if(sectionKey(card.category)===sectionKey(name)){delete card.category;card.category=workoutPoolCategories(card)[0]}
  for(const ex of arr(data.exercisePool))if(Array.isArray(ex.poolSections))ex.poolSections=ex.poolSections.filter(x=>sectionKey(x)!==sectionKey(name))
 }else if(action==='reorder'){
  if(!Array.isArray(value)||value.length!==sections.length||new Set(value).size!==sections.length||value.some(x=>!sections.includes(x)))throw Error('Invalid section order.');sections.splice(0,sections.length,...value)
 }else throw Error('Unknown section action.');
 data.boardTabs={...data.boardTabs,workout:sections};return sections
}
export function setWorkoutSectionExercises(data,name,ids){
 if(!workoutCustomSections(data).includes(name))throw Error('Custom section not found.');
 const selected=new Set(ids);for(const ex of arr(data.exercisePool)){const next=arr(ex.poolSections).filter(x=>sectionKey(x)!==sectionKey(name));if(selected.has(ex.id))next.push(name);ex.poolSections=next}
}
export function workoutInSection(card,tab,custom=[],exercise=false){
 if(tab==='All')return true;
 if(custom.includes(tab))return exercise?arr(card.poolSections).some(x=>sectionKey(x)===sectionKey(tab)):sectionKey(card.category)===sectionKey(tab);
 return (exercise?exerciseCategories(card):workoutPoolCategories(card)).includes(tab)
}
// Keep existing saved cards intact while exposing a stable workout taxonomy.
export function workoutPoolCategories(card){
 const explicit=String(card?.category||'').trim().toLowerCase(),exact=categories.workout.find(x=>x.toLowerCase()===explicit);
 const name=String(card?.name||'').toLowerCase(),activities=arr(card?.activities),words=activities.map(x=>x.name).join(' ').toLowerCase(),all=name+' '+words;
 const found=new Set();
 if(exact)found.add(exact);
 if(/\b(full(?: body)?|total body|whole body)\b/.test(name))found.add('Full');
 if(/\b(upper|push|pull|back|shoulder|press|row|pulldown|pull-up|push-up|bench)\b/.test(all)||['push','pull'].includes(explicit))found.add('Upper');
 if(/\b(lower|leg|legs|squat|lunge|deadlift|calf|hamstring|glute|step-up)\b/.test(all))found.add('Lower');
 if(/\b(arm|arms|biceps?|triceps?|curl|forearm)\b/.test(all))found.add('Arms');
 if(/\b(chest|pecs?|bench press|push-up|fly)\b/.test(all))found.add('Chest');
 if(/\b(leg|legs|squat|lunge|calf|hamstring|quadriceps|leg press)\b/.test(all))found.add('Legs');
 if(/\b(light|recovery|easy|gentle)\b/.test(name)||explicit==='recovery'||(activities.length&&activities.every(x=>x.intensity==='light')))found.add('Light');
 if(/\b(cardio|running|run|jog|cycling|cycle|swim|rowing machine|walk|walking|treadmill|elliptical)\b/.test(all))found.add('Cardio');
 if(/\b(stretch|stretching|mobility|flexibility|yoga)\b/.test(all))found.add('Stretch');
 if(found.has('Arms')||found.has('Chest'))found.add('Upper');
 if(found.has('Legs'))found.add('Lower');
 if(found.has('Upper')&&found.has('Lower'))found.add('Full');
 if(!found.size)found.add('Full');
 return categories.workout.filter(x=>found.has(x))
}
const views=['scroller','grid','list'];
const shapes={meal:['circle','diamond'],workout:['square','weight']};
const glyphs={settings:'<path d="M10 3h4l.7 3 2 .9 2.7-1.6 2 3.4-2.4 2.1v2.4l2.4 2.1-2 3.4-2.7-1.6-2 .9-.7 3h-4l-.7-3-2-.9-2.7 1.6-2-3.4 2.4-2.1v-2.4L2.6 8.7l2-3.4 2.7 1.6 2-.9.7-3Z"/><circle cx="12" cy="12" r="3"/>',meal:'<path d="M3 12h18c0 5-4 8-9 8s-9-3-9-8Zm3 9h12M12 12V5M12 9C5 9 5 4 5 3c4 0 7 2 7 6Zm1-1c0-4 3-6 7-6 0 4-3 7-7 6Z"/>',workout:'<path d="M2 10v4m3-8v12m3-9v6m8-6v6m3-9v12m3-8v4M8 12h8"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18"/>',layers:'<path d="m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',light:'<circle cx="15" cy="4" r="2"/><path d="m4 11 6-5 5 3 3 4 4-2M13 8l-4 7 5 2-2 5M9 15l-4 5H1"/>',rest:'<path d="M15 2A10 10 0 1 0 22 17 9 9 0 0 1 15 2Z"/>',spark:'<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z"/>',chart:'<path d="M3 20V4m0 16h18M5 14l5-5 4 3 6-8"/>',plus:'<path d="M12 5v14M5 12h14"/>',scroller:'<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M5 6H3v12h2m14-12h2v12h-2"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',list:'<rect x="3" y="4" width="4" height="4" rx=".8"/><rect x="3" y="10" width="4" height="4" rx=".8"/><rect x="3" y="16" width="4" height="4" rx=".8"/><path d="M10 6h11M10 12h11M10 18h11"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".75" fill="currentColor" stroke="none"/>'};
const icon=k=>'<svg class="planner-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(glyphs[k]||glyphs.spark)+'</svg>';
const heading=(k,title,sub,extra='',subContent='')=>'<div class="planner-head"><span class="planner-emblem">'+icon(k)+'</span><div><h2>'+title+'</h2>'+(sub?'<small>'+sub+'</small>':'')+subContent+'</div>'+extra+'</div>';
const activityOK=x=>x&&typeof x.name==='string'&&Number.isFinite(x.minutes)&&x.minutes>0&&x.minutes<=1440&&['light','moderate','vigorous'].includes(x.intensity);
const exerciseImageBase='https://raw.githubusercontent.com/yuhonas/free-exercise-db/1932bd844ae839ec2d9bcdc95be43f49636ee0d4/exercises/';
const imagePath=x=>typeof x==='string'&&/^[\w .()'&+,-]+\/\d+\.jpg$/.test(x);
export function exerciseSnapshot(x){
 if(!x||x.id==null||typeof x.name!=='string'||!x.name.trim())return null;
 const strings=(a,n=32)=>arr(a).filter(v=>typeof v==='string').slice(0,n).map(v=>v.slice(0,2000));
 const text=k=>typeof x[k]==='string'?x[k].slice(0,150):'';
 return {id:String(x.id).slice(0,180),name:x.name.trim().slice(0,180),equipment:text('equipment'),category:text('category'),level:text('level'),force:text('force'),mechanic:text('mechanic'),primaryMuscles:strings(x.primaryMuscles),secondaryMuscles:strings(x.secondaryMuscles),supportMuscles:Array.isArray(x.supportMuscles)?strings(x.supportMuscles):null,images:strings(x.images,4).filter(imagePath),instructions:strings(x.instructions,40),source:text('source'),license:text('license'),...(Array.isArray(x.poolSections)?{poolSections:[...new Set(x.poolSections.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim().slice(0,40)))].slice(0,30)}:{})};
}
export function appendPlannedExercise(data,slot,exercise){
 const x=exerciseSnapshot(exercise);if(!x||slot.kind!=='workout')throw Error('Invalid exercise card');
 const entries=Array.isArray(slot.plannedExercises)?slot.plannedExercises:arr(data.moves).filter(a=>a.slotId===slot.id).map(a=>({name:a.name,minutes:a.minutes,intensity:a.intensity,sets:a.sets||0,reps:a.reps||0,exerciseId:a.exerciseId||''}));
 const {timeBased,...prescription}=workoutPrescription({},x);slot.plannedExercises=[...entries,{name:x.name,exerciseId:x.id,exercise:x,...prescription}];return slot;
}
export function movePlannedExercise(source,index,destination=null){
 if(!source||source.kind!=='workout'||!Number.isInteger(index)||index<0||index>=arr(source.plannedExercises).length)throw Error('Exercise is no longer in this workout');
 if(destination===source)return null;
 if(destination&&destination.kind!=='workout')throw Error('Invalid workout destination');
 const entry=source.plannedExercises[index];
 if(destination)destination.plannedExercises=[...arr(destination.plannedExercises),entry];
 source.plannedExercises=source.plannedExercises.filter((_,i)=>i!==index);return entry;
}
export function exerciseCardFacts(x){
 const label=s=>String(s||'').replace(/\b\w/g,c=>c.toUpperCase());
 const type=String(x.category||'').toLowerCase(),kind=type==='cardio'?'cardio':/stretch|mobility/.test(type)?'mobility':/plyometric|power|olympic|strongman/.test(type)?'power':'strength';
 const level=String(x.level||'').toLowerCase(),rank={beginner:1,intermediate:2,expert:3,advanced:3}[level]||0;
 const muscleNames=arr(x.primaryMuscles).filter(Boolean).map(label);
 const target=muscleNames.length?muscleNames[0]+(muscleNames.length>1?' +'+(muscleNames.length-1):''):'Not Recorded';
 // The catalogue supplies secondary muscles in source order, not measured activation rankings.
 const secondaryNames=[...new Set(arr(x.secondaryMuscles).filter(v=>typeof v==='string'&&v.trim()).map(v=>label(v.trim())))];
 const secondaryTarget=secondaryNames[0]||'—';
 const equipment=x.equipment==='body only'?'Bodyweight':label(x.equipment)||'Not Recorded';
 return {kind,category:label(x.category)||'Exercise',rank,level:label(x.level)||'Not Recorded',target,muscles:muscleNames.join(', ')||'Not Recorded',secondaryTarget,secondaryMuscles:secondaryNames.join(', ')||'Not Recorded',equipment,mechanic:label(x.mechanic),force:label(x.force)};
}
function exerciseCategories(x){
 const muscle=[...arr(x.primaryMuscles),...arr(x.secondaryMuscles)].join(' ').toLowerCase(),found=new Set(workoutPoolCategories({name:x.name,category:x.category,activities:[{name:x.name}]}));
 if(/biceps|triceps|forearm/.test(muscle)){found.add('Arms');found.add('Upper')}
 if(/chest|pectoral/.test(muscle)){found.add('Chest');found.add('Upper')}
 if(/back|lats|traps|shoulder/.test(muscle))found.add('Upper');
 if(/quadriceps|hamstring|calf|glute|adductor|abductor/.test(muscle)){found.add('Lower');found.add('Legs')}
 if(x.category==='stretching')found.add('Stretch');if(x.category==='cardio')found.add('Cardio');
 if(found.size>1&&!(found.has('Upper')&&found.has('Lower')))found.delete('Full');
 return [...found];
}
export const AUTO_WORKOUT_TYPES=WORKOUT_PICKER_LABELS.map(label=>['Full','Upper','Lower'].includes(label)?label+' Body':label);
// Build a small, editable draft exclusively from unique favorited exercises.
// Match documented primary muscles first; never invent a missing exercise.
export function autoWorkout(pool,type,selection={}){
 const items=[...new Map(arr(pool).map(exerciseSnapshot).filter(Boolean).map(x=>[x.id,x])).values()];
 const upper=/chest|pectoral|back|lat|trap|shoulder|deltoid|biceps|triceps|forearm/,lower=/quadriceps|hamstring|calf|calves|glute|adductor|abductor/,core=/abdominal|oblique|core/;
 const primary=x=>arr(x.primaryMuscles).join(' ').toLowerCase();
 const strength=x=>exerciseCardFacts(x).kind==='strength'||exerciseCardFacts(x).kind==='power';
 const matches=x=>{const m=primary(x),f=x.force.toLowerCase(),kind=exerciseCardFacts(x).kind;
  if(type==='Cardio')return kind==='cardio';if(type==='Stretch')return kind==='mobility';
  if(!strength(x))return false;
  switch(type){case'Full Body':return upper.test(m)||lower.test(m)||core.test(m);case'Upper Body':return upper.test(m)&&!lower.test(m);case'Lower Body':case'Legs':return lower.test(m);case'Push':return upper.test(m)&&f==='push';case'Pull':return upper.test(m)&&f==='pull';case'Arms':return /biceps|triceps|forearm/.test(m);case'Chest':return /chest|pectoral/.test(m);case'Core':return core.test(m);default:return false}
 };
 const candidates=items.filter(x=>!excluded(x,selection)&&matches(x)),remaining=[...candidates],picked=[],covered=new Set();
 const group=x=>{const m=primary(x);return [upper.test(m)?'upper':'',lower.test(m)?'lower':'',core.test(m)?'core':''].filter(Boolean)};
 while(remaining.length&&picked.length<(type==='Cardio'||type==='Stretch'?3:5)){
  const score=x=>targetFit(x,selection)*4+group(x).filter(g=>!covered.has(g)).length*100+arr(x.primaryMuscles).filter(m=>!covered.has(m.toLowerCase())).length*10+(x.mechanic==='compound'?3:0)+(x.level==='beginner'?2:0);
  remaining.sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
  const x=remaining.shift();picked.push(x);group(x).forEach(g=>covered.add(g));arr(x.primaryMuscles).forEach(m=>covered.add(m.toLowerCase()));
 }
 return {exercises:picked,complete:type!=='Full Body'||(covered.has('upper')&&covered.has('lower'))};
}
// Analytic, continuous wave surfaces. The amplitude vanishes at empty/full
// so no layer can flash outside the glass or jump at completion.
export function autoLiquidGeometry(progress,seconds,still=false){
 const p=Math.max(0,Math.min(1,progress)),a=p===0||p===1?0:Math.pow(Math.sin(Math.PI*p),.55),motion=still?0:a,t=seconds;
 // Broad, coherent slosh plus three independently travelling wave crests.
 // The depth separation remains visible even in reduced-motion mode.
 const layers=[{phase:1.6,depth:-8.5,amp:4.4,speed:3.8},{phase:.5,depth:-.5,amp:4.0,speed:3.1},{phase:0,depth:8.0,amp:3.6,speed:3.4}];
 return layers.map(({phase,depth,amp,speed})=>{
  const y=x=>100*(1-p)+a*depth+motion*(amp*Math.sin(x*.061+t*speed+phase)+1.6*Math.sin(x*.122-t*2.6+phase)+4.6*(x/50-1)*Math.sin(t*2.9));
  const dy=x=>motion*(amp*.061*Math.cos(x*.061+t*speed+phase)+1.6*.122*Math.cos(x*.122-t*2.6+phase)+.092*Math.sin(t*2.9));
  const f=n=>n.toFixed(3);let surface='M0 '+f(y(0));
  for(let x=0;x<100;x+=10){const n=x+10;surface+=' C'+f(x+10/3)+' '+f(y(x)+dy(x)*10/3)+' '+f(n-10/3)+' '+f(y(n)-dy(n)*10/3)+' '+n+' '+f(y(n))}
  return {surface,body:surface+' L100 101 L0 101 Z'};
 });
}
let liquidSerial=0;
function liquidMarkup(){
 const key='liquid-'+(++liquidSerial);
 return '<span class="auto-liquid" aria-hidden="true"><svg class="auto-liquid-level" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false"><defs><linearGradient id="'+key+'-depth" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#56d6f0" stop-opacity=".92"/><stop offset=".16" stop-color="#2ca7df" stop-opacity=".96"/><stop offset=".55" stop-color="#167bc0" stop-opacity=".98"/><stop offset="1" stop-color="#124783"/></linearGradient><linearGradient id="'+key+'-glass"><stop stop-color="#d9ffff" stop-opacity=".25"/><stop offset=".12" stop-color="#d9ffff" stop-opacity=".03"/><stop offset=".8" stop-color="#d9ffff" stop-opacity="0"/><stop offset="1" stop-color="#c0efff" stop-opacity=".24"/></linearGradient></defs><path data-liquid-body="0" fill="#a8f5ff" fill-opacity=".72"/><path data-liquid-body="1" fill="#398fe1" fill-opacity=".91"/><path data-liquid-body="2" fill="url(#'+key+'-depth)"/><path data-liquid-glass fill="url(#'+key+'-glass)"/><path data-liquid-surface="0" fill="none" stroke="#e0ffff" stroke-opacity=".82" stroke-width=".8"/><path data-liquid-surface="1" fill="none" stroke="#a1dfff" stroke-opacity=".7" stroke-width=".7"/><path data-liquid-surface="2" fill="none" stroke="#f1ffff" stroke-opacity=".9" stroke-width="1"/></svg></span>';
}
function drawLiquid(el,p,t,still=false){
 const geometry=autoLiquidGeometry(p,t,still);
 el.querySelectorAll('[data-liquid-body]').forEach(path=>path.setAttribute('d',geometry[Number(path.dataset.liquidBody)].body));
 el.querySelector('[data-liquid-glass]')?.setAttribute('d',geometry[2].body);
 el.querySelectorAll('[data-liquid-surface]').forEach(path=>path.setAttribute('d',geometry[Number(path.dataset.liquidSurface)].surface));
}
export function plannerDefaults(){return {boardSlots:[],workoutCards:[],exercisePool:[],weekPlans:[],scheduleDays:[],scheduleRepeats:[],boardTabs:{},boardPrefs:{},fitnessSelections:{},exerciseNotes:[]}}
export function cleanPlanner(data){
 const out=plannerDefaults();out.exerciseNotes=[...new Map(arr(data.exerciseNotes).filter(x=>x&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=200&&typeof x.note==='string').map(x=>[x.id,{id:x.id,note:x.note.slice(0,4000)}])).values()];out.fitnessSelections=cleanSelections(data.fitnessSelections);out.boardSlots=arr(data.boardSlots).filter(x=>x&&typeof x.id==='string'&&['meal','workout'].includes(x.kind)&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&typeof x.label==='string');
 out.exercisePool=[...new Map(arr(data.exercisePool).map(exerciseSnapshot).filter(Boolean).map(x=>[x.id,x])).values()];
 out.boardSlots=out.boardSlots.map(x=>x.kind==='workout'&&Array.isArray(x.plannedExercises)?{...x,plannedExercises:x.plannedExercises.filter(activityOK)}:x);
 // Migrate old secondary placeholders left behind by an emptied deck.
 // Explicitly created, not-yet-used slots have no plannedExercises field.
 const seenWorkoutDays=new Set();out.boardSlots=out.boardSlots.filter(x=>{if(x.kind!=='workout')return true;const first=!seenWorkoutDays.has(x.date);seenWorkoutDays.add(x.date);return first||!Array.isArray(x.plannedExercises)||x.plannedExercises.length>0;});
 out.workoutCards=arr(data.workoutCards).filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&arr(x.activities).length&&x.activities.every(activityOK));
 out.weekPlans=arr(data.weekPlans).filter(x=>x&&typeof x.id==='string'&&validCounts(x.counts));out.scheduleDays=arr(data.scheduleDays).filter(x=>x&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&(kinds.includes(x.type)||x.type===null)&&typeof x.id==='string');out.scheduleRepeats=arr(data.scheduleRepeats).filter(validScheduleRepeat).sort((a,b)=>a.start.localeCompare(b.start));
 out.boardTabs=Object.fromEntries(Object.keys(categories).filter(k=>Array.isArray(data.boardTabs?.[k])).map(k=>[k,[...new Set(data.boardTabs[k].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.slice(0,40)))].slice(0,30)]));
 out.boardTabs.meal=mealCustomSections(data);out.boardTabs.workout=workoutCustomSections(data);
 const p=data.boardPrefs||{};out.boardPrefs={mealView:views.includes(p.mealView)?p.mealView:'scroller',workoutView:views.includes(p.workoutView)?p.workoutView:'scroller',mealShape:shapes.meal.includes(p.mealShape)?p.mealShape:'circle',workoutShape:shapes.workout.includes(p.workoutShape)?p.workoutShape:'square',weekStart:Number.isInteger(p.weekStart)&&p.weekStart>=0&&p.weekStart<7?p.weekStart:1,barcodeHoldMs:Number.isInteger(p.barcodeHoldMs)&&p.barcodeHoldMs>=100&&p.barcodeHoldMs<=2000?p.barcodeHoldMs:250};
 return out
}
export function validCounts(c){return !!c&&kinds.every(k=>Number.isInteger(c[k])&&c[k]>=0&&c[k]<=7)&&kinds.reduce((n,k)=>n+c[k],0)===7}
export function recommendation(data,date){
 const prior=Array.from({length:14},(_,i)=>shift(date,-1-i));
 const active=prior.filter(d=>arr(data.moves).some(x=>x.date===d&&x.intensity!=='light')).length;
 const sleep=arr(data.wellness).filter(x=>prior.includes(x.date)&&Number.isFinite(x.sleep));const mean=sleep.length?sleep.reduce((n,x)=>n+x.sleep,0)/sleep.length:null;
 const goal=data.metabolicProfile?.goal;const poorSleep=mean!==null&&mean<Math.max(6,(data.metabolicProfile?.sleepGoal||8)-1);
 let workout=active?Math.max(1,Math.min(4,Math.round(active/2))):2;
 if(goal==='gain'&&active>=6&&!poorSleep)workout=Math.min(4,workout+1);
 if(poorSleep)workout=Math.min(workout,2);
 const rest=poorSleep?3:2,light=7-workout-rest;
 return {counts:{Workout:workout,Light:light,Rest:rest},reason:poorSleep?'More recovery based on recent sleep.':active?'Based on your recent exercise frequency and goal.':'A conservative starting mix; adjust it to your needs.'}
}
// Repeat snapshots are date-anchored, lazy and never log exercise.
const validDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00'))&&new Date(s+'T12:00:00').getFullYear()===Number(s.slice(0,4))&&dayKey(new Date(s+'T12:00:00'))===s;
const dayDistance=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
function validScheduleRepeat(r){return !!r&&validDate(r.start)&&r.id===r.start&&Number.isInteger(r.interval)&&r.interval>=0&&r.interval<=52&&(r.until===null||validDate(r.until)&&r.until>=r.start)&&Array.isArray(r.pattern)&&r.pattern.length===7&&r.pattern.every(t=>t===null||kinds.includes(t))&&validCounts(r.counts)}
function repeatRuleAt(data,date){return arr(data.scheduleRepeats).filter(r=>validScheduleRepeat(r)&&r.start<=date).sort((a,b)=>b.start.localeCompare(a.start))[0]||null}
function repeatingAt(data,date){const r=repeatRuleAt(data,date);return r?.interval&&(!r.until||date<=r.until)?r:null}
function recurringType(data,date){const r=repeatingAt(data,date);if(!r)return null;const n=dayDistance(r.start,date);return Math.floor(n/7)%r.interval===0?r.pattern[n%7]:null}
export function scheduleTypeAt(data,date){const row=arr(data.scheduleDays).find(x=>x.date===date);return row?(kinds.includes(row.type)?row.type:null):recurringType(data,date)}
export function setScheduleRepeat(data,date,{interval,ending='never',occurrences=4,until=null}){
 const w=weekState(data,date),start=w.start,n=Number(interval);
 if(!Number.isInteger(n)||n<0||n>52)throw Error('Choose an interval from 1 to 52 weeks.');
 let end=null;if(n&&ending==='after'){const count=Number(occurrences);if(!Number.isInteger(count)||count<1||count>520)throw Error('Choose 1 to 520 occurrences.');end=shift(start,7*n*(count-1)+6)}
 else if(n&&ending==='date'){if(!validDate(until)||until<start)throw Error('Choose an end date on or after this week starts.');end=until}
 else if(n&&ending!=='never')throw Error('Choose a valid end option.');
 const pattern=w.dates.map(d=>scheduleTypeAt(data,d));
 if(n&&!pattern.some(Boolean))throw Error('Assign at least one schedule card before repeating.');
 // Preserve the selected week when stopping or replacing a series.
 for(const d of w.dates){const t=scheduleTypeAt(data,d);if(t&&!arr(data.scheduleDays).some(x=>x.date===d))data.scheduleDays.push({id:d,date:d,type:t})}
 data.scheduleRepeats=arr(data.scheduleRepeats).filter(r=>r.start<start);
 data.scheduleRepeats.push({id:start,start,interval:n,until:end,pattern,counts:{...w.counts}});
 return data.scheduleRepeats.at(-1)
}
function writeScheduleDay(data,date,type){
 data.scheduleDays=arr(data.scheduleDays).filter(x=>x.date!==date);
 if(type!==null||recurringType(data,date))data.scheduleDays.push({id:date,date,type});
}
export function weekState(data,date){
 const start=weekStart(date,data.boardPrefs?.weekStart??1),dates=Array.from({length:7},(_,i)=>shift(start,i)),suggestion=recommendation(data,start);
 const days=dates.map(date=>({id:date,date,type:scheduleTypeAt(data,date)})).filter(x=>x.type),used=Object.fromEntries(kinds.map(k=>[k,days.filter(x=>x.type===k).length]));
 const repeat=repeatingAt(data,start);let counts=arr(data.weekPlans).find(x=>x.id===start)?.counts||(repeat&&Math.floor(dayDistance(repeat.start,start)/7)%repeat.interval===0?repeat.counts:null)||suggestion.counts;
 // A changed week-start may group previously assigned days differently.
 if(kinds.some(k=>counts[k]<used[k])){counts={...used};let n=7-days.length;for(const k of ['Rest','Light','Workout']){const a=Math.min(n,Math.max(0,suggestion.counts[k]-counts[k]));counts[k]+=a;n-=a}counts.Rest+=n}
 return {start,dates,days,counts,used,repeat,remaining:Object.fromEntries(kinds.map(k=>[k,counts[k]-used[k]])),suggestion}
}
export function setSchedule(data,date,type){
 if(!kinds.includes(type))throw Error('Invalid schedule type');
 const w=weekState(data,date),current=w.days.find(x=>x.date===date);if(current?.type===type)return false;
 if(w.remaining[type]<1)throw Error('No '+type.toLowerCase()+' cards remain this week.');
 if(!data.weekPlans.some(x=>x.id===w.start))data.weekPlans.push({id:w.start,counts:{...w.counts}});
 writeScheduleDay(data,date,type);return true
}
// Transfer an assigned calendar card without changing the weekly inventory.
export function moveSchedule(data,from,to){
 const w=weekState(data,from),source=w.days.find(x=>x.date===from);
 if(!source||from===to)return false;
 if(to!==null&&!w.dates.includes(to))throw Error('Move within the same week.');
 const other=to===null?null:w.days.find(x=>x.date===to);
 if(!data.weekPlans.some(x=>x.id===w.start))data.weekPlans.push({id:w.start,counts:{...w.counts}});
 writeScheduleDay(data,from,other?.type||null);
 if(to!==null)writeScheduleDay(data,to,source.type);
 return true;
}
export function setWeekCounts(data,date,counts){const w=weekState(data,date);if(!validCounts(counts))throw Error('Choose exactly seven cards.');if(kinds.some(k=>counts[k]<w.used[k]))throw Error('Remove assigned days before reducing their card count.');data.weekPlans=data.weekPlans.filter(x=>x.id!==w.start);data.weekPlans.push({id:w.start,counts:{...counts}})}
export function dayBalance(data,date,today=dayKey()){
 if(date>today)return null;
 const foods=arr(data.foods).filter(x=>x.date===date),sum=totals(foods).kcal;
 if(!foods.length||sum.missing)return null;
 const p=metabolicPlan(data.metabolicProfile,arr(data.moves).filter(x=>x.date===date),sum.sum);
 return p?Math.round(sum.sum-p.tdee):null
}
export function monthState(data,date,today=dayKey()){
 const d=new Date(date+'T12:00:00'),start=dayKey(new Date(d.getFullYear(),d.getMonth(),1,12)),end=new Date(d.getFullYear(),d.getMonth()+1,0,12).getDate(),first=data.boardPrefs?.weekStart??1;
 const cells=Array.from({length:end},(_,i)=>{const key=shift(start,i);return {key,day:i+1,value:dayBalance(data,key,today),scheduleType:scheduleTypeAt(data,key)}});
 const offset=(new Date(start+'T12:00:00').getDay()-first+7)%7,padded=[...Array(offset).fill(null),...cells];while(padded.length%7)padded.push(null);
 const sum=xs=>{const known=xs.filter(x=>x&&x.value!==null);return known.length?known.reduce((n,x)=>n+x.value,0):null};
 const weeks=Array.from({length:padded.length/7},(_,i)=>{const days=padded.slice(i*7,i*7+7);return {days,total:sum(days)}});
 return {start,cells,weeks,total:sum(cells),known:cells.filter(x=>x.value!==null).length}
}
export function logShortcut(data,kind,template,slot,date,uid){
 if(!['meal','workout'].includes(kind)||!slot||slot.kind!==kind||slot.date!==date)throw Error('Invalid assignment');
 const entries=kind==='meal'?template?.items:template?.activities;
 if(!arr(entries).length||!(kind==='meal'?entries.every(validEntry):entries.every(activityOK)))throw Error('This shortcut needs complete source entries.');
 const key=kind==='meal'?'foods':'moves';
 data[key]=data[key].filter(x=>x.slotId!==slot.id);
 for(const item of entries)data[key].push({...clone(item),id:uid(),date,slotId:slot.id,...(kind==='meal'?{meal:slot.label,nutrients:normalize(item.nutrients)}:{})});
 const next={...slot,templateId:template.id,templateName:template.name};data.boardSlots=data.boardSlots.filter(x=>x.id!==slot.id);data.boardSlots.push(next);return next
}
// The last meal slot for this date is the quick-add destination.
export function mealFoodSlot(data,date,id,uid){
 const slots=data.boardSlots.filter(x=>x.kind==='meal'&&x.date===date);
 if(id==='recent'&&slots.length)return slots.at(-1);
 const existing=slots.find(x=>x.id===id);if(existing)return existing;
 if(!['first','new','recent'].includes(id))return null;
 const n=Math.max(0,slots.length,...slots.map(x=>Number(x.label.match(/^Meal (\d+)$/)?.[1])||0))+1;
 const slot={id:uid(),kind:'meal',date,label:'Meal '+String(n).padStart(2,'0')};
 data.boardSlots.push(slot);return slot;
}
// Coordinates are normalized to the folder diameter; placement is independent
// of viewport, zoom or device. Reserve the name and TAB footer strips.
export function snapMealPosition(wanted,occupied=[],radius=.19,diamond=false){
 const valid=(x,y)=>Math.abs(y)<=.65&& (diamond?Math.abs(x)+Math.abs(y)<=1-radius*1.35:Math.hypot(x,y)<=.97-radius);
 const desired={x:Number.isFinite(wanted?.x)?wanted.x:0,y:Number.isFinite(wanted?.y)?wanted.y:0};
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 if(valid(desired.x,desired.y)&&occupied.every(q=>distance(desired,q)>=radius+(q.radius??radius)-Math.min(radius,q.radius??radius)*.20))return {x:Number(desired.x.toFixed(4)),y:Number(desired.y.toFixed(4))};
 const points=[desired];for(let y=-.59;y<=.591;y+=.035)for(let x=-.85;x<=.851;x+=.035)points.push({x,y});
 let best=null,score=Infinity;for(const p of points){if(!valid(p.x,p.y))continue;const overlap=occupied.reduce((n,q)=>n+Math.max(0,radius+(q.radius??radius)-distance(p,q)-Math.min(radius,q.radius??radius)*.20)**2,0),cost=overlap*10000+distance(p,desired);if(cost<score){best=p;score=cost}}
 return {x:Number((best?.x??0).toFixed(4)),y:Number((best?.y??0).toFixed(4))};
}
// Diameter as a fraction of the meal bubble, monotonically decreasing with
// the visible item count. Ring layouts leave just enough space for each icon.
export function mealFoodRadius(count,diamond=false){
 const r=count>9?.24*Math.sqrt(9/count):[0,.76,.44,.39,.35,.31,.29,.27,.255,.24][Math.max(1,count)];
 return diamond?r*.80:r;
}
export function mealFoodPositions(entries,diamond=false){
 const n=entries.length,radius=mealFoodRadius(n,diamond);
 let defaults=n===1?[[0,0]]:n===2?[[-.43,0],[.43,0]]:n===4?[[-.36,-.36],[.36,-.36],[-.36,.36],[.36,.36]]:[...(n>=7?[[0,0]]:[]),...Array.from({length:n-(n>=7?1:0)},(_,i)=>{const k=n-(n>=7?1:0),a=(i/k)*Math.PI*2-Math.PI/2,r=n===3?.46:n>=7?.59:.55;return [Math.cos(a)*r,Math.sin(a)*r]})];
 if(n>9){const grid=[],step=radius*1.83,row=step*Math.sqrt(3)/2;for(let j=-Math.ceil(.65/row);j<=Math.ceil(.65/row);j++)for(let i=-Math.ceil(1/step);i<=Math.ceil(1/step);i++){const x=(i+(Math.abs(j)%2)*.5)*step,y=j*row;if(Math.abs(y)<=.65&&(diamond?Math.abs(x)+Math.abs(y)<=1-radius*1.35:Math.hypot(x,y)<=.97-radius))grid.push([x,y])}grid.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));defaults=grid.slice(0,n)}
 function pack(saved){const placed=[],out=new Map();for(const [i,item] of entries.entries()){const d=defaults[i]||[0,0],pos=snapMealPosition((saved?item.mealPosition:null)??{x:d[0],y:d[1]},placed,radius,diamond);placed.push({...pos,radius});out.set(item.id,{...pos,radius})}return {placed,out}}
 const preferred=pack(true);
 // When the count changes, old positions can prevent a large icon from fitting.
 // Repack only when necessary rather than letting one icon hide another.
 const excessive=preferred.placed.some((p,i)=>preferred.placed.slice(i+1).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<radius*1.72));
 return excessive?pack(false).out:preferred.out;
}
export function raiseMealFood(items,item){
 const layer=items.reduce((max,x)=>Math.max(max,Number(x.mealLayer)||0),0)+1;
 item.mealLayer=layer;return layer;
}
export function transferMealFood(data,date,foodId,destination,uid,position=null){
 const item=data.foods.find(x=>x.id===foodId&&x.date===date&&x.slotId&&data.boardSlots.some(s=>s.id===x.slotId&&s.kind==='meal'&&s.date===date));
 if(!item)return false;
 if(destination===null){data.foods=data.foods.filter(x=>x!==item);return true}
 const slot=mealFoodSlot(data,date,destination,uid);if(!slot||slot.id===item.slotId&&!position)return false;
 item.slotId=slot.id;item.meal=slot.label;if(position)item.mealPosition=position;else delete item.mealPosition;return true;
}
export function createPlanner({get,date,setDate,save,render,toast,uid,target,navigate,openExercise=()=>{},mealExtras=()=>'',mealSearch=()=>'',workoutSearch=()=>'',openRecipe=()=>{},openSavedMealChain=()=>{},openLoggedMealChain=()=>{},mealPreview=()=>''}){
 let active={meal:'All',workout:'All'},deckTab='All',chosen=null,drag=null,justCreated=null,suppressClick=0,ghost=null;const deckFocus=new Map(),deckFaces=new Set(),deckSeen=new Set();let lifted=null;
 const state=()=>get(),prefs=()=>state().boardPrefs||{},list=k=>k==='meal'?arr(state().meals):arr(state().workoutCards);
 const exercisePool=()=>arr(state().exercisePool);
 const exerciseIds=()=>exercisePool().map(x=>x.id);
 function refreshWorkoutBoard(){
  const el=document.querySelector('.workout-board');if(!el)return;const rail=el.querySelector('.workout-pool-tabs')?.scrollLeft||0,scroll=el.querySelector('.planner-pool-cards')?.scrollLeft||0,deckRail=el.querySelector('.workout-deck-filters')?.scrollLeft||0,deckScroll=el.querySelector('.planner-slot-grid')?.scrollLeft||0,full=el.classList.contains('planner-full');
  if(full&&el.querySelector(':scope > .fitness-search-window')){const template=document.createElement('template');template.innerHTML=board('workout',true);const fresh=template.content.firstElementChild;for(const selector of ['.planner-head','.planner-slot-grid','.planner-pool'])el.querySelector(':scope > '+selector)?.replaceWith(fresh.querySelector(':scope > '+selector));el.dispatchEvent(new Event('fitness:pool-resized',{bubbles:true}))}else el.outerHTML=board('workout',full);const next=document.querySelector('.workout-board');if(next){const r=next.querySelector('.workout-pool-tabs'),s=next.querySelector('.planner-pool-cards');if(r)r.scrollLeft=rail;if(s)s.scrollLeft=scroll;const d=next.querySelector('.workout-deck-filters'),g=next.querySelector('.planner-slot-grid');if(d)d.scrollLeft=deckRail;if(g)g.scrollLeft=deckScroll}
 }
 function toggleExercise(x){const card=exerciseSnapshot(x);if(!card)return false;const existing=exercisePool().some(a=>a.id===card.id);state().exercisePool=existing?exercisePool().filter(a=>a.id!==card.id):[...exercisePool(),card];if(chosen?.kind==='exercise'&&chosen.id===card.id&&existing)chosen=null;if(!existing)active.workout='All';save();refreshWorkoutBoard();return !existing}
 function importExercises(xs){const next=new Map(exercisePool().map(x=>[x.id,x]));for(const x of xs.map(exerciseSnapshot).filter(Boolean))if(!next.has(x.id))next.set(x.id,x);if(next.size!==exercisePool().length){state().exercisePool=[...next.values()];save();refreshWorkoutBoard()}}
 const customFor=k=>k==='workout'?workoutCustomSections(state()):mealCustomSections(state());
 const tabsFor=k=>[...categories[k],...customFor(k)];
 const category=(k,x)=>x.category||(k==='meal'?x.items?.[0]?.meal==='Snack'?'Snacks':x.items?.[0]?.meal||'Saved':'Saved');
 const slots=k=>state().boardSlots.filter(x=>x.kind===k&&x.date===date());
 const deckMatches=(slot,tab)=>{if(tab==='All')return true;const entries=arr(slot.plannedExercises),exercises=entries.map(deckExercise),saved=list('workout').find(x=>x.id===slot.templateId),type=slot.workoutType?.replace(/ Body$/,'')||saved?.category||(exercises.length?inferWorkoutType(exercises):'');if(!entries.length&&!saved&&!type)return false;return workoutInSection({name:slot.label,category:type,activities:entries.length?entries:arr(saved?.activities)},tab,customFor('workout'))||exercises.some(x=>workoutInSection(x,tab,customFor('workout'),true))};

 const logs=(k,id)=>state()[k==='meal'?'foods':'moves'].filter(x=>x.slotId===id);
 const numLabel=(k,n)=> (k==='meal'?'Meal ':'Workout ')+String(n).padStart(2,'0');
 const commit=(msg)=>{save();render();if(msg)toast(msg)};
 const selectOptions=(items,selected)=>items.map(x=>'<option '+(x===selected?'selected':'')+'>'+esc(x)+'</option>').join('');
 function stats(k,entries){if(k==='meal'){const t=totals(entries),macro=['protein','carbs','fat'].map(x=>t[x].missing?'—':fmt(t[x].sum,1));return '<span>'+fmt(t.kcal.sum)+' kcal</span><strong class="planner-tab-value">'+displayTabs(tabs(t.kcal.sum,target()))+' TABs</strong><small>P '+macro[0]+' · C '+macro[1]+' · F '+macro[2]+' g</small>'}
 const plan=metabolicPlan(state().metabolicProfile,entries,0);return '<span>'+entries.length+' exercises · '+fmt(entries.reduce((n,x)=>n+x.minutes,0),1)+' min</span><strong class="planner-tab-value">'+(plan?fmt(plan.eat)+' kcal est.':'— kcal')+'</strong>'}
 function mini(k,x,i){return '<article class="planner-mini '+(chosen?.kind===k&&chosen.id===x.id?'picked':'')+'" style="--card-index:'+i+'" data-card-id="'+esc(x.id)+'"><button class="planner-grip" draggable="false" data-drag-kind="'+k+'" data-drag-id="'+esc(x.id)+'" aria-label="Drag '+esc(x.name)+'" title="Drag to a slot">⠿</button><button class="planner-card-main" data-board="pick" data-kind="'+k+'" data-id="'+esc(x.id)+'" aria-pressed="'+(chosen?.kind===k&&chosen.id===x.id)+'">'+icon(k)+'<b>'+esc(x.name)+'</b>'+stats(k,k==='meal'?x.items:x.activities)+'</button><button class="planner-edit-mini" data-board="edit-template" data-kind="'+k+'" data-id="'+esc(x.id)+'" aria-label="Edit '+esc(x.name)+'">⋯</button></article>'}
 function exerciseCard(x,i,deck=null){
  const selected=!deck&&chosen?.kind==='exercise'&&chosen.id===x.id,path=x.images?.find(imagePath),src=path?exerciseImageBase+path.split('/').map(encodeURIComponent).join('/'):'',f=exerciseCardFacts(x);
  const mark={strength:'<path d="M2 7v6m3-8v10m10-10v10m3-8v6M5 10h10"/>',cardio:'<path d="M2 10h4l2-5 4 10 2-5h4"/>',mobility:'<circle cx="10" cy="4" r="2"/><path d="m3 10 7-4 7 4m-7-4v6l-5 5m5-5 5 5"/>',power:'<path d="m11 2-8 10h6l-1 6 9-10h-6z"/>'}[f.kind];
  const emblem='<svg class="tcg-type-emblem" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+mark+'</svg>';
  const levelDots=Array.from({length:3},(_,n)=>'<i class="'+(n<f.rank?'lit':'')+'"></i>').join('');
  const summary=[x.name,f.category,f.equipment,'Primary: '+f.muscles,'Secondary: '+f.secondaryMuscles,'Difficulty: '+f.level,f.mechanic,f.force].filter(Boolean).join(' · ');
  return '<article class="planner-mini exercise-tcg tcg-compact'+(selected?' picked':'')+'" '+(deck?'data-deck-card="'+esc(deck.slot)+'" data-deck-index="'+deck.index+'" data-drag-kind="deck-exercise" data-drag-slot="'+esc(deck.slot)+'" data-drag-index="'+deck.index+'"':'data-exercise-card="'+esc(x.id)+'" data-drag-kind="exercise"')+' data-tcg-kind="'+f.kind+'" draggable="false" data-drag-id="'+esc(x.id)+'" title="'+esc(summary)+'">'+
  '<div class="exercise-tcg-head"><b title="'+esc(x.name)+'">'+esc(x.name)+'</b></div>'+
  '<button class="planner-card-main exercise-tcg-main" data-board="'+(deck?'deck-main':'exercise-pick')+'" data-kind="'+(deck?'workout':'exercise')+'" data-id="'+esc(deck?deck.slot:x.id)+'" data-value="'+(deck?deck.index:'')+'" aria-pressed="'+selected+'" aria-label="'+esc('View '+summary)+'">'+
  '<span class="exercise-tcg-art">'+icon('workout')+(src?'<img draggable="false" loading="'+(deck||i<4?'eager':'lazy')+'" decoding="async" alt="'+esc(x.name)+'" src="'+esc(src)+'">':'')+'<span class="tcg-art-emblem">'+emblem+'</span></span>'+
  '<span class="tcg-classline"><span>'+esc(f.category)+'</span><span>'+esc(f.mechanic||f.force||'')+'</span></span>'+
  '<span class="exercise-tcg-type" title="'+esc(f.equipment)+'">'+esc(f.equipment)+'</span>'+
  '<span class="exercise-tcg-muscle"><span class="tcg-muscle-column tcg-primary" title="'+esc(f.muscles)+'"><span class="tcg-micro-label">Primary</span><b>'+esc(f.target)+'</b></span><span class="tcg-muscle-column tcg-secondary" title="'+esc(f.secondaryMuscles)+'"><span class="tcg-micro-label">Secondary</span><b>'+esc(f.secondaryTarget)+'</b></span></span>'+
  '</button><div class="tcg-footer" aria-label="'+esc('Difficulty: '+f.level)+'"><span class="tcg-difficulty" title="'+esc(f.level)+'">'+levelDots+'</span><span class="tcg-level">'+esc(f.level==='Not Recorded'?'—':f.level)+'</span>'+
  (deck?'<button type="button" class="tcg-return" data-board="deck-return" data-kind="workout" data-id="'+esc(deck.slot)+'" data-value="'+deck.index+'" aria-label="Return '+esc(x.name)+' to pool" title="Return To Pool">↩</button>':'<button type="button" class="exercise-tcg-star" data-board="exercise-unstar" data-kind="exercise" data-id="'+esc(x.id)+'" aria-label="Remove '+esc(x.name)+' from pool" title="Remove From Pool">★</button>')+'</div></article>'
 }
 function deckExercise(entry){return exercisePool().find(x=>x.id===entry.exerciseId)||exerciseSnapshot(entry.exercise)||exerciseSnapshot({id:entry.exerciseId||entry.name,name:entry.name})}
 const faceCache=new Map(),facePending=new Map();let faceQueue=Promise.resolve(),faceEngine=null;
 const productionAnatomy=/^[a-f0-9]{12,64}$/i.test(document.querySelector('meta[name="metabolic-build"]')?.content||'');
 function faceImage(key){
  if(faceCache.has(key))return Promise.resolve(faceCache.get(key));
  if(facePending.has(key))return facePending.get(key);
  const job=faceQueue.then(async()=>{let host,view;try{
   faceEngine??=import('./anatomy-engine.mjs');const engine=await faceEngine;
   host=document.createElement('div');host.setAttribute('aria-hidden','true');host.style.cssText='position:fixed;left:-9999px;top:0;width:182px;height:261px;opacity:0;pointer-events:none';document.body.append(host);
   view=await engine.createAnatomyView(host,{model:'androgynous',rotation:0,onSelect(){},onHover(){}});if(!view)throw Error('Anatomy unavailable');
   const selection=Object.fromEntries(JSON.parse(key).flatMap(m=>[[m+'|left','target'],[m+'|right','target']]));
   view.setSelection(selection);await new Promise(resolve=>requestAnimationFrame(resolve));
   const copy=document.createElement('canvas');copy.width=view.canvas.width;copy.height=view.canvas.height;const ctx=copy.getContext('2d');ctx.drawImage(view.canvas,0,0);
   if(!ctx.getImageData(0,0,copy.width,copy.height).data.some((v,i)=>i%4===3&&v>0))throw Error('Empty anatomy render');
   const src=copy.toDataURL('image/png');faceCache.set(key,src);if(faceCache.size>48)faceCache.delete(faceCache.keys().next().value);return src;
  }catch{return null}finally{view?.dispose();host?.remove()}});
  facePending.set(key,job);faceQueue=job.then(()=>{});job.finally(()=>facePending.delete(key));return job;
 }
 function updateDeckAnatomy(){document.querySelectorAll('.workout-face-anatomy[data-face-muscles]:not([data-face-state])').forEach(el=>{const key=el.dataset.faceMuscles;el.dataset.faceState='loading';faceImage(key).then(src=>{if(!el.isConnected||el.dataset.faceMuscles!==key)return;if(!src){el.dataset.faceState='unavailable';if(productionAnatomy)el.textContent='Anatomy unavailable';return}const im=document.createElement('img');im.alt=el.getAttribute('aria-label')||'Workout anatomy';im.src=src;im.dataset.anatomyProfile='original';el.replaceChildren(im);el.dataset.faceState='ready'})})}
 if(typeof MutationObserver!=='undefined'){const observer=new MutationObserver(updateDeckAnatomy);observer.observe(document.body,{childList:true,subtree:true})}
 function deckHTML(slot){
  const entries=slot.plannedExercises,n=entries.length,index=Math.min(n-1,Math.max(0,deckFocus.get(slot.id)??n-1)),x=deckExercise(entries[index]);if(!deckSeen.has(slot.id)){deckSeen.add(slot.id);deckFaces.add(slot.id)}
  const result=workoutScore(entries.map(e=>({...e,exercise:deckExercise(e)})),slot.workoutType,projectedSelections(state().fitnessSelections)),face=deckFaces.has(slot.id),map=anatomyMap(Object.fromEntries(result.muscles.map(m=>[m,'deck-highlight']))).replace(/tabindex="0"/g,'tabindex="-1"').replace(/role="button"/g,'').replace(/id="xray-/g,'id="deck-'+esc(slot.id)+'-').replace(/url\(#xray-/g,'url(#deck-'+esc(slot.id)+'-');
  const faceCard='<article class="workout-face-card" data-drag-kind="workout-deck" data-drag-id="'+esc(slot.id)+'" data-workout-score="'+(result.score??'')+'" data-workout-coverage="'+result.coverage+'"><b title="'+esc(slot.label)+'">'+esc(slot.label)+'</b><small>'+esc(result.type)+' · '+n+' exercises</small><div class="workout-face-anatomy" data-face-muscles="'+esc(JSON.stringify([...result.muscles].sort()))+'" aria-label="'+esc(result.muscles.join(', '))+'">'+(productionAnatomy?'':map)+'</div><div class="workout-face-score"><span title="'+esc('Minimum effective training target: '+result.earned.toFixed(1)+' / '+result.required.toFixed(1)+' '+result.unit+'. '+(result.score===7?'Planning target reached; extra volume is not required by this score.':'Remaining: '+result.remaining.toFixed(1)+' '+result.unit+'.')+' Estimate, not measured exertion or a personal training prescription.')+'">Workout Progress</span><strong>'+workoutScoreLabel(result.score)+'<small>/7</small></strong></div>'+(result.blocked?'<small class="workout-face-warning">Excluded Muscle</small>':'')+'<button type="button" class="workout-face-open" data-board="deck-viewer" data-kind="workout" data-id="'+esc(slot.id)+'" aria-label="Open '+esc(slot.label)+' deck viewer" title="Open deck viewer"></button></article>';
  return '<div class="workout-deck" data-deck-size="'+n+'" aria-label="'+esc(slot.label+', '+n+' exercises')+'"><div class="workout-deck-stack" data-stack-depth="'+Math.min(3,n-1)+'">'+Array.from({length:Math.min(3,n-1)},(_,i)=>'<span class="workout-deck-back" style="--deck-layer:'+(i+1)+'" aria-hidden="true"></span>').reverse().join('')+ (face?faceCard:exerciseCard(x,index,{slot:slot.id,index}))+'</div><button type="button" class="workout-face-toggle" data-board="deck-face" data-id="'+esc(slot.id)+'" aria-label="'+(face?'Browse exercises':'Show deck face')+'">'+(face?'Browse ›':'‹ Face')+'</button>'+(!face&&n>1?'<div class="workout-deck-nav" aria-label="Exercise '+(index+1)+' of '+n+'"><button type="button" data-board="deck-cycle" data-kind="workout" data-id="'+esc(slot.id)+'" data-value="-1" aria-label="Previous exercise">‹</button><button type="button" data-board="deck-cycle" data-kind="workout" data-id="'+esc(slot.id)+'" data-value="1" aria-label="Next exercise">›</button></div>':'')+'</div>';
 }
 function slot(k,x,i){
  const workout=k==='workout',planned=workout&&arr(x?.plannedExercises).length>0,filled=planned||x&&!(workout&&Array.isArray(x.plannedExercises))&&logs(k,x.id).length,shape=prefs()[k+'Shape']||shapes[k][0],id=x?.id||'first',name=x?.label||numLabel(k,i+1);
  const outline='<svg class="slot-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+(shape==='circle'?'<circle cx="50" cy="50" r="47"/>':shape==='diamond'?'<polygon points="50,2 86,28 98,50 86,72 50,98 14,72 2,50 14,28"/>':shape==='weight'?'<polygon points="37,3 63,3 85,15 97,37 97,63 85,85 63,97 37,97 15,85 3,63 3,37 15,15"/>':'<rect x="3" y="3" width="94" height="94" rx="17"/>')+'</svg>';
  const rename='<button type="button" data-board="rename-slot" data-kind="'+k+'" data-id="'+esc(id)+'"'+(workout?' class="workout-slot-label" aria-label="Rename '+esc(name)+'" title="Rename Workout"':'')+'>'+(workout?esc(name):'Rename')+'</button>';
  if(!workout){
   const entries=x?logs(k,id):[],visible=entries,positions=mealFoodPositions(visible,shape==='diamond'),layers=new Map([...visible].sort((a,b)=>(a.mealLayer||0)-(b.mealLayer||0)).map((e,i)=>[e.id,i+1])),t=totals(entries);
   const folder=entries.length?(shape==='diamond'?outline:'')+'<div class="meal-food-folder" data-meal-folder="'+esc(id)+'"><button type="button" class="planner-slot-main meal-folder-title" data-board="drop" data-kind="meal" data-id="'+esc(id)+'" aria-label="Open '+esc(name)+'" title="'+esc(name)+'">'+esc(name)+'</button><div class="meal-food-grid" data-food-count="'+visible.length+'">'+visible.map(e=>{const p=positions.get(e.id);return '<button type="button" class="meal-food-icon" style="--food-x:'+((p.x+1)*50)+'%;--food-y:'+((p.y+1)*50)+'%;--food-size:'+(p.radius*100)+'%;z-index:'+layers.get(e.id)+'" data-food-x="'+p.x+'" data-food-y="'+p.y+'" data-food-radius="'+p.radius+'" data-meal-food="'+esc(e.id)+'" title="'+esc(e.name)+'" aria-label="Edit '+esc(e.name)+'">'+ingredientIconHTML(e.name)+'</button>'}).join('')+'</div><div class="meal-folder-footer">'+'<span title="'+fmt(t.kcal.sum,1)+' kcal">'+displayTabs(tabs(t.kcal.sum,target()))+' TABs</span>'+'</div></div>':outline+'<button type="button" class="planner-slot-main" data-board="drop" data-kind="meal" data-id="'+esc(id)+'" aria-label="'+esc(name)+'"><small>'+esc(name)+'</small>'+icon('plus')+'<span>Drop Food</span></button>';
   return '<div class="planner-slot-wrap"><div class="planner-slot '+shape+(entries.length?' filled meal-folder-filled':' empty')+'" data-drop-kind="meal" data-drop-id="'+esc(id)+'">'+folder+'</div><div class="slot-tools">'+rename+(x?'<button data-board="remove-slot" data-kind="meal" data-id="'+esc(id)+'">Remove</button>':'')+'</div></div>';
  }
  return '<div class="planner-slot-wrap'+(planned?' deck-slot-wrap':'')+'"><div class="planner-slot '+shape+(planned?' has-workout-deck':'')+(filled?' filled':' empty')+(justCreated===id?' born':'')+'" data-drop-kind="'+k+'" data-drop-id="'+esc(id)+'">'+(planned?deckHTML(x):outline+'<button type="button" class="planner-slot-main"'+(workout&&!filled?'':' data-board="drop"')+' data-kind="'+k+'" data-id="'+esc(id)+'"'+(workout&&!filled?' data-auto-hold="true" aria-describedby="auto-hint-'+esc(id)+'"':'')+' aria-label="'+esc(name)+'">'+(workout&&!filled?liquidMarkup():'')+(workout?'':'<small>'+esc(name)+'</small>')+icon(filled?k:'plus')+(filled?'<b>'+esc(x.templateName||name)+'</b>'+stats(k,logs(k,id)):workout?'<span class="auto-slot-label">Drop Exercises</span><small class="auto-hold-hint" id="auto-hint-'+esc(id)+'">Hold to Auto-Build</small>':'<span>Drop or tap</span>')+'</button>')+'</div><div class="slot-tools">'+rename+(!workout&&x?'<button data-board="remove-slot" data-kind="'+k+'" data-id="'+esc(id)+'">Remove</button>':'')+'</div></div>';
 }
 function board(k,full=false){
 const name=k==='meal'?'Meals':'Workouts',pool=list(k),ts=k==='meal'?['All','Favorites',...tabsFor(k)]:['All',...tabsFor(k)],tab=ts.includes(active[k])?active[k]:'All',shown=pool.filter(x=>tab==='All'||(k==='workout'?workoutInSection(x,tab,customFor(k)):mealPoolCategories(x,mealCustomSections(state())).includes(tab))),current=slots(k).filter(x=>k!=='workout'||deckMatches(x,ts.includes(deckTab)?deckTab:'All')),mode=prefs()[k+'View']||'scroller';
 const isWorkout=k==='workout',exercises=isWorkout?exercisePool().filter(x=>!excluded(x,projectedSelections(state().fitnessSelections))&&workoutInSection(x,tab,customFor(k),true)).sort((a,b)=>targetFit(b,projectedSelections(state().fitnessSelections))-targetFit(a,projectedSelections(state().fitnessSelections))):[],hasCards=shown.length+exercises.length>0;
 const custom=customFor(k);
 const tabs='<div class="planner-tabs workout-pool-tabs'+(isWorkout?' workout-custom-tabs':' meal-pool-tabs')+'" role="group" aria-label="'+name+' categories">'+ts.map(t=>'<button type="button" data-board="tab" data-kind="'+k+'" data-value="'+esc(t)+'" '+(custom.includes(t)?'data-custom-'+k+'-section="true" data-custom-section="true" aria-haspopup="menu" title="Hold to rename, delete or drag to reorder" ':'')+'aria-pressed="'+(t===tab)+'">'+esc(t)+'</button>').join('')+'<button type="button" class="section-customize '+k+'-customize" data-board="tabs-edit" data-kind="'+k+'" aria-label="Customize '+k+' sections" title="Customize '+(isWorkout?'Workout':'Meal')+' Sections"><svg class="planner-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="var(--surface,#284d75)"/><circle cx="15" cy="12" r="2" fill="var(--surface,#284d75)"/><circle cx="10" cy="18" r="2" fill="var(--surface,#284d75)"/></svg></button></div>';
 const viewLabel={scroller:'Scroller',grid:'Grid',list:'List'};
 const workoutViews='<div class="planner-view-switch workout-view-pill" role="group" aria-label="'+(isWorkout?'Workout':'Meal')+' card layout">'+views.map(v=>'<button type="button" data-board="view" data-kind="'+k+'" data-value="'+v+'" aria-label="'+viewLabel[v]+'" title="'+viewLabel[v]+'" aria-pressed="'+(mode===v)+'">'+icon(v)+'</button>').join('')+'</div>';
 const poolAction=isWorkout?'<button type="button" class="planner-pool-info" data-board="pool-info" data-kind="workout" aria-label="Workout Pool instructions" title="Workout Pool instructions">'+icon('info')+'</button>':'<button type="button" class="planner-add saved-add" data-board="create-template" data-kind="'+k+'" aria-label="Create saved '+k+'">'+icon('plus')+'</button>';
 const deckTabs=isWorkout?'<div class="workout-deck-filter-row"><div class="workout-deck-filters planner-tabs" role="group" aria-label="Workout deck categories" tabindex="0">'+ts.map(t=>'<button type="button" data-board="deck-tab" data-kind="workout" data-value="'+esc(t)+'" aria-pressed="'+(t===(ts.includes(deckTab)?deckTab:'All'))+'">'+esc(t)+'</button>').join('')+'</div></div>':'';
 const slotSection=heading(k,name,k==='meal'?'DRAG · DROP · BUILD YOUR MEALS':'',k==='meal'?'<button class="planner-text-button" data-board="settings" data-kind="meal" aria-label="Meals settings">⚙</button>':full?'<button class="planner-text-button" data-board="settings" data-kind="'+k+'" aria-label="'+name+' settings">'+icon('settings')+'</button>':'<button class="planner-text-button" data-go="'+(k==='meal'?'meals':'move')+'">Open ›</button>',deckTabs)+'<div class="planner-slot-grid'+(isWorkout&&current.length<=1?' workout-single-slot':'')+'">'+(current.length?current.slice(0,-1).map((x,i)=>slot(k,x,i)).join(''):'')+'<div class="planner-slot-pair">'+(current.length?slot(k,current.at(-1),current.length-1):slot(k,null,0))+'<button class="planner-bubble" data-board="drop" data-kind="'+k+'" data-id="new" data-drop-kind="'+k+'" data-drop-id="new" aria-label="Create '+numLabel(k,Math.max(1,current.length)+1)+'">'+icon('plus')+'</button></div></div>';
 const poolSection='<div class="planner-pool"'+(isWorkout?' data-drop-kind="exercise-pool" data-drop-id="pool"':'')+'><div class="planner-pool-head">'+heading('layers',isWorkout?'Pool':'Favorites','',poolAction)+'</div>'+'<div class="workout-pool-controls">'+tabs+workoutViews+'</div>'+(isWorkout?'':'<div class="meal-saved-content" role="region" aria-label="Saved meals" tabindex="0">'+mealExtras(tab,true))+(tab==='Favorites'&&!isWorkout?'':hasCards?'<div class="planner-scroller-shell">'+(mode==='scroller'?'<button class="planner-scroll-arrow" data-board="scroll" data-kind="'+k+'" data-value="-1" aria-label="Previous cards">‹</button>':'')+'<div class="planner-pool-cards mode-'+mode+'">' +exercises.map((exercise,index)=>exerciseCard(exercise,index,null)).join('')+shown.map((x,i)=>mini(k,x,i)).join('')+'</div>'+(mode==='scroller'?'<button class="planner-scroll-arrow" data-board="scroll" data-kind="'+k+'" data-value="1" aria-label="Next cards">›</button>':'')+'</div>':'<div class="planner-empty">'+icon(k)+'<b>'+ (isWorkout?'No starred exercises in this tab':'No saved meals in this tab')+'</b>'+(isWorkout?'<small>Star exercises in the catalogue to fill your pool.</small>':'<button data-board="create-template" data-kind="'+k+'">Create your first card</button>')+'</div>')+(isWorkout?'':(chosen?.kind==='meal'&&pool.find(x=>x.id===chosen.id)?mealPreview(pool.find(x=>x.id===chosen.id)):'')+'</div>')+(isWorkout?'<div class="workout-pool-reserve" aria-hidden="true"></div>':'')+'</div>';
 return '<section class="aurora-glass planner-board '+k+'-board '+(full?'planner-full':'planner-dashboard')+'">'+(slotSection+(isWorkout?(full?'<div class="fitness-search-window">'+workoutSearch()+'</div>':''):mealSearch())+poolSection)+'</section>';
 }

 function balanceChart(m){const known=m.cells.filter(x=>x.value!==null),cumulative=[];let sum=0;for(const x of known){sum+=x.value;cumulative.push({x:x.day,y:sum})}const low=Math.min(0,...cumulative.map(x=>x.y)),high=Math.max(0,...cumulative.map(x=>x.y)),range=Math.max(1,high-low),px=d=>12+(d-1)/Math.max(1,m.cells.length-1)*296,py=v=>8+(high-v)/range*61;const points=cumulative.map(p=>px(p.x)+','+py(p.y)).join(' ');return '<svg class="planner-balance-chart" viewBox="0 0 320 78" role="img" aria-label="Cumulative estimated energy balance"><defs><linearGradient id="balance-fill" x2="0" y2="1"><stop stop-color="#62f2c4" stop-opacity=".45"/><stop offset="1" stop-color="#62f2c4" stop-opacity="0"/></linearGradient></defs><path d="M12 8H308M12 30H308M12 52H308M12 69H308" stroke="currentColor" opacity=".13"/>'+(points?'<polygon points="'+px(cumulative[0].x)+',69 '+points+' '+px(cumulative.at(-1).x)+',69" fill="url(#balance-fill)"/><polyline points="'+points+'" stroke="#e7fbff" stroke-width="1.7" stroke-linejoin="round" fill="none"/>'+cumulative.map((p,i)=>'<circle cx="'+px(p.x)+'" cy="'+py(p.y)+'" r="2.7" fill="'+(known[i].value>0?'#ff90b6':'#8bf9db')+'"/>').join(''):'<text x="160" y="41" text-anchor="middle" fill="currentColor" opacity=".65" font-size="11">Log food and set a metabolic plan</text>')+'</svg>'}
 const signClass=v=>v===null?'unknown':v<0?'deficit':v>0?'surplus':'even';
 function calendar(full=false){const m=monthState(state(),date()),d=new Date(m.start+'T12:00:00'),first=prefs().weekStart??1;return '<section class="aurora-glass planner-calendar">'+heading('chart','Calendar','MONTHLY TRACKER','<button class="planner-text-button" data-go="schedule">Open ›</button>')+'<div class="planner-month-head"><div><b>'+esc(d.toLocaleDateString(undefined,{month:'short',year:'numeric'}))+'</b><div class="planner-month-nav"><button data-board="month" data-value="-1" aria-label="Previous month">‹</button><button data-board="today">Today</button><button data-board="month" data-value="1" aria-label="Next month">›</button></div></div><div class="planner-total '+signClass(m.total)+'"><small>Monthly total</small><strong>'+signed(m.total)+' <small>kcal</small></strong></div></div>'+(full&&m.known>=2?balanceChart(m):'')+'<div class="planner-month-grid">'+Array.from({length:7},(_,i)=>'<small class="planner-weekday">'+new Date(2026,0,4+(first+i)%7).toLocaleDateString(undefined,{weekday:'short'})+'</small>').join('')+'<small class="planner-weekday">Week</small>'+m.weeks.map((w,i)=>w.days.map(x=>x?'<button class="planner-day '+signClass(x.value)+' '+(x.scheduleType?'schedule-mark-'+x.scheduleType.toLowerCase():'')+'" data-board="date" data-value="'+x.key+'" data-schedule-type="'+(x.scheduleType||'')+'" aria-pressed="'+(x.key===date())+'" aria-label="'+x.key+' '+signed(x.value)+' kcal'+(x.scheduleType?' · '+x.scheduleType:'')+'"><b>'+x.day+'</b><small>'+signed(x.value)+'</small></button>':'<span></span>').join('')+'<div class="planner-week-total '+signClass(w.total)+'"><small>W'+(i+1)+'</small><b>'+signed(w.total)+'</b></div>').join('')+'</div><div class="planner-calendar-note"><span>● Deficit</span><span>● Surplus</span><small>'+m.known+' logged days · estimated, partial logs may change</small></div></section>'}
 function schedule(full=false){
 const w=weekState(state(),date()),typeIcon=t=>t==='Workout'?'workout':t==='Light'?'light':'rest';
 const selected=(kind,id)=>chosen?.kind===kind&&chosen.id===id;
 const tile=t=>'<span class="schedule-calendar-art"><i></i><i></i>'+icon(typeIcon(t))+'</span>';
 const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/></svg>';
 return '<section data-schedule-design="owner-blueprint-v3" class="aurora-glass planner-schedule schedule-blueprint '+(full?'planner-full':'planner-dashboard')+'"><div class="schedule-blueprint-inner">'+heading('calendar','Schedule','BUILD THIS WEEK',full?'<button class="planner-text-button" data-board="schedule-settings" aria-label="Schedule settings">⚙</button>':'<button class="planner-text-button" data-go="schedule">Open ›</button>')+
 '<div class="planner-schedule-title"><div class="schedule-week-nav"><button type="button" data-board="schedule-week" data-value="-1" aria-label="Previous week">‹</button><small title="'+esc(w.start+' — '+w.dates[6])+'">'+esc(new Date(w.start+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'}))+'–'+esc(new Date(w.dates[6]+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'}))+'</small><button type="button" data-board="schedule-week" data-value="1" aria-label="Next week">›</button></div><button type="button" class="schedule-repeat-toggle" data-board="schedule-repeat" aria-haspopup="dialog" aria-pressed="'+!!w.repeat+'" title="'+(w.repeat?'Repeating every '+w.repeat.interval+' week(s)':'Repeat schedule')+'">↻ Repeat</button><button class="planner-auto" data-board="recommend">'+icon('spark')+' Auto</button></div>'+
 '<div class="planner-week-builder">'+w.dates.map(d=>{const a=w.days.find(x=>x.date===d);return '<div><small>'+esc(new Date(d+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'}))+'</small><button type="button" class="schedule-token '+(a?a.type.toLowerCase():'unassigned')+'" data-board="schedule-drop" data-id="'+d+'" data-drop-kind="schedule" data-drop-id="'+d+'" '+(a?'data-drag-kind="schedule-day" data-drag-id="'+d+'" data-schedule-type="'+a.type+'" draggable="false" ':'')+'aria-pressed="'+selected('schedule-day',d)+'" aria-label="'+d+' '+(a?.type||'Unassigned')+'">'+icon(a?typeIcon(a.type):'plus')+(a?'<b>'+a.type+'</b>':'')+'</button></div>'}).join('')+'</div>'+
 (full?'<div class="planner-pool-label">'+arrow+'<b>Drag &amp; drop planner</b><small>'+ (chosen?.kind==='schedule'?'Choose a day for '+esc(chosen.id):chosen?.kind==='schedule-day'?'Choose a day or return to pool':'Tap or drag a schedule into any day')+'</small></div>':'')+
 '<div class="schedule-pool" data-drop-kind="schedule-pool">'+kinds.map(t=>'<button type="button" class="schedule-pool-token '+t.toLowerCase()+'" data-board="schedule-pick" data-id="'+t+'" data-drag-kind="schedule" data-drag-id="'+t+'" data-schedule-type="'+t+'" draggable="false" aria-pressed="'+selected('schedule',t)+'" '+(w.remaining[t]<=0&&(full||chosen?.kind!=='schedule-day')?'disabled':'')+' '+(!full&&chosen?.kind==='schedule-day'?'aria-label="Return selected day to pool"':'')+'>'+tile(t)+'<span class="schedule-pool-copy"><span>'+t+'</span><b>×'+w.remaining[t]+'</b></span><span class="schedule-grip" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span></button>').join('')+'</div>'+
 (full?'<button type="button" class="schedule-return-zone" data-board="schedule-return" data-drop-kind="schedule-pool" aria-label="Return selected day to pool"><span class="schedule-return-symbol">'+icon('plus')+'</span><span class="schedule-return-long">You can drag items from here into the week above, or drag a day item back here to remove it.</span></button>'+
 '<button type="button" class="planner-settings-link" data-board="schedule-settings">⚙ Weekly counts &amp; start day</button>':'')+'</div></section>';
 }
 function dialog(title,body,onSubmit){const d=document.createElement('dialog');d.className='planner-dialog';d.innerHTML='<form><div class="planner-dialog-head"><h2>'+esc(title)+'</h2><button type="button" data-dismiss aria-label="Close">×</button></div>'+body+'<button class="primary" type="submit">Save</button></form>';document.body.append(d);d.showModal();d.querySelector('[data-dismiss]').onclick=()=>d.close();d.onclose=()=>d.remove();d.querySelector('form').onsubmit=e=>{e.preventDefault();e.stopPropagation();try{onSubmit(new FormData(e.target),d);d.close()}catch(err){toast(err.message)}};return d}
 function createTemplate(k,id){const existing=list(k).find(x=>x.id===id);if(k==='meal'&&(existing?.category==='Recipes'||(!existing&&active.meal==='Recipes'))){openRecipe(existing||null);return}const ts=tabsFor(k),categoryNow=existing?(k==='workout'?(ts.includes(existing.category)?existing.category:workoutPoolCategories(existing)[0]):(ts.find(t=>sectionKey(t)===sectionKey(existing.category))||'Routine')):!ts.includes(active[k])?ts[0]:active[k],basic='<label>Name<input name="name" maxlength="80" required value="'+esc(existing?.name||'')+'"></label><label>Tab<select name="category">'+selectOptions(ts,categoryNow)+'</select></label>';
 if(k==='meal'){const foods=state().foods.filter(x=>x.date===date());if(!existing&&!foods.length){openRecipe(null);return}
 const body=basic+(existing?'<p class="muted">Saved ingredients and nutrition will be preserved.</p>':'<p class="muted">Select the logged ingredients to combine in your meal.</p><div class="planner-ingredient-list">'+foods.map(x=>'<label><input type="checkbox" name="ingredient" value="'+esc(x.id)+'" checked> '+esc(x.name)+' · '+fmt(x.nutrients.kcal)+' kcal</label>').join('')+'</div>');
 const d=dialog(existing?'Edit saved meal':'Build saved meal',body,(v)=>{const items=existing?existing.items:foods.filter(x=>v.getAll('ingredient').includes(x.id));if(!items.length)throw Error('Select at least one ingredient.');const card={id:existing?.id||uid(),name:String(v.get('name')).trim(),category:v.get('category'),items:clone(items)};if(!card.name)throw Error('Enter a name.');state().meals=state().meals.filter(x=>x.id!==card.id);state().meals.push(card);active.meal=card.category;commit('Meal saved')});if(existing)addDelete(d,k,existing.id);return}
 const row=(a={})=>'<div class="planner-exercise-row"><label>Exercise<input name="exercise" required maxlength="80" value="'+esc(a.name||'')+'"></label><div class="fields"><label>Minutes<input type="number" name="minutes" min=".1" max="1440" step="any" required value="'+esc(a.minutes??10)+'"></label><label>Effort<select name="intensity">'+selectOptions(['light','moderate','vigorous'],a.intensity||'moderate')+'</select></label><label>Sets<input name="sets" type="number" min="0" step="1" value="'+esc(a.sets||0)+'"></label><label>Reps<input name="reps" type="number" min="0" step="1" value="'+esc(a.reps||0)+'"></label></div><button type="button" data-remove-exercise>Remove exercise</button></div>';
 const d=dialog(existing?'Edit workout':'Build workout',basic+'<div class="planner-exercises">'+(existing?existing.activities:[{}]).map(row).join('')+'</div><button type="button" data-add-exercise>+ Exercise</button><button type="button" data-use-logged>Use today’s logged activities</button>',v=>{const names=v.getAll('exercise'),activities=names.map((n,i)=>({name:n.trim(),minutes:Number(v.getAll('minutes')[i]),intensity:v.getAll('intensity')[i],sets:Number(v.getAll('sets')[i]),reps:Number(v.getAll('reps')[i])}));if(!activities.length||activities.some(x=>!activityOK(x)||!x.name))throw Error('Enter at least one valid exercise.');const card={id:existing?.id||uid(),name:String(v.get('name')).trim(),category:v.get('category'),activities};if(!card.name)throw Error('Enter a name.');state().workoutCards=state().workoutCards.filter(x=>x.id!==card.id);state().workoutCards.push(card);active.workout=card.category;commit('Workout saved')});
 d.querySelector('[data-add-exercise]').onclick=()=>d.querySelector('.planner-exercises').insertAdjacentHTML('beforeend',row());d.querySelector('[data-use-logged]').onclick=()=>{const items=state().moves.filter(x=>x.date===date());if(!items.length){toast('No activities logged on this date.');return}d.querySelector('.planner-exercises').innerHTML=items.map(x=>row({...x,intensity:x.intensity||'moderate'})).join('')};d.addEventListener('click',e=>{if(e.target.closest('[data-remove-exercise]'))e.target.closest('.planner-exercise-row').remove()});if(existing)addDelete(d,k,existing.id)
 }
 function addDelete(d,k,id){const b=document.createElement('button');b.type='button';b.textContent='Delete saved card';b.onclick=()=>{if(!confirm('Delete this saved shortcut? Existing journal entries are retained.'))return;const key=k==='meal'?'meals':'workoutCards';state()[key]=state()[key].filter(x=>x.id!==id);d.close();commit('Shortcut deleted')};d.querySelector('form').append(b)}
 function workoutDestination(id){
  let slot=slots('workout').find(x=>x.id===id);if(!slot){
   if(id==='new'&&!slots('workout').length)state().boardSlots.push({id:uid(),kind:'workout',date:date(),label:numLabel('workout',1)});
   slot={id:uid(),kind:'workout',date:date(),label:numLabel('workout',Math.max(0,...slots('workout').map(x=>Number(x.label.match(/^Workout (\d+)$/)?.[1])||0),slots('workout').length)+1)};
   state().boardSlots.push(slot);
  }
  return slot;
 }
 function autoPicker(id){
  if(document.querySelector('dialog.auto-workout-picker[open]'))return;
  const slot=slots('workout').find(x=>x.id===id);
  // A visually empty deck may retain historical journal entries. Do not
  // block a new draft or replace those entries just because they exist.
  if(slot&&(arr(slot.plannedExercises).length||!Array.isArray(slot.plannedExercises)&&logs('workout',id).length)){toast('This workout is no longer empty.');return}
  const hasFavorites=exercisePool().length>0;
  const options=AUTO_WORKOUT_TYPES.map((type,i)=>({type,label:WORKOUT_PICKER_LABELS[i],...autoWorkout(exercisePool(),type,projectedSelections(state().fitnessSelections))}));
  const d=document.createElement('dialog');d.className='planner-dialog auto-workout-picker';
  d.innerHTML='<div class="planner-dialog-head"><h2>Auto-Build Workout</h2><button type="button" data-dismiss aria-label="Cancel auto-build">×</button></div><p class="muted">'+(hasFavorites?'Choose a type. Only your starred exercises are used.':'Star exercises in the Workout Pool to enable automatic workouts.')+'</p><div class="auto-workout-types"><img class="auto-workout-approved-art" src="media/workout-picker-approved-18101459.png" width="1353" height="1162" alt="" aria-hidden="true" draggable="false" decoding="sync" fetchpriority="high"><div class="auto-workout-hit-grid">'+options.map(o=>{const hint=o.label+' · '+o.exercises.length+' '+(o.exercises.length===1?'exercise':'exercises')+(o.type==='Full Body'&&!o.complete&&o.exercises.length?' · partial':'');return '<button type="button" data-auto-type="'+esc(o.type)+'" aria-label="'+esc(hint)+'" title="'+esc(hint)+'" '+(!o.exercises.length?'disabled':'')+'><span class="sr-only">'+esc(o.label)+'</span></button>'}).join('')+'</div></div><p class="muted">'+(hasFavorites?'Draft only. You can rearrange or edit it before logging.':'No exercises have been favorited yet.')+'</p>';
  document.body.append(d);d.onclose=()=>d.remove();d.querySelector('[data-dismiss]').onclick=()=>d.close();
  d.querySelectorAll('[data-auto-type]').forEach(b=>b.onclick=()=>{
   const result=autoWorkout(exercisePool(),b.dataset.autoType,projectedSelections(state().fitnessSelections)),existing=slots('workout').find(x=>x.id===id);
   if(!result.exercises.length||existing&&(arr(existing.plannedExercises).length||!Array.isArray(existing.plannedExercises)&&logs('workout',id).length)){d.close();return}
   const target=workoutDestination(id);target.workoutType=b.dataset.autoType;for(const x of result.exercises)appendPlannedExercise(state(),target,x);if(!deckMatches(target,deckTab))deckTab='All';
   deckFocus.set(target.id,0);deckFaces.add(target.id);chosen=null;d.close();save();refreshWorkoutBoard();toast(b.dataset.autoType+' draft added to '+target.label);
  });d.showModal();
 }
 function planDrop(id,payload){
  const exercise=exercisePool().find(x=>x.id===payload.id)||exerciseSnapshot(payload.exercise);if(!exercise)return;if(excluded(exercise,projectedSelections(state().fitnessSelections))){toast('Exercise conflicts with an excluded muscle.');return}
  const slot=workoutDestination(id);appendPlannedExercise(state(),slot,exercise);if(!deckMatches(slot,deckTab))deckTab='All';deckFocus.set(slot.id,slot.plannedExercises.length-1);if(!deckSeen.has(slot.id)){deckFaces.add(slot.id);deckSeen.add(slot.id)}chosen=null;save();refreshWorkoutBoard();toast('Exercise added to '+slot.label);
 }
 // Keep the first workout as the permanent empty drop target. Extra
 // workouts disappear when their last planned card is removed; historical
 // activity records remain intact, even when their planner slot disappears.
 function collapseEmptiedWorkout(slot){
  if(!slot||!Array.isArray(slot.plannedExercises)||slot.plannedExercises.length)return;
  if(slots('workout')[0]?.id===slot.id)return;
  state().boardSlots=state().boardSlots.filter(x=>x.id!==slot.id);deckFocus.delete(slot.id);deckFaces.delete(slot.id);deckSeen.delete(slot.id);
 }
 function deckDrop(payload,destinationId){
  const source=slots('workout').find(x=>x.id===payload.slot),index=Number(payload.index),entry=source?.plannedExercises?.[index];
  if(!entry||String(entry.exerciseId||entry.name)!==String(payload.id))return;
  if(destinationId===source.id)return;
  if(destinationId!==null&&excluded(deckExercise(entry),projectedSelections(state().fitnessSelections))){toast('Exercise conflicts with an excluded muscle.');return}
  const dest=destinationId===null?null:workoutDestination(destinationId);
  if(dest&&!Array.isArray(dest.plannedExercises))dest.plannedExercises=logs('workout',dest.id).map(a=>({name:a.name,minutes:a.minutes,intensity:a.intensity,sets:a.sets||0,reps:a.reps||0,exerciseId:a.exerciseId||''}));
  const removed=movePlannedExercise(source,index,dest);if(!removed)return;
  deckFocus.set(source.id,Math.max(0,index-1));if(dest)deckFocus.set(dest.id,dest.plannedExercises.length-1);collapseEmptiedWorkout(source);
  if(!dest&&removed.exerciseId&&!exerciseIds().includes(removed.exerciseId)){const snapshot=deckExercise(removed);if(snapshot)state().exercisePool=[...exercisePool(),snapshot]}
  if(!dest)active.workout='All';chosen=null;save();refreshWorkoutBoard();document.dispatchEvent(new Event('metabolic:exercise-pool-changed'));toast(dest?'Exercise moved to '+dest.label:'Exercise returned to Workout Pool');
 }
 function openDeckViewer(id,initial=-1){
  const slot=slots('workout').find(x=>x.id===id);if(!slot||!arr(slot.plannedExercises).length)return;
  if(document.querySelector('dialog.workout-deck-viewer[open]'))return;
  const d=document.createElement('dialog');d.className='workout-deck-viewer workout-board';d.setAttribute('aria-label',slot.label+' exercise deck');
  d.innerHTML='<div class="deck-viewer-header"><div><h2>'+esc(slot.label)+'</h2><small class="deck-viewer-count"></small></div><output class="deck-viewer-progress" aria-live="polite"></output><button type="button" data-viewer-actions>Workout Actions</button><button type="button" data-viewer-close aria-label="Close deck viewer">'+icon('close')+'<span aria-hidden="true">×</span></button></div><details class="deck-dose-details"></details><div class="deck-viewer-content"><div class="deck-viewer-grid" role="region" aria-label="All exercises in this workout" tabindex="0"></div><section class="deck-viewer-editor" aria-label="Exercise prescription" hidden></section></div>';
  document.body.append(d);const grid=d.querySelector('.deck-viewer-grid'),editor=d.querySelector('.deck-viewer-editor');let activeIndex=-1;
  function updateProgress(draft=null){const entries=slot.plannedExercises.map((e,i)=>({...e,...(draft&&i===activeIndex?draft:{}),exercise:deckExercise(e)})),r=workoutScore(entries,slot.workoutType,projectedSelections(state().fitnessSelections));d.querySelector('.deck-viewer-count').textContent=r.type+' · '+entries.length+' exercises';const out=d.querySelector('.deck-viewer-progress');out.dataset.score=String(r.score??'');out.dataset.coverage=String(r.coverage);out.innerHTML='<small>'+(draft?'Preview · Workout Progress':'Workout Progress')+'</small><b>'+workoutScoreLabel(r.score)+'/7</b><small>'+Math.floor(r.coverage*100+1e-9)+'% of target</small>';out.title='Minimum effective planning credit: '+r.earned.toFixed(2)+' / '+r.required.toFixed(2)+' '+r.unit+'. Not measured training effectiveness.';const details=d.querySelector('.deck-dose-details');details.innerHTML='<summary>Muscle targets · '+r.remaining.toFixed(2)+' '+r.unit+' remaining</summary>'+(r.blocked?'<p class="muted">Review excluded muscles.</p>':'')+(Object.entries(r.muscleDose).map(([m,v])=>'<div class="deck-dose-row"><span>'+esc(m)+'</span><progress max="'+v.target+'" value="'+v.earned+'"></progress><small>'+v.earned.toFixed(2)+' / '+v.target+'</small></div>').join('')||'<p>'+r.earned.toFixed(2)+' / '+r.required.toFixed(2)+' '+r.unit+'</p>')+(r.excess>0?'<p class="muted">'+r.excess.toFixed(2)+' '+r.unit+' above planning target; no additional score credit.</p>':'')}
  function cards(){const prior=grid.scrollTop;grid.replaceChildren();slot.plannedExercises.forEach((entry,i)=>{const exercise=deckExercise(entry),dose=workoutPrescription(entry,exercise),wrap=document.createElement('div');wrap.className='deck-viewer-card';wrap.dataset.viewerIndex=i;wrap.innerHTML=exerciseCard(exercise,i,{slot:id,index:i});const card=wrap.firstElementChild;for(const attr of [...card.attributes])if(attr.name.startsWith('data-drag-')||attr.name==='data-deck-card'||attr.name==='data-deck-index')card.removeAttribute(attr.name);card.querySelectorAll('button').forEach(b=>{for(const attr of [...b.attributes])if(attr.name.startsWith('data-board')||['data-kind','data-id','data-value'].includes(attr.name))b.removeAttribute(attr.name);b.type='button';b.dataset.viewerEdit=i;b.setAttribute('aria-label','Edit '+exercise.name+' prescription')});card.querySelector('.tcg-return')?.remove();const caption=document.createElement('button');caption.type='button';caption.className='deck-viewer-dose';caption.dataset.viewerEdit=i;caption.textContent=dose.timeBased?dose.minutes+' min':dose.sets+' × '+dose.reps;wrap.append(caption);wrap.classList.toggle('is-selected',i===activeIndex);grid.append(wrap)});grid.scrollTop=prior;updateProgress()}
  function select(i){const entry=slot.plannedExercises[i];if(!entry)return;activeIndex=i;const exercise=deckExercise(entry),dose=workoutPrescription(entry,exercise);editor.hidden=false;editor.innerHTML='<div class="deck-viewer-editor-title"><h3>'+esc(exercise.name)+'</h3><button type="button" data-viewer-collapse aria-label="Close exercise editor">×</button></div><form><div class="fields">'+(dose.timeBased?'':'<label>Sets<input name="sets" type="number" min="1" max="100" step="1" inputmode="numeric" required value="'+dose.sets+'"></label><label>Reps<input name="reps" type="number" min="1" max="200" step="1" inputmode="numeric" required value="'+dose.reps+'"></label>')+'<label>Minutes<input name="minutes" type="number" min=".1" max="1440" step="any" required value="'+dose.minutes+'"></label><label>Effort<select name="intensity">'+selectOptions(['light','moderate','vigorous'],dose.intensity)+'</select></label>'+(dose.timeBased?'':'<label>Reps in reserve (optional)<select name="rir"><option value="">Estimate from effort</option>'+Array.from({length:11},(_,n)=>'<option value="'+n+'" '+(entry.rir===n?'selected':'')+'>'+n+' RIR</option>').join('')+'</select></label>')+'</div><p class="muted">Planned training only. Choose a manageable resistance and effort; the score estimates minimum training credit, not actual fatigue or safety.</p><div class="deck-viewer-editor-actions"><button type="button" data-viewer-detail>Exercise Details</button><button class="primary" type="submit">Save</button></div></form>';const form=editor.querySelector('form');const read=()=>{const v=new FormData(form),next={...entry,sets:dose.timeBased?0:Number(v.get('sets')),reps:dose.timeBased?0:Number(v.get('reps')),minutes:Number(v.get('minutes')),intensity:v.get('intensity')};if(!dose.timeBased&&v.get('rir')!=='')next.rir=Number(v.get('rir'));else delete next.rir;return next};const preview=()=>{if(form.checkValidity())updateProgress(read())};form.addEventListener('input',preview);form.addEventListener('change',preview);form.onsubmit=e=>{e.preventDefault();e.stopPropagation();if(!form.reportValidity())return;const next=read();if(!activityOK(next))return toast('Enter valid exercise settings.');slot.plannedExercises[i]=next;save();refreshWorkoutBoard();activeIndex=-1;editor.hidden=true;cards();toast('Exercise updated')};updateProgress();grid.querySelectorAll('.deck-viewer-card').forEach((x,j)=>x.classList.toggle('is-selected',j===i));}
  d.addEventListener('click',e=>{e.stopPropagation();if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();return}const b=e.target.closest('button');if(b?.hasAttribute('data-viewer-close')){d.close();return}if(b?.hasAttribute('data-viewer-actions')){d.close();plannedWorkout(id);return}if(b?.hasAttribute('data-viewer-collapse')){editor.hidden=true;activeIndex=-1;cards();return}if(b?.hasAttribute('data-viewer-detail')){const entry=slot.plannedExercises[activeIndex];if(entry)openExercise(deckExercise(entry));return}const card=e.target.closest('[data-viewer-index]');if(card){const i=Number(card.dataset.viewerIndex);if(b?.classList.contains('deck-viewer-dose'))select(i);else{const entry=slot.plannedExercises[i];if(entry)openExercise(deckExercise(entry))}}});
  d.onclose=()=>{d.remove();document.querySelector('.workout-face-open[data-id="'+CSS.escape(id)+'"]')?.focus({preventScroll:true})};
  cards();d.showModal();if(initial>=0)select(initial);
 }
 function plannedWorkout(id){
  const slot=slots('workout').find(x=>x.id===id);if(!slot||!arr(slot.plannedExercises).length)return;
  const rows=slot.plannedExercises.map((raw,i)=>{const a={...raw,...workoutPrescription(raw,deckExercise(raw))};return '<div class="planner-exercise-row" data-plan-index="'+i+'"><strong title="'+esc(a.name)+'">'+esc(a.name)+'</strong><div class="fields"><label>Minutes<input name="minutes" type="number" min=".1" max="1440" step="any" required value="'+a.minutes+'"></label><label>Effort<select name="intensity">'+selectOptions(['light','moderate','vigorous'],a.intensity)+'</select></label><label>Sets<input name="sets" type="number" min="0" step="1" value="'+(a.sets||0)+'"></label><label>Reps<input name="reps" type="number" min="0" step="1" value="'+(a.reps||0)+'"></label></div><button type="button" data-remove-planned>Remove</button></div>'}).join('');
  const read=(v,d)=>[...d.querySelectorAll('[data-plan-index]')].map((el,i)=>({...slot.plannedExercises[Number(el.dataset.planIndex)],minutes:Number(v.getAll('minutes')[i]),intensity:v.getAll('intensity')[i],sets:Number(v.getAll('sets')[i]),reps:Number(v.getAll('reps')[i])}));
  const d=dialog(slot.label,'<p class="muted">Planned exercises · nothing is logged until you mark the workout performed. Adjust the suggested durations and effort.</p>'+rows+'<div class="actions"><button type="button" data-save-planned>Save As Workout</button><button type="button" data-log-planned>Log As Performed</button></div>',(v,d)=>{const entries=read(v,d);if(entries.some(x=>!activityOK(x)))throw Error('Enter valid durations.');slot.plannedExercises=entries;collapseEmptiedWorkout(slot);save();refreshWorkoutBoard();toast('Workout updated')});
  d.querySelectorAll('[data-remove-planned]').forEach(b=>b.onclick=()=>b.closest('[data-plan-index]').remove());
  d.querySelector('[data-save-planned]').onclick=()=>{const f=d.querySelector('form');if(!f.reportValidity())return;const entries=read(new FormData(f),d);if(!entries.length)return toast('Add an exercise first.');slot.plannedExercises=entries;const card={id:uid(),name:slot.label,category:slot.workoutType?.replace(/ Body$/,'')||inferWorkoutType(entries.map(deckExercise)),activities:clone(entries)};state().workoutCards.push(card);d.close();commit('Workout saved')};
  d.querySelector('[data-log-planned]').onclick=()=>{const f=d.querySelector('form');if(!f.reportValidity())return;const entries=read(new FormData(f),d);if(!entries.length)return toast('Add an exercise first.');if(entries.some(a=>excluded(deckExercise(a),projectedSelections(state().fitnessSelections))))return toast('Review excluded muscles before logging this workout.');if(logs('workout',slot.id).length&&!confirm('Replace the logged activities for this workout?'))return;slot.plannedExercises=entries;logShortcut(state(),'workout',{id:slot.id,name:slot.label,activities:entries},slot,date(),uid);d.close();commit('Workout logged as performed')};
 }
 function drop(kind,id,payload=chosen){if(kind==='workout'&&!payload&&id==='new'){deckTab='All';if(!slots('workout').length)state().boardSlots.push({id:uid(),kind:'workout',date:date(),label:numLabel('workout',1)});state().boardSlots.push({id:uid(),kind:'workout',date:date(),label:numLabel('workout',Math.max(0,...slots('workout').map(x=>Number(x.label.match(/^Workout (\d+)$/)?.[1])||0),slots('workout').length)+1)});save();refreshWorkoutBoard();return}if(kind==='workout'&&payload?.kind==='exercise'){planDrop(id,payload);return}if(kind==='workout'&&!payload&&slots(kind).find(x=>x.id===id)?.plannedExercises?.length){plannedWorkout(id);return}if(kind==='schedule-pool'&&payload?.kind==='schedule-day'){if(moveSchedule(state(),payload.id,null)){chosen=null;commit('Card returned to pool')}return}if(kind==='schedule'&&payload?.kind==='schedule-day'){if(moveSchedule(state(),payload.id,id)){chosen=null;commit('Schedule updated')}else{chosen=null;render()}return}if(!payload||payload.kind!==kind){toast('Select a '+(kind==='schedule'?'schedule card':kind+' card')+' first.');return}
 if(kind==='schedule'){if(setSchedule(state(),id,payload.id)){chosen=null;commit('Schedule updated')}else{chosen=null;render()}return}
 const item=list(kind).find(x=>x.id===payload.id);if(!item)return;if(kind==='workout'&&arr(item.activities).some(a=>excluded(a.exercise||exercisePool().find(x=>x.id===a.exerciseId)||a,projectedSelections(state().fitnessSelections)))){toast('This saved workout has excluded or undocumented muscle involvement.');return}
 let slot=slots(kind).find(x=>x.id===id);if(slot&&logs(kind,id).length&&!confirm('Replace this slot and its linked journal entries?'))return;
 const first=id==='first',isNew=!slot;
 if(!slot){if(id==='new'&&!slots(kind).length)state().boardSlots.push({id:uid(),kind,date:date(),label:numLabel(kind,1)});slot={id:uid(),kind,date:date(),label:numLabel(kind,Math.max(0,...slots(kind).map(x=>Number(x.label.match(/^(?:Meal|Workout) (\d+)$/)?.[1])||0),slots(kind).length)+1)}}
 if(kind==='workout')delete slot.plannedExercises;const result=logShortcut(state(),kind,item,slot,date(),uid);chosen=null;justCreated=isNew?result.id:null;commit(kind==='meal'?'Meal logged':'Workout logged as performed');setTimeout(()=>{justCreated=null},500)
 }
 function settings(k){dialog((k==='meal'?'Meal':'Workout')+' preferences','<label>Saved card view<select name="view">'+selectOptions(views,prefs()[k+'View']||'scroller')+'</select></label><label>Drop shape<select name="shape">'+selectOptions(shapes[k],prefs()[k+'Shape']||shapes[k][0])+'</select></label><p class="muted">'+(k==='meal'?'Circle or faceted rupee diamond.':'Rounded square or 12-sided weight.')+'</p>'+(k==='meal'?'<label>Barcode action hold (seconds)<input type="number" name="barcodeHoldSeconds" min="0.1" max="2" step="0.05" required value="'+((prefs().barcodeHoldMs??250)/1000)+'"></label><small class="muted">Tap to switch camera / photo upload. Hold to activate.</small>':''),v=>{const hold=k==='meal'?Math.round(Number(v.get('barcodeHoldSeconds'))*1000):null;if(k==='meal'&&(!Number.isInteger(hold)||hold<100||hold>2000))throw Error('Hold duration must be 0.10–2.00 seconds');state().boardPrefs={...prefs(),[k+'View']:v.get('view'),[k+'Shape']:v.get('shape'),...(k==='meal'?{barcodeHoldMs:hold}:{})};commit('Preferences saved')})}
 function repeatSettings(){
 const w=weekState(state(),date()),r=w.repeat,interval=r?.interval||0;
 const options=[[0,'Does Not Repeat'],[1,'Every Week'],[2,'Every 2 Weeks'],[3,'Every 3 Weeks'],[4,'Every 4 Weeks'],[-1,'Custom Interval']];
 const d=dialog('Repeat Schedule','<label>Repeat<select name="frequency">'+options.map(([n,label])=>'<option value="'+n+'" '+((interval>4?-1:interval)===n?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label data-repeat-custom>Every <input name="interval" type="number" min="1" max="52" step="1" value="'+(interval||1)+'"> Weeks</label><label data-repeat-end>Ends<select name="ending"><option value="never">Never</option><option value="after">After A Number Of Occurrences</option><option value="date" '+(r?.until?'selected':'')+'>On A Date</option></select></label><label data-repeat-count>Occurrences (Including This Week)<input name="occurrences" type="number" min="1" max="520" step="1" value="4"></label><label data-repeat-date>End Date<input type="date" name="until" min="'+w.start+'" value="'+(r?.until||shift(w.start,27))+'"></label><p class="muted">Repeats this week’s assigned days. Changes to individual dates apply only to those dates. Saving a new repeat replaces the pattern from this week onward. Turning repeat off keeps this week and earlier assignments.</p>',v=>{const n=Number(v.get('frequency'));setScheduleRepeat(state(),w.start,{interval:n===-1?Number(v.get('interval')):n,ending:v.get('ending'),occurrences:v.get('occurrences'),until:v.get('until')});chosen=null;commit(n?'Repeat schedule saved':'Schedule repeat turned off')});
 d.classList.add('schedule-repeat-dialog');const form=d.querySelector('form'),frequency=form.elements.frequency,ending=form.elements.ending;
 const update=()=>{const on=frequency.value!=='0';d.querySelector('[data-repeat-custom]').hidden=frequency.value!=='-1';d.querySelector('[data-repeat-end]').hidden=!on;d.querySelector('[data-repeat-count]').hidden=!on||ending.value!=='after';d.querySelector('[data-repeat-date]').hidden=!on||ending.value!=='date';for(const key of ['interval','occurrences','until'])form.elements[key].disabled=form.elements[key].closest('label').hidden};frequency.onchange=ending.onchange=update;update();
 }
 function scheduleSettings(recommend=false){const w=weekState(state(),date()),counts=recommend?w.suggestion.counts:w.counts;dialog(recommend?'Recommended schedule':'Schedule settings','<p class="muted">'+esc(w.suggestion.reason)+'</p><div class="fields">'+kinds.map(k=>'<label>'+k+'<input type="number" name="'+k+'" min="0" max="7" step="1" required value="'+counts[k]+'"></label>').join('')+'</div><label>Week starts<select name="start">'+Array.from({length:7},(_,i)=>'<option value="'+i+'" '+(i===(prefs().weekStart??1)?'selected':'')+'>'+new Date(2026,0,4+i).toLocaleDateString(undefined,{weekday:'long'})+'</option>').join('')+'</select></label><p class="muted">Seven cards total. Each day uses one available card. Scheduling does not log exercise; log a workout when performed. New weeks receive their own pool; historical assignments stay on their dates.</p>',v=>{const c=Object.fromEntries(kinds.map(k=>[k,Number(v.get(k))])),old=prefs().weekStart;state().boardPrefs={...prefs(),weekStart:Number(v.get('start'))};try{setWeekCounts(state(),date(),c)}catch(e){state().boardPrefs.weekStart=old;throw e}commit('Weekly plan saved')})}

 // A tap selects, a stationary hold opens the app context menu, and a
 // hold followed by horizontal movement reorders only custom sections.
 let sectionGesture=null,sectionMenu=null,sectionSuppress=0;
 function restoreSectionRail(k,left,reveal=null){const rail=document.querySelector('.'+k+'-board .workout-pool-tabs');if(!rail)return;rail.scrollLeft=left;if(reveal){const button=[...rail.querySelectorAll('[data-custom-section]')].find(b=>b.dataset.value===reveal);button?.scrollIntoView({block:'nearest',inline:'nearest'})}}
 function editPoolSection(k,name=null){
  const left=document.querySelector('.'+k+'-board .workout-pool-tabs')?.scrollLeft||0;
  const checks=k==='workout'&&exercisePool().length?'<fieldset class="section-exercise-list"><legend>Include Starred Exercises</legend>'+exercisePool().map(x=>'<label><input type="checkbox" name="sectionExercise" value="'+esc(x.id)+'" '+(name&&arr(x.poolSections).includes(name)?'checked':'')+'> '+esc(x.name)+'</label>').join('')+'</fieldset>':'';
  dialog(name?'Rename Section':'Add Section','<label>Section Name<input name="section" maxlength="40" required value="'+esc(name||'')+'" placeholder="'+(k==='workout'?'e.g. Strength Circuit':'e.g. High Protein')+'"></label>'+checks,v=>{const next=String(v.get('section')).trim().slice(0,40);(k==='workout'?changeWorkoutSection:changeMealSection)(state(),name?'rename':'add',name||next,next);if(k==='workout'&&checks)setWorkoutSectionExercises(state(),next,v.getAll('sectionExercise'));if(active[k]===name||!name)active[k]=next;commit(name?'Section updated':'Section added');restoreSectionRail(k,left,next)});
 }
 function closeSectionMenu(){sectionMenu?.remove();sectionMenu=null}
 function openSectionMenu(button){
  closeSectionMenu();const k=button.dataset.kind,name=button.dataset.value,rect=button.getBoundingClientRect(),menu=document.createElement('div');menu.className='planner-dialog meal-section-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',name+' section options');menu.innerHTML='<button type="button" role="menuitem" data-section-action="rename">Rename</button><button type="button" role="menuitem" data-section-action="delete">Delete</button>';document.body.append(menu);sectionMenu=menu;menu.style.left=Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(rect.bottom+5,innerHeight-menu.offsetHeight-8))+'px';menu.querySelector('button').focus({preventScroll:true});
  menu.addEventListener('click',e=>{const action=e.target.closest('[data-section-action]')?.dataset.sectionAction;if(!action)return;closeSectionMenu();if(action==='rename'){editPoolSection(k,name);return}const left=document.querySelector('.'+k+'-board .workout-pool-tabs')?.scrollLeft||0;dialog('Delete Section','<p>Delete '+esc(name)+'? '+(k==='meal'?'Saved meals will be moved to Routine, not deleted.':'Workouts and starred exercises will remain in the pool.')+'</p>',()=>{(k==='workout'?changeWorkoutSection:changeMealSection)(state(),'delete',name);if(active[k]===name)active[k]=k==='meal'?'Routine':'All';commit('Section deleted');restoreSectionRail(k,left)})})
 }
 function moveSection(g,x){
  const others=[...g.rail.querySelectorAll('[data-custom-section]')].filter(b=>b!==g.el),before=others.find(b=>x<b.getBoundingClientRect().left+b.getBoundingClientRect().width/2)||g.rail.querySelector('.section-customize');
  if(g.el.nextElementSibling===before)return;
  const old=new Map(others.map(b=>[b,b.getBoundingClientRect().left]));g.rail.insertBefore(g.el,before);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const b of others){const dx=old.get(b)-b.getBoundingClientRect().left;if(dx)b.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0)'}],{duration:145,easing:'ease-out'})}
 }
 function sectionAutoScroll(){const g=sectionGesture;if(!g?.moving)return;const r=g.rail.getBoundingClientRect(),delta=g.lastX<r.left+22?-5:g.lastX>r.right-22?5:0;if(delta){g.rail.scrollLeft+=delta;moveSection(g,g.lastX)}g.frame=requestAnimationFrame(sectionAutoScroll)}
 function finishSection(e,cancel=false){const g=sectionGesture;if(!g||e&&e.pointerId!==g.id)return;sectionGesture=null;clearTimeout(g.timer);cancelAnimationFrame(g.frame||0);g.el.classList.remove('section-holding','section-lifted');g.ghost?.remove();try{if(g.rail.hasPointerCapture(g.id))g.rail.releasePointerCapture(g.id)}catch{}
  if(g.moving||g.held){sectionSuppress=Date.now()+600;if(e?.cancelable)e.preventDefault()}
  if(cancel){if(g.moving)render();return}
  if(g.moving){const order=[...g.rail.querySelectorAll('[data-custom-section]')].map(b=>b.dataset.value);(g.el.dataset.kind==='workout'?changeWorkoutSection:changeMealSection)(state(),'reorder','',order);save();return}
  if(g.held&&g.el.isConnected)openSectionMenu(g.el)
 }
 document.addEventListener('pointerdown',e=>{if(sectionMenu&&!sectionMenu.contains(e.target))closeSectionMenu();const el=e.target.closest?.('[data-custom-section]');if(!el||e.button!==0||e.isPrimary===false)return;sectionSuppress=0;const rail=el.closest('.workout-pool-tabs');const g={el,rail,id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,held:false,moving:false};sectionGesture=g;g.timer=setTimeout(()=>{if(sectionGesture!==g||!el.isConnected)return;g.held=true;el.classList.add('section-holding');try{rail.setPointerCapture(g.id)}catch{}},420)});
 document.addEventListener('pointermove',e=>{const g=sectionGesture;if(!g||g.id!==e.pointerId)return;const distance=Math.hypot(e.clientX-g.x,e.clientY-g.y);if(!g.held){if(distance>8)finishSection(e,true);return}if(distance>7&&!g.moving){g.moving=true;g.el.classList.add('section-lifted');g.ghost=g.el.cloneNode(true);g.ghost.removeAttribute('data-custom-meal-section');g.ghost.removeAttribute('data-custom-workout-section');g.ghost.removeAttribute('data-custom-section');g.ghost.removeAttribute('data-board');g.ghost.setAttribute('aria-hidden','true');g.ghost.tabIndex=-1;g.ghost.className='meal-section-drag-ghost';document.body.append(g.ghost);g.frame=requestAnimationFrame(sectionAutoScroll)}if(g.moving){e.preventDefault();g.lastX=e.clientX;g.ghost.style.left=e.clientX+'px';g.ghost.style.top=e.clientY+'px';moveSection(g,e.clientX)}},{passive:false});
 document.addEventListener('pointerup',e=>finishSection(e));document.addEventListener('pointercancel',e=>finishSection(e,true));window.addEventListener('blur',()=>{finishSection(null,true);closeSectionMenu()});
 document.addEventListener('click',e=>{if(Date.now()<sectionSuppress&&e.target.closest?.('.workout-pool-tabs [data-board=tab]')){e.preventDefault();e.stopImmediatePropagation()}},true);
 document.addEventListener('contextmenu',e=>{const b=e.target.closest?.('[data-custom-section]');if(b){e.preventDefault();if(!sectionGesture)openSectionMenu(b)}});
 document.addEventListener('keydown',e=>{const b=e.target.closest?.('[data-custom-section]');if(e.key==='Escape')closeSectionMenu();if(b&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){e.preventDefault();openSectionMenu(b)}});

 function click(b){const {board:a,kind:k,id,value}=b.dataset;const rail=b.closest('.planner-board')?.querySelector('.workout-pool-tabs'),railLeft=rail?.scrollLeft||0;const restoreRail=()=>{if(rail){const next=document.querySelector('.'+k+'-board .workout-pool-tabs');if(next)next.scrollLeft=railLeft}};try{if(Date.now()<suppressClick&&['pick','exercise-pick','drop','planned-workout','deck-main','deck-return','schedule-pick','schedule-drop','schedule-return'].includes(a))return;
 switch(a){
 case 'deck-tab':{const left=b.closest('.workout-deck-filters')?.scrollLeft||0;deckTab=value;chosen=null;refreshWorkoutBoard();const next=document.querySelector('.workout-deck-filters');if(next)next.scrollLeft=left;const grid=document.querySelector('.workout-board .planner-slot-grid');if(grid)grid.scrollLeft=0;break}case 'tab':active[k]=value;chosen=null;render();restoreRail();break;
 case 'view':state().boardPrefs={...prefs(),[k+'View']:value};commit();restoreRail();break;
 case 'scroll':b.closest('.planner-scroller-shell').querySelector('.planner-pool-cards').scrollBy({left:Number(value)*110,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});break;
 case 'settings':settings(k);break;
 case 'tabs-edit':if(k==='meal'||k==='workout')editPoolSection(k);break;
 case 'pool-info':{const d=document.createElement('dialog');d.className='planner-dialog planner-pool-help';d.innerHTML='<div class="planner-dialog-head"><h2>Workout Pool</h2><button type="button" data-dismiss aria-label="Close instructions">×</button></div><p>Drag using ⠿ or drag an exercise card directly into a workout slot. Empty workout squares accept drag-and-drop or a completed hold, not taps. Individual exercise cards build planned workout decks. Browse a deck with its arrows; drag its top card to another workout or back to the pool. Log workouts only when performed. Saved workout shortcuts retain their existing logging behavior.</p><p>Hold an empty workout slot until it fills, then choose a type to auto-build from starred exercises. Use the + bubble beside a workout slot to add another slot.</p><button type="button" class="primary" data-dismiss>Close</button>';document.body.append(d);d.showModal();d.querySelectorAll('[data-dismiss]').forEach(x=>x.onclick=()=>d.close());d.onclose=()=>d.remove();break}
 case 'open-meal-chain':{const item=list('meal').find(x=>x.id===id);if(item)openSavedMealChain(item);break}case 'create-template':createTemplate(k);break;case 'edit-template':createTemplate(k,id);break;
 case 'deck-viewer':openDeckViewer(id);break;case 'deck-face':deckFaces.has(id)?deckFaces.delete(id):deckFaces.add(id);refreshWorkoutBoard();break;case 'deck-main':{const entry=slots('workout').find(x=>x.id===id)?.plannedExercises?.[Number(value)];if(entry)openExercise(deckExercise(entry));break}case 'deck-cycle':{const slot=slots('workout').find(x=>x.id===id),n=arr(slot?.plannedExercises).length;if(n){deckFocus.set(id,((deckFocus.get(id)??n-1)+Number(value)+n)%n);refreshWorkoutBoard()}break}case 'deck-detail':{const entry=slots('workout').find(x=>x.id===id)?.plannedExercises?.[Number(value)];if(entry)openExercise(deckExercise(entry));break}case 'deck-return':{const entry=slots('workout').find(x=>x.id===id)?.plannedExercises?.[Number(value)];if(entry)deckDrop({slot:id,index:Number(value),id:entry.exerciseId||entry.name},null);break}case 'exercise-pick':{const x=exercisePool().find(x=>x.id===id);if(x){chosen={kind:'exercise',id};refreshWorkoutBoard();openExercise(x)}break}case 'exercise-detail':{const x=exercisePool().find(x=>x.id===id);if(x)openExercise(x);break}case 'exercise-unstar':{const x=exercisePool().find(x=>x.id===id);if(x){toggleExercise(x);document.dispatchEvent(new Event('metabolic:exercise-pool-changed'))}break}case 'planned-workout':plannedWorkout(id);break;case 'pick':{chosen={kind:k,id};render();break}case 'drop':{if(k==='meal'&&!chosen&&(id==='new'||id==='first')){mealFoodSlot(state(),date(),id,uid);commit();break}if(k==='meal'&&!chosen&&id!=='new'){const slot=slots(k).find(x=>x.id===id);if(slot&&logs(k,id).length){openLoggedMealChain(slot,logs(k,id));break}}drop(k,id);break}
 case 'rename-slot':{const x=slots(k).find(s=>s.id===id);const d=dialog('Rename '+(k==='meal'?'meal':'workout'),'<label>Name<input name="label" maxlength="40" required value="'+esc(x?.label||numLabel(k,1))+'"></label>'+(k==='meal'?'<p class="muted">Use any meal name in your language or culture.</p>':'<label>Workout Type<select name="workoutType">'+selectOptions(['Auto',...SCORE_TYPES,'Push','Pull'],x?.workoutType?.replace(/ Body$/,'')||'Auto')+'</select></label>'+(x?'<button type="button" data-remove-workout-slot>Remove Workout Slot</button>':'')),v=>{const label=String(v.get('label')).trim();if(!label)throw Error('Enter a name.');const s=x||{id:uid(),kind:k,date:date()};if(!x)state().boardSlots.push(s);s.label=label;if(k==='workout'){const type=v.get('workoutType');if(type==='Auto')delete s.workoutType;else if([...SCORE_TYPES,'Push','Pull'].includes(type))s.workoutType=type}if(k==='meal')for(const item of logs(k,s.id))item.meal=label;commit('Slot renamed')});const remove=d.querySelector('[data-remove-workout-slot]');if(remove)remove.onclick=()=>{if(!confirm('Remove this slot and its linked journal entries?'))return;state().moves=state().moves.filter(a=>a.slotId!==id);state().boardSlots=state().boardSlots.filter(a=>a.id!==id);d.close();commit('Slot removed')};break}
 case 'remove-slot':if(confirm('Remove this slot and its linked journal entries?')){const key=k==='meal'?'foods':'moves';state()[key]=state()[key].filter(x=>x.slotId!==id);state().boardSlots=state().boardSlots.filter(x=>x.id!==id);commit('Slot removed')}break;
 case 'month':{const d=new Date(date()+'T12:00:00');d.setDate(1);d.setMonth(d.getMonth()+Number(value));setDate(dayKey(d));render();break}
 case 'today':setDate(dayKey());render();break;case 'date':setDate(value);render();break;
 case 'schedule-week':chosen=null;setDate(shift(date(),Number(value)*7));render();break;
 case 'schedule-repeat':repeatSettings();break;
 case 'recommend':scheduleSettings(true);break;case 'schedule-settings':scheduleSettings();break;
 case 'schedule-pick':if(chosen?.kind==='schedule-day'&&b.closest('.planner-dashboard')){drop('schedule-pool',null);break}chosen=chosen?.kind==='schedule'&&chosen.id===id?null:{kind:'schedule',id};render();break;
 case 'schedule-drop':if(['schedule','schedule-day'].includes(chosen?.kind))drop('schedule',id);else{const w=weekState(state(),id),current=w.days.find(x=>x.date===id);if(current){chosen={kind:'schedule-day',id};render()}else dialog('Choose day type','<label>Type<select name="type">'+selectOptions(kinds.filter(t=>w.remaining[t]>0))+'</select></label>',v=>{setSchedule(state(),id,v.get('type'));commit('Schedule updated')})}break;
 case 'schedule-return':if(chosen?.kind==='schedule-day')drop('schedule-pool',null);else toast('Select or drag an assigned day to return it.');break;
 case 'schedule-clear':if(moveSchedule(state(),id,null))commit('Card returned to pool');break;
 }}catch(e){toast(e.message)}}
 function targetAt(x,y){return document.elementFromPoint(x,y)?.closest('[data-drop-kind]')}
 const accepts=(el,payload)=>!!el&&!!payload&&(el.dataset.dropKind===payload.kind||el.dataset.dropKind==='workout'&&['exercise','deck-exercise'].includes(payload.kind)||el.dataset.dropKind==='exercise-pool'&&payload.kind==='deck-exercise'||['schedule','schedule-pool'].includes(el.dataset.dropKind)&&payload.kind==='schedule-day');
 function highlight(el){document.querySelectorAll('.planner-drop-hover').forEach(x=>x.classList.remove('planner-drop-hover'));if(accepts(el,drag))el.classList.add('planner-drop-hover')}
 function destroyDeck(id){const slot=slots('workout').find(x=>x.id===id);if(!slot)return;slot.plannedExercises=[];collapseEmptiedWorkout(slot);deckFocus.delete(id);deckFaces.delete(id);deckSeen.delete(id);chosen=null;save();refreshWorkoutBoard();toast('Workout deck removed')}
 function finish(el,destroy=false){const p=drag;drag=null;ghost?.remove();ghost=null;lifted?.classList.remove('tcg-lifted','schedule-lifted');lifted=null;highlight(null);if(destroy&&p?.kind==='workout-deck'){destroyDeck(p.id);return}if(accepts(el,p)){try{if(p.kind==='deck-exercise')deckDrop(p,el.dataset.dropKind==='exercise-pool'?null:el.dataset.dropId);else drop(el.dataset.dropKind,el.dataset.dropId,p)}catch(e){toast(e.message)}}}
 // Touches on unused space in a vertically scrollable library belong
 // to the page, not the nested list. Entries, controls and horizontal
 // rails retain their own native gestures and drag handlers.
 let blankPan=null;
 const blankTouchArea='.planner-pool,.planner-slot-grid,.fitness-search-window #fitness-discovery:not([data-fitness-expanded]) .fit-core-scroll';
 const interactiveTouch='button,a,input,select,textarea,summary,label,[contenteditable],[role=button],[role=link],[data-drag-kind],[data-food-drag-title],[data-fit],[data-board],.food-search-result,.food-compact-result,.fit-movement-group,.fit-matrix-core,.fit-matrix-leaf,.planner-mini,.meal-food-icon';
 document.addEventListener('touchstart',e=>{
  blankPan=null;if(e.touches.length!==1||e.target.closest?.(interactiveTouch)||!e.target.closest?.(blankTouchArea)||e.target.closest?.('dialog,[data-fitness-expanded]'))return;
  // Allow native page scrolling whenever there is no nested vertical
  // scrollport. Only redirect gestures that would be trapped inside one.
  let scrollable=false;
  for(let n=e.target;n&&n!==document.body;n=n.parentElement){
   if(n.clientHeight&&n.scrollHeight>n.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(n).overflowY)){scrollable=true;break}
  }
  if(!scrollable)return;
  const t=e.touches[0];blankPan={id:t.identifier,x:t.clientX,y:t.clientY,lastY:t.clientY,vertical:false};
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  const g=blankPan;if(!g||e.touches.length!==1||!e.cancelable){blankPan=null;return}
  const t=e.touches[0];if(t.identifier!==g.id){blankPan=null;return}
  if(!g.vertical){
   const dx=Math.abs(t.clientX-g.x),dy=Math.abs(t.clientY-g.y);
   if(dx>dy){blankPan=null;return}
   if(dy===0)return;g.vertical=true;
  }
  e.preventDefault();window.scrollBy(0,g.lastY-t.clientY);g.lastY=t.clientY;
 },{passive:false});
 document.addEventListener('touchend',()=>{blankPan=null},{passive:true});
 document.addEventListener('touchcancel',()=>{blankPan=null},{passive:true});
 document.addEventListener('dragstart',e=>{const el=e.target.closest('[data-drag-kind]');if(!el||el.disabled)return;if(['meal','workout','exercise','deck-exercise','workout-deck','schedule','schedule-day'].includes(el.dataset.dragKind)){e.preventDefault();return}drag={kind:el.dataset.dragKind,id:el.dataset.dragId};e.dataTransfer.setData('text/plain',JSON.stringify(drag));e.dataTransfer.effectAllowed='copy'});
 document.addEventListener('dragover',e=>{const el=e.target.closest('[data-drop-kind]');if(accepts(el,drag)){e.preventDefault();e.dataTransfer.dropEffect='copy';highlight(el)}});
 document.addEventListener('drop',e=>{const el=e.target.closest('[data-drop-kind]');if(drag&&el){e.preventDefault();finish(el)}});
 document.addEventListener('dragend',()=>finish(null));
 // Exercise cards use a single pointer-based drag path for mouse, pen and touch.
 // This avoids the native draggable-button conflict that lost the second drop.
 let pointer=null,autoFrame=0,hold=null,holdFrame=0;
 const holdDuration=1100;
 function cancelHold(){
  if(holdFrame)cancelAnimationFrame(holdFrame);holdFrame=0;
  const current=hold;hold=null;if(!current)return;
  const {el,pointer:id}=current;
  el.classList.remove('auto-holding','auto-filled');el.style.removeProperty('--auto-fill');
  try{if(el.hasPointerCapture(id))el.releasePointerCapture(id)}catch{}
 }
 function holdTick(now){
  if(!hold||!hold.el.isConnected){cancelHold();return}
  const progress=Math.min(1,(now-hold.start)/holdDuration);
  hold.el.style.setProperty('--auto-fill',String(progress));
  drawLiquid(hold.el,progress,(now-hold.start)/1000,hold.still);
  if(progress<1){holdFrame=requestAnimationFrame(holdTick);return}
  holdFrame=0;hold.done=true;hold.el.classList.add('auto-filled');
 }
 function finishHold(){
  if(!hold)return;
  const {done,id,start}=hold,complete=done||performance.now()-start>=holdDuration;
  cancelHold();
  if(complete){chosen=null;suppressClick=Date.now()+500;try{autoPicker(id)}catch(e){toast(e.message)}}
 }
 document.addEventListener('pointerdown',e=>{
  const el=e.target.closest?.('[data-auto-hold]');if(!el||e.button!==0||e.isPrimary===false||drag)return;
  cancelHold();e.preventDefault();
  hold={el,id:el.dataset.id,pointer:e.pointerId,x:e.clientX,y:e.clientY,start:performance.now(),done:false,still:matchMedia('(prefers-reduced-motion: reduce)').matches};
  try{el.setPointerCapture(e.pointerId)}catch{}
  drawLiquid(el,0,0,hold.still);el.classList.add('auto-holding');holdFrame=requestAnimationFrame(holdTick);
 });
 document.addEventListener('pointermove',e=>{
  if(!hold||hold.pointer!==e.pointerId||hold.done)return;
  const r=hold.el.getBoundingClientRect();
  if(e.clientX<r.left-20||e.clientX>r.right+20||e.clientY<r.top-20||e.clientY>r.bottom+20)cancelHold();
 });
 document.addEventListener('pointerup',e=>{if(hold?.pointer===e.pointerId)finishHold()});
 document.addEventListener('pointercancel',e=>{if(hold?.pointer===e.pointerId)cancelHold()});
 document.addEventListener('lostpointercapture',e=>{if(hold?.pointer===e.pointerId&&e.target===hold.el)cancelHold()});
 window.addEventListener('blur',cancelHold);
 document.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-auto-hold]'))e.preventDefault()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')cancelHold();if(e.key==='Enter'&&e.shiftKey&&e.target.closest?.('[data-auto-hold]')){e.preventDefault();chosen=null;autoPicker(e.target.dataset.id)}});
 function stopAuto(){if(autoFrame)cancelAnimationFrame(autoFrame);autoFrame=0}
 function autoScroll(){autoFrame=0;if(!pointer||!drag||!ghost)return;const y=pointer.lastY,edge=72,delta=y<edge?-Math.ceil((edge-y)/4):y>innerHeight-edge?Math.ceil((y-innerHeight+edge)/4):0;if(delta){window.scrollBy(0,delta);highlight(targetAt(pointer.lastX,pointer.lastY))}const strip=document.querySelector('#fitness-workouts .workout-board>.planner-slot-grid');if(strip&&strip.scrollWidth>strip.clientWidth){const r=strip.getBoundingClientRect(),x=pointer.lastX,margin=Math.min(38,r.width/4);if(y>=r.top&&y<=r.bottom&&x>=r.left&&x<=r.right){const dx=x<r.left+margin?-Math.ceil((r.left+margin-x)/5):x>r.right-margin?Math.ceil((x-r.right+margin)/5):0;if(dx){strip.scrollLeft+=dx;highlight(targetAt(x,y))}}}autoFrame=requestAnimationFrame(autoScroll)}
 document.addEventListener('error',e=>{if(e.target.matches?.('.exercise-tcg-art img'))e.target.remove()},true);
 // Suppress only the synthetic click from the completed drag. A new
 // deliberate pointer press (including Edit Workout, arrows or Return)
 // must never be swallowed by the previous drag's 400 ms guard.
 document.addEventListener('click',e=>{if(e.detail&&Date.now()<suppressClick&&e.target.closest('[data-search-exercise]')){e.preventDefault();e.stopImmediatePropagation()}},true);
 document.addEventListener('click',e=>{const card=e.target.closest('.exercise-tcg[data-drag-kind]');if(card&&!e.target.closest('button')&&Date.now()>=suppressClick)card.querySelector('.exercise-tcg-main')?.click()});
 document.addEventListener('pointerdown',e=>{suppressClick=0;const el=e.target.closest('[data-drag-kind]');if(!el||el.disabled||e.button!==0||e.target.closest('[data-board=exercise-detail],[data-board=exercise-unstar],[data-board=deck-detail],[data-board=deck-return]'))return;if(e.isPrimary===false||!['meal','workout','exercise','deck-exercise','workout-deck','schedule','schedule-day'].includes(el.dataset.dragKind))return;const r=el.getBoundingClientRect();pointer={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,kind:el.dataset.dragKind,card:el.dataset.dragId,slot:el.dataset.dragSlot,index:el.dataset.dragIndex,exercise:el.dataset.searchExercise?JSON.parse(el.dataset.searchExercise):null,offsetX:e.clientX-r.left,offsetY:e.clientY-r.top,width:r.width,height:r.height,el};});
 document.addEventListener('pointermove',e=>{if(!pointer||pointer.id!==e.pointerId)return;pointer.lastX=e.clientX;pointer.lastY=e.clientY;if(!drag&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>6){drag={kind:pointer.kind,id:pointer.card,slot:pointer.slot,index:pointer.index,exercise:pointer.exercise};ghost=document.createElement('div');ghost.className='planner-drag-ghost';if(['exercise','deck-exercise','workout-deck'].includes(pointer.kind)){ghost.classList.add('workout-board','tcg-drag-preview');const copy=pointer.exercise?(()=>{const t=document.createElement('template');t.innerHTML=exerciseCard(pointer.exercise,0);return t.content.firstElementChild})():pointer.el.cloneNode(true);copy.removeAttribute('data-exercise-card');copy.removeAttribute('data-deck-card');copy.setAttribute('aria-hidden','true');copy.querySelectorAll('button').forEach(b=>b.tabIndex=-1);if(pointer.kind==='workout-deck'||pointer.kind==='deck-exercise'){for(const node of [ghost,copy]){node.style.setProperty('width',pointer.width+'px','important');node.style.setProperty('height',pointer.height+'px','important');node.style.setProperty('max-width',pointer.width+'px','important');node.style.setProperty('box-sizing','border-box','important')}copy.style.setProperty('min-width','0','important');copy.style.setProperty('min-height','0','important')}ghost.append(copy);lifted=pointer.el;lifted.classList.add('tcg-lifted')}else if(['schedule','schedule-day'].includes(pointer.kind)){ghost.classList.add('schedule-drag-preview',String(pointer.el.dataset.scheduleType||'').toLowerCase());ghost.textContent=pointer.el.dataset.scheduleType||pointer.card;lifted=pointer.el;lifted.classList.add('schedule-lifted')}else ghost.textContent=list(pointer.kind).find(x=>x.id===pointer.card)?.name||'';document.body.append(ghost);ghost.style.pointerEvents='none';if(ghost.classList.contains('schedule-drag-preview')){pointer.ghostHalfWidth=ghost.getBoundingClientRect().width/2;pointer.ghostHalfHeight=ghost.getBoundingClientRect().height/2;}try{pointer.el.setPointerCapture(e.pointerId)}catch{}if(['meal','workout','exercise','deck-exercise','workout-deck','schedule','schedule-day'].includes(pointer.kind))autoFrame=requestAnimationFrame(autoScroll)}if(ghost){e.preventDefault();const isSchedule=ghost.classList.contains('schedule-drag-preview'),isCard=ghost.classList.contains('tcg-drag-preview');const x=isSchedule?pointer.ghostHalfWidth:isCard?pointer.offsetX:-10,y=isSchedule?pointer.ghostHalfHeight:isCard?pointer.offsetY:-10;ghost.style.transform='translate3d('+(e.clientX-x)+'px,'+(e.clientY-y)+'px,0)';highlight(targetAt(e.clientX,e.clientY))}},{passive:false});
 document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')suppressClick=0;if(e.key==='Escape'&&drag&&['meal','schedule','schedule-day'].includes(drag.kind)){pointer=null;stopAuto();finish(null)}},true);
 document.addEventListener('pointerup',e=>{if(pointer?.id!==e.pointerId)return;const el=pointer.el;pointer=null;stopAuto();if(drag){suppressClick=Date.now()+400;const hit=targetAt(e.clientX,e.clientY);try{el.releasePointerCapture(e.pointerId)}catch{}const grid=el.closest('.planner-slot-grid'),bounds=grid?.getBoundingClientRect();const outside=bounds&&(e.clientX<bounds.left-12||e.clientX>bounds.right+12||e.clientY<bounds.top-12||e.clientY>bounds.bottom+12);finish(hit,!!outside&&!hit?.closest('.workout-board'))}});document.addEventListener('pointercancel',()=>{pointer=null;stopAuto();finish(null)});

 return {selectMealSection:section=>{active.meal=section;chosen=null},board,calendar,schedule,click,exerciseIds,toggleExercise,importExercises,refreshWorkoutBoard,settingsHTML:()=>'<div class="planner-settings-buttons"><button data-board="settings" data-kind="meal">Meal card views &amp; shapes</button><button data-board="settings" data-kind="workout">Workout card views &amp; shapes</button><button data-board="schedule-settings">Schedule settings</button></div>'}
}
