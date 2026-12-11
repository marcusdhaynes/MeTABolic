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
const grips=[['Neutral',/neutral grip|palms.in|palms facing in|hammer grip|hammer curl|hammer curls/],['Overhand',/overhand|pronated|palms.down/],['Underhand',/underhand|supinated|palms.up/],['Mixed',/mixed grip/]];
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

// Compact shaded steel pictograms, intentionally matching the equipment assets' grayscale
// fill, dark outlines, beveled highlight and low-profile 64:32 silhouette.
const person=(head,body,arms,legs)=>'<circle cx="'+head[0]+'" cy="'+head[1]+'" r="4.2" fill="#a9acb1"/><path d="'+body+'" stroke="url(#fitSteel)" stroke-width="7" fill="none"/><path d="'+arms+' '+legs+'" stroke="#303238" stroke-width="5" fill="none"/><path d="'+arms+' '+legs+'" stroke="#a0a4aa" stroke-width="3" fill="none"/>';
const bench=(x1,y1,x2,y2)=>'<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="#303238" stroke-width="6"/><path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="#a2a5ac" stroke-width="2.5"/><path d="M'+x1+' '+y1+'V29M'+x2+' '+y2+'V29" stroke="#64686d" stroke-width="3"/>';
const arrow=(x1,y1,x2,y2)=>{const a=Math.atan2(y2-y1,x2-x1),h=5;return '<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'L'+(x2-h*Math.cos(a-.6))+' '+(y2-h*Math.sin(a-.6))+'M'+x2+' '+y2+'L'+(x2-h*Math.cos(a+.6))+' '+(y2-h*Math.sin(a+.6))+'" fill="none" stroke="#d4d8dc" stroke-width="2.5"/>'};
const upright=()=>person([30,5],'M30 11V20','M30 12L21 18M30 12L39 18','M30 20L24 29M30 20L36 29');
const bar=(x1=8,x2=56,y=16)=>'<path d="M'+x1+' '+y+'H'+x2+'" stroke="#35383d" stroke-width="5"/><path d="M'+x1+' '+(y-1)+'H'+x2+'" stroke="#b9bcc1" stroke-width="2"/>';
const feet=(x,y,rot=0)=>'<g transform="translate('+x+' '+y+') rotate('+rot+')"><path d="M-3 7Q-5 1-3-6Q0-10 3-6L4 3Q3 8-3 7Z" fill="url(#fitSteel)" stroke="#303238" stroke-width="1.5"/></g>';
const hand=(x,y,rot=0)=>'<g transform="translate('+x+' '+y+') rotate('+rot+')"><rect x="-5" y="-6" width="10" height="12" rx="3" fill="url(#fitSteel)" stroke="#303238" stroke-width="1.5"/><path d="M-3-4V3M0-4V3M3-4V3" stroke="#6a6d72" stroke-width="1"/><path d="M5-2L8 1 4 4" fill="#b6b8bc" stroke="#303238" stroke-width="1.3"/></g>';
const pictos={
 position:{
 'Standing':upright,
 'Standing · Bent-over':()=>person([43,6],'M38 10L24 18','M34 12L43 25M32 13L29 26','M24 18L19 29M24 18L29 29'),
 'Seated':()=>bench(18,21,38,21)+person([27,5],'M27 11V19','M27 12L39 17','M27 19L42 20 42 29M27 19L37 22 37 29'),
 'Seated · Bent-over':()=>bench(14,22,35,22)+person([42,8],'M37 12L24 19','M34 13L43 24','M24 19L39 22 39 29M24 19L33 22 33 29'),
 'Lying':()=>bench(8,22,56,22)+person([12,14],'M19 15H36','M23 15L29 9','M36 15L52 18M36 15L48 20'),
 'Lying · Face-up':()=>bench(8,23,56,23)+person([12,15],'M19 17H36','M23 17V5M28 17L34 6','M36 17L51 21M36 17L48 21'),
 'Lying · Face-down':()=>bench(8,22,56,22)+person([12,18],'M19 15H36','M23 15L23 28M28 15L33 28','M36 15L51 17M36 15L48 20'),
 'Lying · Side':()=>bench(8,24,56,24)+person([12,15],'M19 17L36 19','M24 17L19 8','M36 19L52 21M36 19L43 11 53 12'),
 'Kneeling':()=>person([30,5],'M30 11V20','M30 12L22 19M30 12L38 19','M30 20L23 27 12 27M30 20L34 27 44 27'),
 'Hanging':()=>bar(13,51,3)+person([32,13],'M32 19V24','M32 19L21 5M32 19L43 5','M32 24L27 30M32 24L37 30'),
 'Ground support':()=>person([49,10],'M43 13L25 18','M43 13L48 28M43 13L40 28','M25 18L10 28M25 18L16 28'),
 'Inverted':()=>person([32,25],'M32 19V11','M32 19L22 30M32 19L42 30','M32 11L26 2M32 11L38 2')
 },
 angle:{
 'Flat':()=>bench(8,17,56,17),
 'Incline':()=>bench(8,24,56,6)+arrow(9,21,49,5),
 'Decline':()=>bench(8,6,56,24)+arrow(9,9,49,24),
 'Vertical':()=>bench(30,3,30,27)+arrow(43,26,43,4)
 },
 direction:{
 'Forward':()=>person([32,5],'M30 11L28 20','M30 12L40 17M30 12L21 19','M28 20L36 29M28 20L22 29')+arrow(42,13,60,13),'Backward':()=>person([32,5],'M30 11L28 20','M30 12L40 17M30 12L21 19','M28 20L36 29M28 20L22 29')+arrow(20,13,3,13),
 'Lateral':()=>upright()+arrow(20,13,3,13)+arrow(41,13,60,13),
 'Upward':()=>upright()+arrow(48,27,48,3),'Downward':()=>upright()+arrow(48,3,48,27),
 'Diagonal':()=>upright()+arrow(40,24,59,5),
 'Rotational':()=>upright()+'<path d="M13 12C3 20 20 24 36 23S62 13 47 9" fill="none" stroke="#c7ccd1" stroke-width="2.3"/>'+arrow(47,9,40,8)
 },
 placement:{
 'Front':()=>upright()+bar(13,47,17),'Behind head':()=>bar(11,48,5)+upright(),
 'Behind back':()=>bar(14,46,23)+upright(),'Overhead':()=>upright()+bar(13,47,2),
 'At sides':()=>upright()+'<rect x="9" y="16" width="10" height="7" rx="2" fill="url(#fitSteel)" stroke="#333"/><rect x="43" y="16" width="10" height="7" rx="2" fill="url(#fitSteel)" stroke="#333"/>',
 'Across body':()=>upright()+bar(12,50,17).replace('<path','<path transform="rotate(-25 31 17)"').replace('stroke="#b9bcc1"','transform="rotate(-25 31 17)" stroke="#b9bcc1"')
 },
 grip:{
 'Overhand':()=>bar()+hand(20,13,0)+hand(44,13,0),'Underhand':()=>bar()+hand(20,19,180)+hand(44,19,180),
 'Neutral':()=>bar(16,48)+hand(20,16,90)+hand(44,16,-90),'Mixed':()=>bar()+hand(20,13)+hand(44,19,180)
 },
 gripWidth:{
 'Close':()=>bar()+hand(26,16)+hand(38,16),'Medium':()=>bar()+hand(19,16)+hand(45,16),'Wide':()=>bar()+hand(9,16)+hand(55,16)
 },
 stance:{
 'Narrow':()=>feet(27,16)+feet(37,16),'Wide':()=>feet(12,16)+feet(52,16),'Sumo':()=>feet(12,16,-40)+feet(52,16,40),
 'Split':()=>feet(25,7)+feet(39,25),'Staggered':()=>feet(21,11)+feet(43,22)
 },
 category:{
 'Strength':()=>bar(8,56)+[9,50].map(x=>'<rect x="'+x+'" y="6" width="5" height="20" rx="2" fill="url(#fitSteel)" stroke="#303238"/>').join(''),
 'Stretching':()=>person([42,6],'M38 10L24 17','M38 10L55 13M33 13L47 20','M24 17L8 28M24 17L47 28'),
 'Plyometrics':()=>person([25,7],'M25 13L29 19','M25 13L12 5M25 13L40 5','M29 19L17 24 23 29M29 19L40 23 46 17')+arrow(54,27,54,4),
 'Powerlifting':()=>bar(4,60)+[4,10,48,54].map(x=>'<rect x="'+x+'" y="4" width="5" height="24" rx="2" fill="url(#fitSteel)" stroke="#303238"/>').join(''),
 'Olympic Weightlifting':()=>upright()+bar(8,56,3)+'<rect x="8" y="0" width="5" height="10" rx="1" fill="url(#fitSteel)"/><rect x="51" y="0" width="5" height="10" rx="1" fill="url(#fitSteel)"/>',
 'Strongman':()=>'<path d="M7 27L13 10 22 7 31 11 36 27Z" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/><path d="M37 27L40 14 50 10 59 27Z" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/>',
 'Cardio':()=>person([39,5],'M35 11L28 18','M35 11L23 8 17 15M35 11L46 15 51 9','M28 18L42 21 51 29M28 18L17 23 8 20'),
 'Mobility':()=>person([30,5],'M30 11V20','M30 12L10 7M30 12L50 7','M30 20L18 29M30 20L42 29')+arrow(52,21,59,9)
 },
 equipment:{
 'Machine':()=>bench(12,24,39,24)+'<path d="M10 29V3H50V29M50 7H36V19" fill="none" stroke="#a6a9af" stroke-width="3"/><rect x="43" y="12" width="9" height="15" rx="1" fill="url(#fitSteel)" stroke="#333"/>',
 'Smith Machine':()=>bar(8,56,12)+'<path d="M10 28V3H54V28M16 3V29M48 3V29" stroke="#aeb1b6" stroke-width="2.5" fill="none"/>',
 'Exercise Ball':()=>'<circle cx="32" cy="16" r="13" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/><path d="M21 9Q32 16 43 9M19 17Q32 24 45 17" fill="none" stroke="#6d7076" stroke-width="1.5"/>',
 'Foam Roller':()=>'<rect x="11" y="8" width="42" height="16" rx="7" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/><ellipse cx="49" cy="16" rx="5" ry="7" fill="#55585e" stroke="#aeb1b6"/><path d="M18 9V23M25 9V23M32 9V23M39 9V23" stroke="#6a6d73"/>',
 'Other':()=>'<path d="M10 9H54L58 26H6Z" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/><path d="M22 9V3H42V9" fill="none" stroke="#aeb1b6" stroke-width="3"/>'
 }
};
const defaults={position:'Standing',angle:'Incline',direction:'Lateral',placement:'Front',grip:'Neutral',gripWidth:'Medium',stance:'Wide',category:'Strength',equipment:'Other'};
export function filterPictogram(key,value){
 const map=pictos[key]||{},unknown=/^not (specified|recorded)$/i.test(value);
 const f=map[value||defaults[key]],body=!value?'<g stroke-linejoin="round"><rect x="16" y="2" width="32" height="28" rx="5" fill="url(#fitSteel)" stroke="#292d34" stroke-width="2"/><path d="M21 9l2.5 2.5 4.5-5M21 16l2.5 2.5 4.5-5M21 23l2.5 2.5 4.5-5" stroke="#f4f5f6" stroke-width="2.2" fill="none"/><path d="M32 9h10M32 16h10M32 23h10" stroke="#343940" stroke-width="2.3"/></g>':unknown?'<circle cx="32" cy="16" r="11" fill="url(#fitSteel)" stroke="#303238" stroke-width="2"/><path d="M27 12Q27 7 32 7T37 12Q37 15 32 17V20M32 24V25" fill="none" stroke="#e1e3e5" stroke-width="2.4"/>':f?f():map[defaults[key]]?.()||bar();
 // Each SVG owns its gradient via a deterministic, value-specific ID.
 const id='steel-'+String(key+'-'+(value||'any')).replace(/[^a-zA-Z0-9_-]/g,'-');
 const narrow={position:{Standing:'13 -3 35 38',Kneeling:'7 -3 43 37',Hanging:'7 -4 50 39',Inverted:'15 -4 34 39','Standing · Bent-over':'12 -3 38 38','Seated · Bent-over':'8 -3 44 38',Seated:'12 -3 37 38'},angle:{Vertical:'21 -4 31 40'},stance:{Narrow:'16 -1 32 35',Split:'15 -5 35 43',Staggered:'11 -3 43 39'},equipment:{'Exercise Ball':'15 -1 34 34'}};
 const vb=!value||unknown?'9 -3 46 38':narrow[key]?.[value]||'-4 -5 72 42';
 return '<svg class="fit-filter-pictogram" viewBox="'+vb+'" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0%" y1="0%" x2="70%" y2="100%"><stop stop-color="#c9ccd0"/><stop offset=".4" stop-color="#96999f"/><stop offset="1" stop-color="#50545a"/></linearGradient></defs><g stroke-linecap="round" stroke-linejoin="round">'+body.replaceAll('url(#fitSteel)','url(#'+id+')')+'</g></svg>';
}

// Resolution-independent, hand-redrawn steel equipment artwork. All coordinates
// are vector paths, so rendering on a 3840px display requires no raster upscaling.
const equipShapes={
 bodyweight:()=>person([49,8],'M43 13L26 19','M43 13L48 27M39 15L37 27','M26 19L8 27M26 19L15 27')+'<path d="M5 30H58" stroke="#88929c" stroke-width="1.6"/>',
 barbell:()=>bar(3,61,16)+[9,14,45,50].map((x,i)=>'<rect x="'+x+'" y="'+(i===0||i===3?8:5)+'" width="5" height="'+(i===0||i===3?16:22)+'" rx="1.5" fill="url(#fitSteel)" stroke="#292d34" stroke-width="1.2"/>').join(''),
 dumbbell:()=>bar(12,52,16)+[10,17,40,47].map((x,i)=>'<path d="M'+x+' 7h7l3 4v10l-3 4h-7l-3-4V11Z" fill="url(#fitSteel)" stroke="#272b31" stroke-width="1.5"/>').join(''),
 kettlebell:()=>'<path d="M23 13V8Q23 2 32 2T41 8V13" fill="none" stroke="#272b31" stroke-width="7"/><path d="M23 13V8Q23 2 32 2T41 8V13" fill="none" stroke="#aeb5bd" stroke-width="3.5"/><path d="M20 15Q32 8 44 15L47 25Q45 31 32 31T17 25Z" fill="url(#fitSteel)" stroke="#272b31" stroke-width="1.8"/><path d="M23 16Q32 11 41 16" fill="none" stroke="#dce1e5" stroke-width="1.4"/>',
 cable:()=>'<path d="M7 30V3H57V30M13 3V30M51 3V30" fill="none" stroke="#2a2e35" stroke-width="5"/><path d="M7 30V3H57V30M13 3V30M51 3V30" fill="none" stroke="#b2b8c0" stroke-width="2.2"/><path d="M12 8L28 21M52 8L36 21" stroke="#bfc6cd" stroke-width="1.2"/><rect x="8" y="17" width="10" height="11" fill="url(#fitSteel)" stroke="#292d34"/><rect x="46" y="17" width="10" height="11" fill="url(#fitSteel)" stroke="#292d34"/><path d="M25 19l5 4-4 4-5-4Z M39 19l-5 4 4 4 5-4Z" fill="url(#fitSteel)" stroke="#292d34"/>',
 bands:()=>'<ellipse cx="32" cy="20" rx="26" ry="9" fill="none" stroke="#282d33" stroke-width="5"/><ellipse cx="32" cy="20" rx="26" ry="9" fill="none" stroke="#a1a8b0" stroke-width="2.5"/><ellipse cx="32" cy="13" rx="21" ry="7" fill="none" stroke="#282d33" stroke-width="5"/><ellipse cx="32" cy="13" rx="21" ry="7" fill="none" stroke="#c0c5cb" stroke-width="2.5"/>',
 plate:()=>'<circle cx="32" cy="16" r="14" fill="url(#fitSteel)" stroke="#272b31" stroke-width="2"/><circle cx="32" cy="16" r="11" fill="none" stroke="#c1c6cc" stroke-width="1.5"/><circle cx="32" cy="16" r="4" fill="#293039" stroke="#d2d8dc" stroke-width="1.3"/><path d="M32 5V9M22 23L26 20M42 23L38 20" stroke="#4a5059" stroke-width="2.4"/>',
 'medicine-ball':()=>'<circle cx="32" cy="16" r="14" fill="url(#fitSteel)" stroke="#292d34" stroke-width="2"/><path d="M20 8Q32 17 44 8M20 24Q32 15 44 24M32 2Q20 16 32 30M32 2Q44 16 32 30" fill="none" stroke="#4a5059" stroke-width="1.6"/>',
 'ez-bar':()=>'<path d="M3 16H15L22 11 29 21 36 11 43 21 50 16H61" stroke="#272b31" stroke-width="5" fill="none"/><path d="M3 15H15L22 10 29 20 36 10 43 20 50 15H61" stroke="#c4c9d0" stroke-width="2" fill="none"/><rect x="6" y="7" width="5" height="18" rx="1" fill="url(#fitSteel)" stroke="#292d34"/><rect x="53" y="7" width="5" height="18" rx="1" fill="url(#fitSteel)" stroke="#292d34"/>',
 'trap-bar':()=>'<path d="M3 16H13L21 5H43L51 16 43 27H21L13 16M51 16H61" stroke="#292d34" stroke-width="5" fill="none"/><path d="M3 16H13L21 5H43L51 16 43 27H21L13 16M51 16H61" stroke="#b8bec5" stroke-width="2" fill="none"/><path d="M24 11V21M40 11V21" stroke="#cbd0d5" stroke-width="3"/>',
 landmine:()=>'<path d="M9 27L52 5" stroke="#292d34" stroke-width="6"/><path d="M9 26L52 4" stroke="#b9c0c7" stroke-width="2.6"/><path d="M4 29H21L14 23H7Z" fill="url(#fitSteel)" stroke="#292d34" stroke-width="1.4"/><g transform="rotate(-27 43 10)"><rect x="38" y="1" width="5" height="19" rx="1" fill="url(#fitSteel)" stroke="#292d34"/><rect x="43" y="3" width="4" height="15" rx="1" fill="url(#fitSteel)" stroke="#292d34"/></g>',
 others:()=>'<path d="M9 10H55L59 27H5Z" fill="url(#fitSteel)" stroke="#292d34" stroke-width="2"/><path d="M22 10V5Q22 2 26 2H38Q42 2 42 5V10" stroke="#292d34" stroke-width="5" fill="none"/><path d="M22 10V5Q22 2 26 2H38Q42 2 42 5V10" stroke="#c0c6cd" stroke-width="2" fill="none"/><path d="M13 15H51M16 24H48" stroke="#e1e4e8" stroke-width="1.2"/>'
};
export function equipmentPictogram(key){
 const body=(equipShapes[key]||equipShapes.others)(),id='equipment-steel-'+key.replace(/[^a-z0-9-]/g,'');
 const vb=['kettlebell','plate','medicine-ball'].includes(key)?'12 -3 40 38':'-3 -4 70 40';
 return '<svg class="fit-filter-pictogram" viewBox="'+vb+'" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0%" y1="0%" x2="70%" y2="100%"><stop stop-color="#e0e3e6"/><stop offset=".4" stop-color="#a5abb2"/><stop offset="1" stop-color="#505861"/></linearGradient></defs><g stroke-linecap="round" stroke-linejoin="round">'+body.replaceAll('url(#fitSteel)','url(#'+id+')')+'</g></svg>';
}
