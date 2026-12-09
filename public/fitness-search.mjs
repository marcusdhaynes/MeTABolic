// Local exercise discovery: source classifications, conservative effort filters.
export const MUSCLES=['chest','shoulders','biceps','triceps','forearms','abdominals','lats','middle back','lower back','traps','neck','glutes','quadriceps','hamstrings','calves','abductors','adductors'];
const clean=s=>String(s??'').toLowerCase().trim();
const unique=x=>[...new Set((Array.isArray(x)?x:[]).map(clean).filter(Boolean))];
export function muscleRoles(e){return {primary:unique(e.primaryMuscles),secondary:unique(e.secondaryMuscles),support:Array.isArray(e.supportMuscles)?unique(e.supportMuscles):null}}
export function lowDemand(e){return ['stretching','mobility'].includes(clean(e.category))&&clean(e.level)!=='expert'}
const patterns=[
 ['Upright Rows',/\bupright row/],['Rows',/\brow(s|ing)?\b/],['Bench Presses',/\bbench press/],['Shoulder Presses',/\b(shoulder|military|overhead|arnold|push|seated dumbbell) press/],['Leg Presses',/\bleg press/],['Chest Presses',/\bchest press/],['Presses',/\bpress(es|ing)?\b/],['Deadlifts',/\bdeadlift/],['Squats',/\bsquat/],['Lunges',/\blunge/],['Pull-Ups',/\bpull[- ]?up|\bchin[- ]?up/],['Pulldowns',/\bpull[- ]?down/],['Push-Ups',/\bpush[- ]?up/],['Biceps Curls',/\b(bicep|biceps|hammer|preacher|concentration|reverse|incline|spider|drag|barbell|dumbbell|cable|ez.bar) curl/],['Leg Curls',/\b(leg|hamstring) curl/],['Curls',/\bcurl/],['Triceps Extensions',/\btricep(s)? extension|\bskullcrusher/],['Leg Extensions',/\bleg extension/],['Back Extensions',/\bback extension|\bhyperextension/],['Calf Raises',/\bcalf raise/],['Lateral Raises',/\blateral raise/],['Front Raises',/\bfront raise/],['Leg Raises',/\bleg raise/],['Flyes',/\b(fl(y|ies|yes)|pec deck)\b/],['Crunches',/\bcrunch/],['Planks',/\bplank/],['Dips',/\bdip(s)?\b/],['Step-Ups',/\bstep[- ]?up/],['Hip Thrusts',/\bhip thrust/],['Glute Bridges',/\b(glute|hip) bridge/],['Shrugs',/\bshrug/],['Kettlebell Swings',/\bswing/],['Cleans',/\bclean(s)?\b/],['Snatches',/\bsnatch/],['Jumps',/\bjump/]
];
export function familyName(e){
 const n=clean(e.name);
 if(clean(e.category)==='cardio'&&/\brow(ing|er)?\b/.test(n))return 'Rowing Cardio';
 // Stretches are distinct movements, not lifting variants.
 if(!['stretching','mobility','cardio'].includes(clean(e.category)))for(const [name,pattern] of patterns)if(pattern.test(n))return name;
 const base=String(e.name||'Unnamed exercise').replace(/\b(?:barbell|dumbbells?|kettlebells?|cables?|machine|resistance bands?|bands?|e-z curl bar|ez bar|smith machine|medicine ball|exercise ball|bodyweight|body only|foam roll)\b/gi,'').replace(/\s+/g,' ').replace(/^[\s-]+|[\s-]+$/g,'');
 return (base||e.name||'Unnamed exercise').replace(/\b\w/g,c=>c.toUpperCase())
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
export function filterExercises(items,opts={}){
 const selections=opts.muscles||{},targets=Object.keys(selections).filter(k=>selections[k]==='target'),light=Object.keys(selections).filter(k=>selections[k]==='light'),avoid=Object.keys(selections).filter(k=>selections[k]==='avoid');
 const words=clean(opts.q).split(/\s+/).filter(Boolean);
 return items.flatMap(e=>{
  const r=muscleRoles(e),all=[...r.primary,...r.secondary,...(r.support||[])],family=familyName(e);
  if(avoid.some(x=>all.includes(x)))return [];
  // Unknown primary/secondary coverage cannot be trusted for an active Avoid filter.
  if(avoid.length&&(!r.primary.length||!Array.isArray(e.secondaryMuscles)))return [];
  if(light.some(x=>all.includes(x))&&!lowDemand(e))return [];
  if(!targets.length&&light.length&&!light.some(x=>all.includes(x)))return [];
  if(targets.length&&(opts.match==='all'?!targets.every(x=>r.primary.includes(x)):!targets.some(x=>r.primary.includes(x))))return [];
  for(const key of ['equipment','category','level','force','mechanic'])if(opts[key]&&clean(e[key])!==clean(opts[key]))return [];
  if(opts.demand==='low'&&!lowDemand(e))return [];
  const hay=clean([e.name,family,e.equipment,e.category,e.level,e.force,e.mechanic,...all].join(' '));if(!words.every(w=>hay.includes(w)))return [];
  return [{...e,family,roles:r,relevance:targets.filter(x=>r.primary.includes(x)).length*10+targets.filter(x=>r.secondary.includes(x)).length+light.filter(x=>all.includes(x)).length}]
 })
}
export function groupExercises(items,opts={}){
 const map=new Map();
 for(const x of filterExercises(items,opts)){
  if(!map.has(x.family))map.set(x.family,{name:x.family,variants:[],primary:new Set(),secondary:new Set(),support:new Set(),supportKnown:true,relevance:0});
  const g=map.get(x.family);g.variants.push(x);x.roles.primary.forEach(m=>g.primary.add(m));x.roles.secondary.forEach(m=>g.secondary.add(m));if(x.roles.support===null)g.supportKnown=false;else x.roles.support.forEach(m=>g.support.add(m));g.relevance=Math.max(g.relevance,x.relevance)
 }
 const rows=[...map.values()].map(g=>({...g,primary:[...g.primary],secondary:[...g.secondary],support:g.supportKnown?[...g.support]:null,equipment:[...new Set(g.variants.map(e=>e.equipment||'Not recorded'))].sort(),level:[...new Set(g.variants.map(e=>e.level||'Not recorded'))].sort(),category:[...new Set(g.variants.map(e=>e.category||'Not recorded'))].sort()}));
 const key=opts.sort||'relevance',dir=opts.dir==='asc'?1:-1;
 const value=g=>key==='variants'?g.variants.length:['primary','secondary','support'].includes(key)?g[key]?.length??null:key==='relevance'?g.relevance:Array.isArray(g[key])?g[key].join(', '):g[key];
 return rows.sort((a,b)=>{const x=value(a),y=value(b);if(x===null||y===null)return x===y?a.name.localeCompare(b.name):x===null?1:-1;return dir*(typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??'')))||a.name.localeCompare(b.name)})
}
