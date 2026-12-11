import {coreMovement} from './fitness-taxonomy.mjs';
// Local exercise discovery: source classifications, conservative effort filters.
export const MUSCLES=['chest','shoulders','biceps','triceps','forearms','abdominals','lats','middle back','lower back','traps','neck','glutes','quadriceps','hamstrings','calves','abductors','adductors'];
const clean=s=>String(s??'').toLowerCase().trim();
const unique=x=>[...new Set((Array.isArray(x)?x:[]).map(clean).filter(Boolean))];
export function muscleRoles(e){return {primary:unique(e.primaryMuscles),secondary:unique(e.secondaryMuscles),support:Array.isArray(e.supportMuscles)?unique(e.supportMuscles):null}}
export function lowDemand(e){return ['stretching','mobility'].includes(clean(e.category))&&clean(e.level)!=='expert'}
const patterns=[
 ['Rows',/\brow(s|ing)?\b/],['Leg Presses',/\bleg press/],['Presses',/\bpress(es|ing)?\b/],['Deadlifts',/\bdeadlift/],['Squats',/\bsquat/],['Lunges',/\blunge/],['Pull-Ups',/\bpull[- ]?up|\bchin[- ]?up/],['Pulldowns',/\bpull[- ]?down/],['Push-Ups',/\bpush[- ]?up/],['Leg Curls',/\b(leg|hamstring) curl/],['Biceps Curls',/\b(bicep|biceps|hammer|preacher|concentration|reverse|incline|spider|drag|barbell|dumbbell|cable|ez.bar) curl/],['Curls',/\bcurl/],['Triceps Extensions',/\btricep(s)? extension|\bskullcrusher/],['Leg Extensions',/\bleg extension/],['Back Extensions',/\bback extension|\bhyperextension/],['Calf Raises',/\bcalf raise/],['Lateral Raises',/\blateral raise/],['Front Raises',/\bfront raise/],['Leg Raises',/\bleg raise/],['Flyes',/\b(fl(y|ies|yes)|pec deck)\b/],['Crunches',/\bcrunch/],['Planks',/\bplank/],['Dips',/\bdip(s)?\b/],['Step-Ups',/\bstep[- ]?up/],['Hip Thrusts',/\bhip thrust/],['Glute Bridges',/\b(glute|hip) bridge/],['Shrugs',/\bshrug/],['Kettlebell Swings',/\bswing/],['Cleans',/\bclean(s)?\b/],['Snatches',/\bsnatch/],['Jumps',/\bjump/]
];
export function legacyFamilyName(e){
 const n=clean(e.name);
 if(clean(e.category)==='cardio'&&/\brow(ing|er)?\b/.test(n))return 'Rowing Cardio';
 // Stretches are distinct movements, not lifting variants.
 if(!['stretching','mobility','cardio'].includes(clean(e.category)))for(const [name,pattern] of patterns)if(pattern.test(n))return name;
 const base=String(e.name||'Unnamed exercise').replace(/\b(?:barbell|dumbbells?|kettlebells?|cables?|machine|resistance bands?|bands?|e-z curl bar|ez bar|smith machine|medicine ball|exercise ball|bodyweight|body only|foam roll)\b/gi,'').replace(/\s+/g,' ').replace(/^[\s-]+|[\s-]+$/g,'');
 return (base||e.name||'Unnamed exercise').replace(/\b\w/g,c=>c.toUpperCase())
}

