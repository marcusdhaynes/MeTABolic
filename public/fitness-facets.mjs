import {coreMovement,CORE_FAMILIES} from './fitness-taxonomy.mjs';
import {equipmentName,equipmentToggleKey} from './fitness-search.mjs';
export {CORE_FAMILIES};
const unknown='Not specified', uniq=a=>[...new Set(a.filter(Boolean))];
const cap=s=>String(s??'').replace(/\b\w/g,c=>c.toUpperCase());
const bodyMap={'chest':'Chest','shoulders':'Shoulders','biceps':'Biceps','triceps':'Triceps','forearms':'Forearms','abdominals':'Abdominals','lats':'Back · Lats','middle back':'Back · Middle','lower back':'Lower Back','traps':'Traps','neck':'Neck','glutes':'Glutes','quadriceps':'Legs · Quadriceps','hamstrings':'Legs · Hamstrings','calves':'Legs · Calves','abductors':'Legs · Abductors','adductors':'Legs · Adductors'};
const test=(n,defs)=>defs.filter(([,p])=>p.test(n)).map(([label])=>label);
const choose=(n,defs)=>test(n,defs)[0]||unknown;
const positions=[['Hanging',/hanging|pull.?ups?|chin.?ups?|\bchins\b|one handed hang|rope climb/],['Kneeling',/kneel|on knees/],['Lying · Side',/side.lying|lying (?:one.arm )?(?:side|lateral)/],['Lying · Face-down',/prone|face down/],['Lying · Face-up',/supine|face up|bench press|floor press|bench dumbbell fly|lying leg raise|decline crunch/],['Seated · Bent-over',/seated bent.over/],['Seated',/seated|chair|recumbent/],['Standing · Bent-over',/bent.over|good morning/],['Inverted',/handstand/],['Ground support',/plank|push.?ups?|all fours|crawl|fallout|rollout/],['Lying',/lying|floor|on.your.back/],['Standing',/standing|squat|deadlift|lunge|step.up|walk|run|jump|snatch|hang clean/]];
const angles=[['Incline',/incline|inclined/],['Decline',/decline|declined/],['Flat',/flat bench|floor press|(?<!incline )(?<!decline )bench press/],['Vertical',/handstand|vertical/]];
const directions=[['Rotational',/rotation|twist|wood chop|windmill|circles|halo/],['Lateral',/lateral|side.to.side|side bend|side (?:leg|neck|stretch)|side split|side lunge/],['Diagonal',/diagonal|cross.body|wood chop/],['Backward',/backward|reverse lunge|rear lunge/],['Forward',/forward|front raise|front lunge/],['Upward',/overhead|upright row|pullover/],['Downward',/pulldown|pushdown|slam/]];
const placements=[['Behind head',/behind (?:the )?(?:head|neck)/],['Behind back',/behind (?:the )?back/],['Overhead',/overhead|above head|military press/],['Front',/\bfront\b/],['At sides',/at sides|to the side|side lateral/],['Across body',/cross.body|across the body/]];
const limbs=[['Alternating',/alternat|see.saw/],['Single arm',/(?:single|one)[ -]arm|one handed/],['Double arm',/(?:double|two)[ -]arm/],['Single leg',/(?:single|one)[ -]leg|pistol/],['Double leg',/(?:double|two)[ -]leg/]];
const grips=[['Neutral',/neutral grip|palms.in|palms facing in|hammer grip|hammer curl/],['Overhand',/overhand|pronated|palms.down/],['Underhand',/underhand|supinated|palms.up/],['Mixed',/mixed grip/]];
const gripWidths=[['Close',/close.grip|narrow.grip/],['Medium',/medium.grip/],['Wide',/wide.grip/]];
const stances=[['Sumo',/\bsumo\b/],['Split',/\bsplit\b|bulgarian/],['Wide',/wide stance|plie/],['Narrow',/narrow stance/],['Staggered',/staggered/]];
const techniques=[['Romanian',/romanian|\brdl\b/],['Stiff-legged',/stiff.leg|straight.leg/],['Sumo',/\bsumo\b/],['Rack pull',/rack pull/],['Good morning',/good morning/],['Goblet',/goblet/],['Bulgarian',/bulgarian/],['Pistol',/pistol/],['Zercher',/zercher/],['Hack',/hack squat/],['Box',/box squat|box jump/],['Front squat',/front.*squat/],['Hammer',/hammer/],['Preacher',/preacher/],['Concentration',/concentration/],['Spider',/spider curl/],['Drag curl',/drag curl/],['Zottman',/zottman/],['Arnold',/arnold/],['Pendlay',/pendlay/],['Renegade',/renegade/],['T-bar',/t.bar/],['Push-up',/push.?up/],['Dip',/\bdips?\b/],['Leg press',/leg press/],['Push press',/push press/],['Jerk',/\bjerk\b/],['Pull-up',/pull.?ups?/],['Chin-up',/chin.?ups?|\bchins\b/],['Pulldown',/pull.?down/],['Pullover',/pullover/],['Reverse fly',/reverse fly|rear delt fly/],['Kickback',/kickback/],['Skullcrusher',/skull.?crusher/],['Pushdown',/pushdown/],['Hip thrust',/hip thrust/],['Bridge',/bridge/],['Plank',/plank/],['Sit-up',/sit.?up/],['Power',/\bpower\b/],['Hang',/\bhang\b/],['From blocks',/from blocks/],['Rope attachment',/rope attachment|with rope|rope overhead/],['V-bar attachment',/v.bar/],['Chains',/chains/],['Bands',/with bands|reverse band/],['Assisted',/assisted/],['Weighted',/weighted/],['Isometric',/isometric/],['Explosive',/explosive|plyo|speed/],['Partial',/partial/],['Deficit',/deficit/],['Elevated',/elevated/]];
const cache=new WeakMap();
export function movementAttributes(e){
 if(cache.has(e))return cache.get(e);
 const n=String(e.name||'').toLowerCase(),base=coreMovement(e);
 let position=choose(n,positions);
 if(position===unknown&&['Squat','Deadlift / Hinge','Lunge','Step-Up','Carry','Walk / Run','Clean','Snatch'].includes(base))position='Standing';
 // Explicitly named bench positions take precedence over generic standing inference.
 if(/bench press|floor press|incline dumbbell press|decline dumbbell press/.test(n)&&!/seated|standing/.test(n))position='Lying · Face-up';
 const equipment=/smith(?: machine)?/.test(n)?'Smith Machine':equipmentName(e);
 const body=uniq((e.primaryMuscles||[]).map(m=>bodyMap[m]||cap(m)));
 const bodyGroups=uniq(body.map(x=>x.startsWith('Legs ·')?'Legs':x.startsWith('Back ·')?'Back':x));
 const a={base,body:body.length?body:[unknown],bodyGroup:bodyGroups.length?bodyGroups:[unknown],equipment:[equipment],equipmentKey:[equipmentToggleKey(e)],position:[position],angle:[choose(n,angles)],direction:test(n,directions),placement:test(n,placements),limbs:[choose(n,limbs)],grip:[choose(n,grips)],gripWidth:[choose(n,gripWidths)],stance:[choose(n,stances)],variation:test(n,techniques),category:[cap(e.category||unknown)],specific:[String(e.id)]};
 for(const key of ['direction','placement','variation'])if(!a[key].length)a[key]=[unknown];
 cache.set(e,a);return a;
}
export const FACET_GROUPS=[
 ['Body part',[['bodyGroup','Region'],['body','Muscle']]],
 ['Equipment',[['equipment','Equipment']]],
 ['Position',[['position','Body position'],['angle','Surface angle']]],
 ['Direction & execution',[['direction','Direction'],['placement','Placement'],['limbs','Limbs'],['grip','Grip'],['gripWidth','Grip width'],['stance','Stance']]],
 ['Variation',[['variation','Technique'],['category','Training type']]]
];
export function filterMovement(rows,selections={},omit=''){
 return rows.filter(e=>Object.entries(selections).every(([k,v])=>k===omit||!v||movementAttributes(e)[k]?.includes(v)));
}
export function facetOptions(rows,selections,key){
 const counts=new Map();for(const e of filterMovement(rows,selections,key))for(const value of movementAttributes(e)[key]||[])counts.set(value,(counts.get(value)||0)+1);
 return [...counts].map(([value,count])=>({value,count})).sort((a,b)=>a.value===unknown?1:b.value===unknown?-1:a.value.localeCompare(b.value));
}
export function adaptiveFacets(rows,selections={}){
 return FACET_GROUPS.map(([group,fields])=>({group,fields:fields.map(([key,label])=>({key,label,options:facetOptions(rows,selections,key)})).filter(f=>f.options.length>1||selections[f.key])})).filter(g=>g.fields.length);
}
export function selectMovement(rows,selections,key,value){
 const next={...selections};delete next.specific;
 if(value)next[key]=value;else delete next[key];
 // When other global filters change, drop incompatible selections in a separate reconciliation step.
 return filterMovement(rows,next).length?next:selections;
}
export function reconcileMovement(rows,selections={}){
 if(!rows.length)return {};
 const next={};for(const [key,value] of Object.entries(selections))if(value&&filterMovement(rows,{...next,[key]:value}).length)next[key]=value;
 return next;
}
