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
 // OR within one facet, AND between facets. An explicit empty array
 // means none selected, while an absent filter means unrestricted.
 return rows.filter(e=>Object.entries(selections).every(([k,v])=>k===omit||v==null||v===''||(Array.isArray(v)?v.some(choice=>movementAttributes(e)[k]?.includes(choice)):movementAttributes(e)[k]?.includes(v))));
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
// Sculpted silver pictograms. Hand-authored vector silhouettes, not raster
// screenshots. All artwork fits a common 96 x 64 coordinate system.
const P=(d,fill='url(#metal)',stroke='#263743',sw=1.1)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>';
const C=(x,y,r,fill='url(#metal)')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" stroke="#354652" stroke-width=".8"/>';
const E=(x,y,rx,ry,rot=0,fill='url(#metal)')=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" transform="rotate('+rot+' '+x+' '+y+')" fill="'+fill+'" stroke="#354652" stroke-width=".8"/>';
const R=(x,y,w,h,r=2,fill='url(#metal)')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="#354652" stroke-width="1"/>';
const L=(d,c='#dceaf3',w=1.2)=>P(d,'none',c,w);
const rod=(x1,y1,x2,y2,w=5)=>L('M'+x1+' '+y1+'L'+x2+' '+y2,'#263743',w+2)+L('M'+x1+' '+y1+'L'+x2+' '+y2,'url(#metal)',w)+L('M'+x1+' '+(y1-.7)+'L'+x2+' '+(y2-.7),'#e9f1f6',.8);
const arrow=(x1,y1,x2,y2)=>{const a=Math.atan2(y2-y1,x2-x1),c=Math.cos(a),s=Math.sin(a),bx=x2-9*c,by=y2-9*s;return P('M'+x1+' '+y1+'L'+(bx+3*s)+' '+(by-3*c)+'L'+(bx+6*s)+' '+(by-6*c)+'L'+x2+' '+y2+'L'+(bx-6*s)+' '+(by+6*c)+'L'+(bx-3*s)+' '+(by+3*c)+'L'+(x1-3*s)+' '+(y1+3*c)+'L'+(x1+3*s)+' '+(y1-3*c)+'L'+(bx+3*s)+' '+(by-3*c)+'Z','url(#bright)','#506577',.7)};
const ground=(x1=8,x2=88,y=59)=>L('M'+x1+' '+y+'H'+x2,'#758e9f',1.5);
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
// A tapered, curved segment with separate proximal and distal widths.
function limb(a,b,r1,r2,fill='url(#metal)'){
 const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy)||1,px=-dy/n,py=dx/n;
 const p=(v,r)=>[+(v[0]+px*r).toFixed(2),+(v[1]+py*r).toFixed(2)].join(' ');
 const q=(v,r)=>[+(v[0]-px*r).toFixed(2),+(v[1]-py*r).toFixed(2)].join(' ');
 const m=midpoint(a,b);
 return P('M'+p(a,r1)+'Q'+p(m,Math.max(r1,r2)*1.12)+' '+p(b,r2)+'Q'+b.join(' ')+' '+q(b,r2)+'Q'+q(m,Math.max(r1,r2)*1.12)+' '+q(a,r1)+'Q'+a.join(' ')+' '+p(a,r1)+'Z',fill,'#405361',.65);
}
const joint=(p,r,fill)=>C(p[0],p[1],r,fill);
const foot=(a,tip,fill)=>limb(a,tip,1.9,1.4,fill);
function arm(a,b,c,far=false){const f=far?'url(#shade)':'url(#metal)';return limb(a,b,2.8,1.7,f)+joint(b,1.65,f)+limb(b,c,1.9,1.25,f)+joint(c,1.65,f)}
function leg(a,b,c,d,far=false){const f=far?'url(#shade)':'url(#metal)';return limb(a,b,3.7,2.1,f)+joint(b,2,f)+limb(b,c,2.65,1.3,f)+foot(c,d,f)}
function figure({h,s,p,farArm,nearArm,farLeg,nearLeg,front=false}){
 const a=s,b=p,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,rot=Math.atan2(dy,dx)*180/Math.PI-90;
 // Four separately articulated limbs, with overlapping joints and a sculpted torso.
 const far=leg(...farLeg,true)+arm(...farArm,true);
 const trunk='<g transform="translate('+a[0]+' '+a[1]+') rotate('+rot+')">'+P('M-5 -3Q-7 1 -6 5L-3.7 '+(len*.66)+'Q-5 '+(len*.86)+' -4 '+len+'Q0 '+(len+2)+' 4 '+len+'Q5 '+(len*.86)+' 3.7 '+(len*.66)+'L6 5Q7 1 5 -3Q0 -5 -5 -3Z')+L('M-2 1Q-3 '+(len*.35)+' -1 '+(len*.7),'#eff5f8',.8)+(front?L('M0 1V'+(len*.62)+'M-4 5Q0 7 4 5','#728695',.6):'')+'</g>';
 const neck=limb(h,s,1.7,2.4);
 const skull=E(h[0],h[1],3.5,4.35,rot);
 return '<g data-figure="complete">'+far+neck+trunk+skull+leg(...nearLeg)+arm(...nearArm)+'</g>';
}
const F=(h,s,p,farArm,nearArm,farLeg,nearLeg,front=false)=>figure({h,s,p,farArm,nearArm,farLeg,nearLeg,front});
const stand=()=>F([48,8],[48,18],[48,34],[[43,19],[40,29],[39,38]],[[53,19],[56,29],[57,38]],[[45,34],[43,46],[42,57],[39,58]],[[51,34],[53,46],[54,57],[57,58]],true);
const profile=()=>F([47,8],[45,18],[43,34],[[43,19],[39,28],[42,36]],[[47,19],[50,28],[48,37]],[[42,34],[40,46],[40,57],[45,58]],[[45,34],[47,46],[46,57],[51,58]]);
const walk=()=>F([51,8],[48,18],[43,34],[[46,18],[39,26],[33,23]],[[50,18],[56,26],[62,22]],[[42,34],[31,44],[24,55],[29,58]],[[45,34],[56,44],[62,55],[67,57]]);
const kneel=()=>F([48,8],[46,18],[45,34],[[44,19],[45,28],[55,30]],[[48,19],[51,27],[60,31]],[[43,34],[32,52],[18,52],[15,49]],[[47,34],[61,37],[61,55],[68,57]]);
const bent=()=>F([69,21],[60,27],[42,34],[[58,28],[59,41],[56,47]],[[62,28],[65,40],[64,47]],[[40,34],[36,46],[38,57],[45,58]],[[44,34],[46,46],[47,57],[54,58]]);
function bench(x1,y1,x2,y2){return rod(x1+3,y1+3,x1+3,57,3.6)+rod(x2-3,y2+3,x2-3,57,3.6)+rod(x1-2,57,x1+8,57,3)+rod(x2-8,57,x2+2,57,3)+rod(x1+3,50,x2-3,50,2)+rod(x1,y1,x2,y2,7)}
const seated=(lean=false)=>bench(25,39,50,39)+(lean?F([67,18],[59,25],[42,35],[[58,26],[60,38],[67,41]],[[62,25],[67,36],[70,41]],[[40,35],[58,39],[60,54],[66,57]],[[44,35],[65,39],[65,55],[73,57]]):F([41,8],[39,18],[38,34],[[37,19],[39,29],[51,34]],[[41,19],[45,29],[56,34]],[[36,34],[57,39],[58,55],[65,57]],[[40,34],[64,39],[64,55],[72,57]]));
const plank=()=>F([76,21],[66,25],[45,35],[[65,26],[66,41],[68,56]],[[68,26],[73,41],[75,56]],[[44,34],[29,43],[15,54],[14,58]],[[46,36],[32,46],[20,54],[19,58]]);
const lying=(kind)=>{if(kind==='floor')return ground(7,89,50)+transform(lying('up').replace(bench(8,43,88,43),''),0,8);const support=bench(8,43,88,43);if(kind==='side')return ground(6,90,51)+F([75,30],[64,35],[43,43],[[63,36],[75,40],[81,33]],[[66,36],[73,49],[86,49]],[[42,43],[27,44],[12,45],[8,42]],[[44,42],[32,35],[20,45],[15,48]]);if(kind==='down')return support+F([82,35],[71,31],[46,33],[[70,32],[74,44],[77,54]],[[72,32],[81,43],[84,53]],[[45,32],[29,33],[14,34],[10,38]],[[46,35],[30,36],[15,37],[11,40]]);return support+F([15,kind==='floor'?41:34],[26,kind==='floor'?41:34],[48,kind==='floor'?42:34],[[26,34],[39,31],[48,31]],[[26,37],[40,38],[49,38]],[[48,32],[66,32],[83,33],[87,28]],[[48,36],[65,37],[82,37],[87,32]])};
const hang=()=>rod(17,4,79,4,4)+F([48,18],[48,27],[48,42],[[43,27],[37,17],[35,5]],[[53,27],[59,17],[61,5]],[[45,42],[44,51],[44,59],[41,60]],[[51,42],[52,51],[52,59],[55,60]],true);
const inverted=()=>ground()+F([48,46],[48,36],[48,21],[[43,36],[36,46],[32,57]],[[53,36],[60,46],[64,57]],[[45,21],[45,12],[44,4],[42,2]],[[51,21],[51,12],[52,4],[54,2]],true);
const transform=(s,x=0,y=0,k=1)=>'<g transform="translate('+x+' '+y+') scale('+k+')">'+s+'</g>';
const weights=(x1=7,x2=89,y=30,large=false)=>rod(x1,y,x2,y,3.2)+[x1+8,x1+14,x2-20,x2-14].map((x,i)=>R(x,y-(i===1||i===2?large?16:12:9),6,(i===1||i===2?large?32:24:18),2)).join('');
const gripHand=(x,y,rot=0,palm=false)=>'<g transform="translate('+x+' '+y+') rotate('+rot+')">'+P('M-7 -9Q-9 -14 -6 -16Q-3 -17 -2 -13L-2 -18Q1 -20 3 -17L3 -14Q6 -17 8 -13L9 -9Q12 -11 13 -7L13 3Q10 10 5 11L-5 10Q-10 7 -10 1L-13 -4Q-14 -8 -10 -9L-7 -4Z','url(#metal)')+L(palm?'M-5 2Q1 -4 6 3M-3 6Q1 3 5 6':'M-5 -10V-2M0 -12V-2M5 -10V-2M9 -8V-2','#647785',1)+'</g>';
const shoe=(x,y,r=0)=>'<g transform="translate('+x+' '+y+') rotate('+r+')">'+P('M-5 13Q-8 6 -7 -3L-6 -12Q-4 -18 2 -17Q8 -16 8 -9L6 5Q6 13 1 15Z')+L('M-4 -8L5 -8M-4 -4H5M-4 0H4','#8193a0',1.1)+L('M-4 8Q0 11 4 8','#edf5fa',1)+'</g>';
const pictos={
 position:{
 'Standing':()=>ground()+stand(),'Standing · Bent-over':()=>ground()+bent(),'Seated':()=>seated(),'Seated · Bent-over':()=>seated(true),
 'Lying':()=>lying('floor'),'Lying · Face-up':()=>lying('up'),'Lying · Face-down':()=>lying('down'),'Lying · Side':()=>lying('side'),
 'Kneeling':()=>ground()+kneel(),'Hanging':hang,'Ground support':()=>ground()+plank(),'Inverted':inverted
 },
 angle:{
 'Flat':()=>bench(9,32,87,32),'Incline':()=>bench(9,43,87,11),'Decline':()=>bench(9,11,87,43),
 'Vertical':()=>R(38,5,8,51,3)+arrow(60,53,60,8)
 },
 direction:{
 'Forward':()=>transform(walk(),-3,3,.82)+arrow(55,27,91,27),
 'Backward':()=>transform(walk(),22,3,.82)+arrow(36,27,4,27),
 'Lateral':()=>stand()+arrow(31,30,4,30)+arrow(65,30,92,30),
 'Upward':()=>transform(profile(),-5,0,.98)+arrow(71,53,71,7),
 'Downward':()=>transform(profile(),-5,0,.98)+arrow(71,7,71,53),
 'Diagonal':()=>transform(walk(),-3,4,.87)+arrow(63,39,90,9),
 'Rotational':()=>stand()+P('M10 28Q-1 38 28 44L27 50 41 44 29 34 29 39Q8 36 14 30Z','url(#bright)','#506577',.7)+P('M86 36Q98 26 67 20L68 14 54 20 66 30 66 25Q88 28 82 34Z','url(#bright)','#506577',.7)
 },
 placement:{
 'Front':()=>profile()+weights(41,88,29),
 'Behind head':()=>weights(11,85,15)+stand()+L('M15 15H32M64 15H81','#dceaf3',2),
 'Behind back':()=>weights(10,85,37)+stand()+L('M13 37H31M65 37H82','#dceaf3',2),
 'Overhead':()=>F([48,17],[48,27],[48,42],[[43,27],[34,17],[30,5]],[[53,27],[62,17],[66,5]],[[45,42],[44,50],[43,58],[40,59]],[[51,42],[52,50],[53,58],[56,59]],true)+weights(12,84,5),
 'At sides':()=>stand()+R(30,34,9,11,2)+R(57,34,9,11,2),
 'Across body':()=>stand()+'<g transform="rotate(-28 48 30)">'+rod(22,30,74,30,5)+R(20,24,7,12)+R(69,24,7,12)+'</g>'
 },
 grip:{
 'Overhand':()=>rod(5,31,91,31,6)+gripHand(28,24,0,false)+gripHand(68,24,0,false),
 'Underhand':()=>rod(5,31,91,31,6)+gripHand(28,38,180,true)+gripHand(68,38,180,true),
 'Neutral':()=>rod(24,12,24,52,6)+rod(72,12,72,52,6)+gripHand(28,32,90,true)+gripHand(68,32,-90,true),
 'Mixed':()=>rod(5,31,91,31,6)+gripHand(28,24,0,false)+gripHand(68,38,180,true)
 },
 gripWidth:{
 'Close':()=>rod(4,31,92,31,5)+transform(gripHand(38,26),9,7,.8)+transform(gripHand(61,26),9,7,.8),
 'Medium':()=>rod(4,31,92,31,5)+gripHand(25,25)+gripHand(71,25),
 'Wide':()=>rod(3,31,93,31,5)+gripHand(17,25)+gripHand(79,25)
 },
 stance:{
 'Narrow':()=>shoe(39,32)+shoe(57,32),'Wide':()=>shoe(17,32)+shoe(79,32),'Sumo':()=>shoe(21,32,-35)+shoe(75,32,35),
 'Split':()=>shoe(32,17)+shoe(63,47),'Staggered':()=>shoe(25,23)+shoe(71,41)
 },
 category:{
 'Strength':()=>weights(6,90,32),
 'Stretching':()=>ground()+F([69,18],[61,24],[45,33],[[59,24],[70,32],[83,37]],[[63,24],[75,30],[86,35]],[[43,33],[24,45],[12,55],[8,58]],[[47,33],[65,43],[70,55],[79,57]]),
 'Plyometrics':()=>F([43,9],[44,19],[45,31],[[41,19],[31,13],[26,6]],[[47,19],[58,13],[63,6]],[[43,31],[30,40],[35,49],[42,50]],[[47,31],[58,39],[65,33],[70,35]])+R(12,53,62,7,1)+arrow(82,47,82,8),
 'Powerlifting':()=>weights(4,92,46,true)+transform(bent(),14,-1,.7),
 'Olympic Weightlifting':()=>pictos.placement.Overhead(),
 'Strongman':()=>P('M9 54L13 24 28 14 42 24 46 54Z')+P('M50 54L54 24 69 14 83 24 87 54Z')+rod(21,18,34,18,4)+rod(62,18,75,18,4)+L('M16 47H39M57 47H80','#edf5fa',1.4),
 'Cardio':()=>ground()+walk(),
 'Mobility':()=>stand()+arrow(29,19,9,8)+arrow(66,19,87,8)
 },
 equipment:{'Machine':()=>bench(14,39,56,39)+rod(12,4,12,58)+rod(12,4,78,4)+rod(78,4,78,58)+R(64,21,18,30),'Smith Machine':()=>rod(12,5,12,59)+rod(84,5,84,59)+rod(12,5,84,5)+weights(10,86,28),'Exercise Ball':()=>C(48,32,25)+L('M27 17Q48 31 69 17M24 32Q48 46 72 32','#718695',2),'Foam Roller':()=>R(13,17,70,30,12)+E(77,32,8,14,0,'url(#shade)')+[24,35,46,57,68].map(x=>L('M'+x+' 19V45','#6e8292',2)).join(''),'Other':()=>equipShapes.others()}
};
const equipShapes={
 bodyweight:()=>ground()+plank(),
 barbell:()=>weights(3,93,32,true),
 dumbbell:()=>rod(21,32,75,32,7)+P('M14 15H29L36 23V41L29 49H14L7 41V23Z')+P('M67 15H82L89 23V41L82 49H67L60 41V23Z')+L('M13 20H27M66 20H80','#eaf2f6',1.4),
 kettlebell:()=>L('M33 24V15Q33 5 48 5T63 15V24','#263743',11)+L('M33 24V15Q33 5 48 5T63 15V24','url(#metal)',7)+P('M30 25Q48 15 66 25L72 47Q70 59 48 59T24 47Z')+L('M33 30Q48 23 63 30','#eaf2f6',1.8),
 cable:()=>rod(10,6,10,58)+rod(86,6,86,58)+rod(10,6,86,6)+rod(19,8,19,57,3)+rod(77,8,77,57,3)+R(10,31,17,24)+R(69,31,17,24)+L('M19 14L37 39M77 14L59 39','#dce9f2',1.7)+P('M32 37L42 39 39 48 30 44Z')+P('M64 37L54 39 57 48 66 44Z'),
 bands:()=>E(48,37,39,15,0,'none').replace('stroke-width=".8"','stroke-width="5"')+L('M9 37A39 15 0 1 0 87 37A39 15 0 1 0 9 37','url(#metal)',3)+L('M16 23A32 12 0 1 0 80 23A32 12 0 1 0 16 23','#b6c8d4',4),
 plate:()=>C(48,32,27)+C(48,32,22,'none')+C(48,32,7,'#2a3d4c')+L('M48 9V17M28 44L35 40M68 44L61 40','#5f7180',4),
 'medicine-ball':()=>C(48,32,26)+L('M26 16Q48 33 70 16M26 48Q48 31 70 48M48 6Q26 32 48 58M48 6Q70 32 48 58','#526674',2),
 'ez-bar':()=>L('M4 32H19L30 23 42 40 54 23 66 40 77 32H92','#263743',8)+L('M4 31H19L30 22 42 39 54 22 66 39 77 31H92','url(#metal)',5)+R(7,17,8,30)+R(81,17,8,30),
 'trap-bar':()=>L('M4 32H19L31 10H65L77 32 65 54H31L19 32M77 32H92','#263743',8)+L('M4 32H19L31 10H65L77 32 65 54H31L19 32M77 32H92','url(#metal)',4.5)+rod(36,23,36,41,4)+rod(60,23,60,41,4),
 landmine:()=>P('M6 57H32L23 47H13Z')+rod(19,49,82,9,6)+'<g transform="rotate(-32 65 20)">'+R(57,4,8,32)+R(65,7,7,26)+'</g>',
 others:()=>P('M14 21H82L88 55H8Z')+L('M32 21V12Q32 6 40 6H56Q64 6 64 12V21','#263743',8)+L('M32 21V12Q32 6 40 6H56Q64 6 64 12V21','url(#metal)',4)+L('M16 28H80M20 49H76','#e2edf4',1.5)
};
const all=()=>R(25,5,46,54,7)+[17,32,47].map(y=>L('M32 '+y+'l4 4 7-8','#f5fbff',3)+L('M49 '+y+'H63','#354955',3)).join('');
const unknownArt=()=>C(48,32,25)+L('M40 20Q40 10 49 10T59 20Q59 25 49 32V39M49 47V49','#f6fbff',4.5);
function iconSVG(id,body){
 const defs='<defs><linearGradient id="'+id+'-metal" x1="0%" y1="0%" x2="82%" y2="100%"><stop stop-color="#f6fbff"/><stop offset=".25" stop-color="#c6d3de"/><stop offset=".57" stop-color="#93a6b5"/><stop offset="1" stop-color="#4d6476"/></linearGradient><linearGradient id="'+id+'-shade" x2="100%" y2="100%"><stop stop-color="#b7cad7"/><stop offset="1" stop-color="#536b7d"/></linearGradient><linearGradient id="'+id+'-bright" x2="0%" y2="100%"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#afc8db"/></linearGradient></defs>';
 return '<svg class="fit-filter-pictogram" viewBox="-4 -4 104 72" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'+defs+'<g stroke-linecap="round" stroke-linejoin="round">'+body.replace(/url\(#(metal|shade|bright)\)/g,(_,k)=>'url(#'+id+'-'+k+')')+'</g></svg>';
}
export function filterPictogram(key,value){
 const map=pictos[key]||{},f=map[value],body=!value?all():/^not (specified|recorded)$/i.test(value)?unknownArt():f?f():unknownArt();
 return iconSVG('steel-'+String(key+'-'+(value||'any')).replace(/[^a-zA-Z0-9_-]/g,'-'),body);
}
export function equipmentPictogram(key){
 return iconSVG('equipment-steel-'+key.replace(/[^a-z0-9-]/g,''),(equipShapes[key]||equipShapes.others)());
}
export const pictogramChoices=()=>Object.fromEntries(Object.entries(pictos).map(([k,v])=>[k,Object.keys(v)]));

// Workout picker uses the exact same sculpted steel figures, joints, gradient
// definitions and support equipment as the existing Fitness filter pictograms.
// Each drawing has a distinctive silhouette; no separate image assets or 3D
// anatomy renderer changes are required.
export const WORKOUT_PICKER_LABELS=['Full','Upper','Lower','Arms','Legs','Chest','Core','Cardio','Stretch'];
const workoutArt={
 Full:()=>ground(26,70)+F([48,9],[48,19],[48,34],[[43,19],[29,27],[17,19]],[[53,19],[67,27],[79,19]],[[45,34],[39,46],[35,57],[30,58]],[[51,34],[57,46],[61,57],[66,58]],true),
 Upper:()=>bench(34,48,63,48)+F([48,13],[48,24],[48,44],[[43,24],[30,27],[30,13]],[[53,24],[66,27],[66,13]],[[45,44],[35,49],[35,57],[30,58]],[[51,44],[61,49],[61,57],[66,58]],true)+rod(16,10,83,10,3)+R(15,4,6,12)+R(78,4,6,12),
 Lower:()=>ground(10,86)+F([49,8],[46,18],[44,34],[[43,19],[37,28],[43,32]],[[49,19],[54,28],[49,33]],[[42,34],[25,50],[14,55],[9,57]],[[47,34],[66,37],[66,56],[75,58]]),
 Arms:()=>ground(21,75)+F([48,8],[48,18],[48,34],[[43,19],[34,32],[27,20]],[[53,19],[62,32],[69,20]],[[45,34],[43,46],[42,57],[39,58]],[[51,34],[53,46],[54,57],[57,58]],true)+rod(19,20,35,20,3)+R(17,14,5,12)+R(32,14,5,12)+rod(61,20,77,20,3)+R(60,14,5,12)+R(75,14,5,12),
 Legs:()=>ground(15,81)+F([51,12],[48,22],[40,39],[[44,23],[36,30],[43,34]],[[52,23],[60,30],[53,34]],[[38,39],[22,42],[32,56],[39,58]],[[43,39],[67,42],[61,56],[69,58]],true),
 Chest:()=>bench(9,42,80,42)+F([19,34],[30,34],[53,34],[[28,33],[25,21],[33,9]],[[33,33],[41,21],[43,9]],[[52,32],[72,35],[72,55],[80,58]],[[54,36],[79,40],[79,55],[86,58]])+rod(12,8,64,8,3)+R(12,2,6,12)+R(59,2,6,12),
 Core:()=>ground()+plank()+E(49,33,8,4,-25,'url(#bright)'),
 Cardio:()=>pictos.category.Cardio(),
 Stretch:()=>pictos.category.Stretching()
};
export function workoutPictogram(label){
 if(!Object.hasOwn(workoutArt,label))throw new Error('Unknown workout pictogram: '+label);
 return iconSVG('workout-steel-'+label.toLowerCase(),workoutArt[label]());
}