export const familyName=coreMovement;
const deviationTerms=[
 ['Romanian',/\bromanian\b|\brdl\b/],['Stiff-Legged',/\bstiff[- ]leg(?:ged)?\b|\bstraight[- ]leg(?:ged)?\b/],['Sumo',/\bsumo\b/],['Deficit',/\bdeficit\b/],['Rack Pull',/\brack pull\b/],['Conventional',/\bconventional\b/],['Upright',/\bupright\b/],['Bent-Over',/\bbent[- ]over\b/],['Pendlay',/\bpendlay\b/],['Renegade',/\brenegade\b/],['T-Bar',/\bt[- ]bar\b/],['Chest-Supported',/\bchest[- ]supported\b|\blying\b/],['Seated',/\bseated\b/],['Standing',/\bstanding\b/],['Incline',/\bincline\b/],['Decline',/\bdecline\b/],['Overhead',/\boverhead\b|\bmilitary\b|\bshoulder press\b/],['Arnold',/\barnold\b/],['Bench',/\bbench press\b/],['Front',/\bfront\b/],['Back',/\bback squat\b/],['Goblet',/\bgoblet\b/],['Bulgarian',/\bbulgarian\b/],['Split',/\bsplit\b/],['Hack',/\bhack\b/],['Box',/\bbox\b/],['Zercher',/\bzercher\b/],['Pistol',/\bpistol\b/],['Hammer',/\bhammer\b/],['Preacher',/\bpreacher\b/],['Concentration',/\bconcentration\b/],['Spider',/\bspider\b/],['Reverse',/\breverse\b/],['Wide Grip',/\bwide[- ]grip\b/],['Close Grip',/\bclose[- ]grip\b|\bnarrow[- ]grip\b/],['Underhand',/\bunderhand\b|\bsupinated\b/],['Overhand',/\boverhand\b|\bpronated\b/],['Single-Leg',/\b(single|one)[- ]leg(?:ged)?\b/],['Single-Arm',/\b(single|one)[- ]arm(?:ed)?\b|\bunilateral\b/],['Alternating',/\balternat(?:e|ing)\b/],['Assisted',/\bassisted\b/],['Weighted',/\bweighted\b/],['Isometric',/\bisometric\b/],['Explosive',/\bexplosive\b|\bplyometric\b/]
];
export function deviationName(e){
 const n=clean(e.name),family=familyName(e),labels=deviationTerms.filter(([,re])=>re.test(n)).map(([label])=>label);
 // Never infer an unrecorded movement variation from equipment alone.
 if(labels.length)return labels.join(' · ');
 return family==='Deadlift / Hinge'?'Conventional / Unspecified':'Standard / Unspecified'
}
export function equipmentName(e){const k=clean(e.equipment),key=equipmentToggleKey(e);if(['plate','ez-bar','trap-bar','landmine','bodyweight'].includes(key))return ({plate:'Weight Plate','ez-bar':'EZ Curl Bar','trap-bar':'Trap / Hex Bar',landmine:'Landmine',bodyweight:'Bodyweight'})[key];return ({dumbbell:'Dumbbells',barbell:'Barbell',kettlebells:'Kettlebells',cable:'Cable',machine:'Machine',bands:'Resistance Bands','body only':'Bodyweight','e-z curl bar':'EZ Curl Bar','exercise ball':'Exercise Ball','medicine ball':'Medicine Ball','foam roll':'Foam Roller'})[k]||String(e.equipment||'Not recorded').replace(/\b\w/g,c=>c.toUpperCase())}
export function hierarchyFor(variants){
 const deviations=new Map();
 for(const e of variants){const name=deviationName(e),equipment=equipmentName(e);if(!deviations.has(name))deviations.set(name,new Map());const d=deviations.get(name);if(!d.has(equipment))d.set(equipment,[]);d.get(equipment).push(e)}
 return [...deviations].map(([name,groups])=>({name,equipment:[...groups].map(([name,variants])=>({name,variants:variants.sort((a,b)=>a.name.localeCompare(b.name))})).sort((a,b)=>a.name.localeCompare(b.name))})).sort((a,b)=>a.name.localeCompare(b.name))
}
export function movementTags(e){
 const r=muscleRoles(e),p=r.primary,category=clean(e.category),tags=[];
 if(clean(e.force)==='push')tags.push('Push');if(clean(e.force)==='pull')tags.push('Pull');
 if(p.some(x=>['quadriceps','hamstrings','glutes','calves','abductors','adductors'].includes(x)))tags.push('Legs');
 if(p.some(x=>['abdominals','lower back'].includes(x)))tags.push('Core');
 if(category==='cardio')tags.push('Cardio');
 if(['stretching','mobility'].includes(category))tags.push('Mobility','Flexibility');
 if(['plyometrics','powerlifting','olympic weightlifting','strongman'].includes(category))tags.push('Power');
 if(/\b(balance|stability|isometric|plank)\b/i.test(e.name))tags.push('Stability');
 if(p.length>=3)tags.push('Full Body');
 return tags
}

export function equipmentNotes(e){
 const map={
 'barbell':['Allows progressive external loading with both hands.','Fixed grip path; setup, technique and suitable load matter.'],
 'dumbbell':['Independent hand paths; adjustable range and unilateral options.','Requires independent control; loading increments and setup vary.'],
 'cable':['Adjustable line of pull and sustained resistance through much of the movement.','Requires a station; resistance direction depends on pulley position.'],
 'machine':['Guided motion may simplify setup and stabilization.','Fixed geometry may not fit every body; transfer to free weights varies.'],
 'kettlebells':['Offset mass offers varied grip and movement options.','Offset loading may require additional control and technique.'],
 'bands':['Portable and variable resistance.','Resistance changes with stretch; secure anchoring is important.'],
 'body only':['No external weights required.','Resistance changes with leverage; progression may need variation.'],
 'exercise ball':['Provides adjustable positioning and balance challenge.','Instability may limit external load and control.'],
 'medicine ball':['Useful for portable resistance and dynamic movements.','Available weights and space may limit progression.'],
 'foam roll':['Portable support for positioning or mobility work.','Not a substitute for prescribed rehabilitation or loaded training.'],
 'e-z curl bar':['Angled grip offers an alternative hand position.','Grip spacing and available loading are constrained.']
 };
 return map[clean(e.equipment)]||null
}

export const EQUIPMENT_TOGGLES=[['bodyweight','Body only'],['barbell','Barbell'],['dumbbell','Dumbbells'],['kettlebell','Kettlebell'],['cable','Cable machine'],['bands','Resistance bands'],['plate','Weight plate'],['medicine-ball','Medicine ball'],['ez-bar','EZ curl bar'],['trap-bar','Trap / hex bar'],['landmine','Landmine'],['others','Others']];
export function equipmentToggleKey(e){
 const raw=clean(e.equipment),name=clean(e.name),both=raw+' '+name;
 // Prefer explicit specialty implements over generic source labels such as barbell or other.
 if(/\b(?:trap|hex)[ -]bar\b/.test(both))return 'trap-bar';
 if(/\blandmine\b|\bt[- ]bar row\b/.test(both)&&!['machine','cable'].includes(raw))return 'landmine';
 if(/\b(?:e[- ]?z(?:[ -]curl)?[ -]bar|ez[ -]bar)\b/.test(both))return 'ez-bar';
 if(!['machine','cable','barbell','dumbbell','kettlebells','kettlebell'].includes(raw)&&/\b(?:weight plates?|plate pinch|plate twist|plate raises?|plate curls?|plate press|plates?)\b/.test(both)&&!/\bplate[- ]loaded\b/.test(both))return 'plate';
 const aliases={'barbell':'barbell','dumbbell':'dumbbell','dumbbells':'dumbbell','kettlebell':'kettlebell','kettlebells':'kettlebell','cable':'cable','cables':'cable','cable machine':'cable','bands':'bands','band':'bands','resistance bands':'bands','resistance band':'bands','medicine ball':'medicine-ball','medicine-ball':'medicine-ball','e-z curl bar':'ez-bar','ez curl bar':'ez-bar','ez bar':'ez-bar','weight plate':'plate','plate':'plate','trap bar':'trap-bar','hex bar':'trap-bar','landmine':'landmine'};
 return ['body only','bodyweight','body weight','no equipment'].includes(raw)?'bodyweight':aliases[raw]||'others'
}

export function filterExercises(items,opts={}){
 const selections=opts.muscles||{},targets=Object.keys(selections).filter(k=>selections[k]==='target'),light=Object.keys(selections).filter(k=>selections[k]==='light'),avoid=Object.keys(selections).filter(k=>selections[k]==='avoid');
 const words=clean(opts.q).split(/\s+/).filter(Boolean);
 const disabled=new Set(opts.disabledEquipment||[]);
 return items.flatMap(e=>{
  if(disabled.has(equipmentToggleKey(e)))return [];
  const r=muscleRoles(e),all=[...r.primary,...r.secondary,...(r.support||[])],family=familyName(e);
  if(avoid.some(x=>all.includes(x)))return [];
  // Unknown primary/secondary coverage cannot be trusted for an active Avoid filter.
  if(avoid.length&&(!r.primary.length||!Array.isArray(e.secondaryMuscles)))return [];
  if(light.some(x=>all.includes(x))&&!lowDemand(e))return [];
  if(!targets.length&&light.length&&!light.some(x=>all.includes(x)))return [];
  if(targets.length&&(opts.match==='all'?!targets.every(x=>r.primary.includes(x)):!targets.some(x=>r.primary.includes(x))))return [];
  for(const key of ['equipment','category','level','force','mechanic'])if(opts[key]&&clean(e[key])!==clean(opts[key]))return [];
  if(opts.demand==='low'&&!lowDemand(e))return [];
  if(opts.tag&&!movementTags(e).includes(opts.tag))return [];
  for(const key of ['primary','secondary','support'])if(opts[key]&&!r[key]?.includes(opts[key]))return [];
  if(opts.saved&&!opts.saved.includes(family))return [];
  if(opts.savedIds&&!opts.savedIds.includes(String(e.id)))return [];
  if(words.length){const hay=clean([e.name,family,deviationName(e),equipmentName(e),e.equipment,e.category,e.level,e.force,e.mechanic,...all].join(' '));if(!words.every(w=>hay.includes(w)))return []}
  return [{...e,family,roles:r,relevance:targets.filter(x=>r.primary.includes(x)).length*10+targets.filter(x=>r.secondary.includes(x)).length+light.filter(x=>all.includes(x)).length}]
 })
}
export function groupExercises(items,opts={}){
 const map=new Map();
 for(const x of filterExercises(items,opts)){
  if(!map.has(x.family))map.set(x.family,{name:x.family,variants:[],primary:new Set(),secondary:new Set(),support:new Set(),supportKnown:true,relevance:0});
  const g=map.get(x.family);g.variants.push(x);x.roles.primary.forEach(m=>g.primary.add(m));x.roles.secondary.forEach(m=>g.secondary.add(m));if(x.roles.support===null)g.supportKnown=false;else x.roles.support.forEach(m=>g.support.add(m));g.relevance=Math.max(g.relevance,x.relevance)
 }
 const rows=[...map.values()].map(g=>({...g,deviations:hierarchyFor(g.variants),primary:[...g.primary],secondary:[...g.secondary],support:g.supportKnown?[...g.support]:null,equipment:[...new Set(g.variants.map(e=>equipmentName(e)))].sort(),level:[...new Set(g.variants.map(e=>e.level||'Not recorded'))].sort(),category:[...new Set(g.variants.map(e=>e.category||'Not recorded'))].sort()}));
 const key=opts.sort||'relevance',dir=opts.dir==='asc'?1:-1;
 const value=g=>key==='variants'?g.variants.length:['primary','secondary','support'].includes(key)?g[key]?.length??null:key==='relevance'?g.relevance:Array.isArray(g[key])?g[key].join(', '):g[key];
 return rows.sort((a,b)=>{const x=value(a),y=value(b);if(x===null||y===null)return x===y?a.name.localeCompare(b.name):x===null?1:-1;return dir*(typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??'')))||a.name.localeCompare(b.name)})
}

/** Every visible source record occurs exactly once in a leaf row. No made-up equipment substitutions. */
export function exerciseMatrix(items,opts={}){
 const bins=variants=>{const cells=Object.fromEntries(EQUIPMENT_TOGGLES.map(([key])=>[key,[]]));for(const e of variants)cells[equipmentToggleKey(e)]?.push(e);return cells};
 return groupExercises(items,opts).map(g=>({...g,deviations:g.deviations.map(d=>{
  const variants=d.equipment.flatMap(eq=>eq.variants);
  return {...d,variants,cells:bins(variants)}
 }),cells:bins(g.variants)}))
}
export function documentedDifferences(a,b){
 const x=muscleRoles(a),y=muscleRoles(b),roles=['primary','secondary','support'];
 return roles.map(role=>({role,known:x[role]!==null&&y[role]!==null,onlyHere:x[role]===null||y[role]===null?[]:x[role].filter(m=>!y[role].includes(m)),onlyOther:x[role]===null||y[role]===null?[]:y[role].filter(m=>!x[role].includes(m))}))
}
