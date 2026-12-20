// Original vector reconstruction of the supplied front/back anatomy reference.
// Paired regions mirror about the midline; every region uses the catalog vocabulary.
const front=[
 ['neck','M105 72 Q104 92 88 101 L122 112 116 83Z'],
 ['traps','M105 78 Q98 101 67 108 L104 117 120 111Z'],
 ['shoulders','M70 107 Q42 106 33 139 Q30 164 43 186 L61 160 Q85 140 85 116Z'],
 ['chest','M85 116 Q109 111 124 123 L124 172 Q106 195 77 184 L60 169 Q71 141 85 116Z'],
 ['biceps','M58 170 Q39 187 42 220 L54 249 Q78 226 76 192Z'],
 ['triceps','M39 184 Q24 213 37 245 L47 256 42 220Z'],
 ['forearms','M37 246 Q17 277 20 315 L28 347 43 337 Q52 299 54 251 L47 256Z'],
 ['forearms','M55 251 Q53 292 43 337 L37 349 Q63 308 67 265 L62 235Z'],
 ['lats','M77 188 Q77 228 87 250 L103 238 100 190Z'],
 ['abdominals','M104 191 Q114 184 124 195 L124 221 Q109 225 103 216Z'],
 ['abdominals','M103 221 Q113 226 124 223 L124 246 Q113 250 104 245Z'],
 ['abdominals','M104 248 Q113 253 124 249 L124 277 Q112 280 105 273Z'],
 ['abdominals','M105 278 Q113 284 124 280 L124 342 Q113 338 108 321Z'],
 ['abdominals','M82 210 Q92 226 103 229 L105 267 Q88 256 80 239Z'],
 ['abdominals','M80 242 Q93 265 105 270 L108 321 Q88 298 76 282Z'],
 ['abductors','M76 284 Q60 315 62 364 Q65 394 72 410 Q73 354 94 318Z'],
 ['adductors','M98 318 Q119 342 124 358 L119 421 Q109 400 100 375Z'],
 ['quadriceps','M95 323 Q72 360 76 406 Q81 440 96 455 Q106 449 105 426 L100 375Z'],
 ['quadriceps','M102 365 Q116 406 119 431 Q119 462 107 475 Q97 464 97 448Z'],
 ['quadriceps','M70 367 Q60 413 75 449 L87 481 Q93 462 96 455 Q78 440 70 367Z'],
 ['calves','M87 491 Q66 535 74 577 L89 628 100 631 Q85 568 92 536Z'],
 ['calves','M106 492 Q115 533 109 561 L100 599 96 545Z']
];
const back=[
 ['neck','M106 69 Q104 89 91 101 L124 112 124 72Z'],
 ['traps','M105 82 Q100 101 67 108 L105 118 Q102 148 124 193 L124 112Z'],
 ['shoulders','M69 108 Q41 109 33 138 Q29 162 43 179 L62 160 Q82 139 85 116Z'],
 ['middle back','M85 117 Q106 113 111 137 L118 174 Q97 187 77 167 L65 159Z'],
 ['middle back','M77 169 Q95 190 118 176 L122 196 Q108 207 88 190Z'],
 ['lats','M77 181 Q74 225 89 250 L105 284 Q120 242 122 199 Q99 198 77 181Z'],
 ['lower back','M105 281 Q115 237 124 208 L124 334 109 315Z'],
 ['triceps','M58 170 Q37 187 42 221 L52 248 Q73 227 75 188Z'],
 ['biceps','M38 185 Q26 210 36 247 L44 255 42 221Z'],
 ['forearms','M36 246 Q19 273 20 313 L27 347 43 337 Q53 300 53 250 L44 255Z'],
 ['forearms','M54 250 Q51 306 43 337 L36 349 Q66 306 66 269 L60 236Z'],
 ['abductors','M78 288 Q94 282 107 301 L117 313 Q87 316 71 342Z'],
 ['glutes','M71 341 Q81 317 105 312 Q124 324 124 350 L124 374 Q103 391 80 378 Q67 366 71 341Z'],
 ['abductors','M68 329 Q56 366 63 406 L76 443 Q70 405 82 380Z'],
 ['hamstrings','M82 381 Q103 393 110 382 L119 445 Q116 475 103 486 Q92 460 88 432Z'],
 ['hamstrings','M80 382 Q65 415 79 448 L89 492 Q100 470 91 433Z'],
 ['adductors','M112 383 L124 376 124 430 119 447Z'],
 ['calves','M86 495 Q65 536 77 574 Q87 592 96 573 L96 528Z'],
 ['calves','M107 495 Q119 540 106 576 Q101 590 96 573 L96 528Z']
];
const hand='M28 344 Q19 349 13 371 L16 397 29 411 Q35 415 34 408 L24 395 21 379 27 368 30 383 Q34 389 38 383 L37 361 43 337Z';
const foot='M89 628 Q84 643 81 657 L73 671 Q67 681 83 686 L109 686 Q119 683 113 670 L108 652 107 632Z';
const knee='M86 476 Q95 466 106 476 L109 491 96 519 87 491Z';
const shin='M89 581 L96 612 100 598 107 575 107 632 89 628Z';
const outline='M124 8 C101 8 89 26 90 48 L92 69 Q97 83 112 91 Q124 100 136 91 Q151 83 156 69 L158 48 C159 26 147 8 124 8Z';
const name=s=>s.replace(/\b\w/g,c=>c.toUpperCase());

export const ANATOMY_GROUPS=Object.freeze({
 'Chest':['chest'],'Shoulders':['shoulders'],'Back':['lats','middle back','lower back','traps'],
 'Arms':['biceps','triceps','forearms'],'Core':['abdominals'],
 'Legs & Hips':['glutes','quadriceps','hamstrings','abductors','adductors','calves'],'Neck':['neck']
});
const sideNames=['left','right'];
export const muscleGroup=muscle=>Object.keys(ANATOMY_GROUPS).find(g=>ANATOMY_GROUPS[g].includes(muscle))||muscle;
export function muscleSide(view,mirror){return (view==='Front'?!mirror:mirror)?'right':'left'}
export function anatomySelectionKeys(muscle,side,scope='pairs'){
 if(!sideNames.includes(side)||!Object.values(ANATOMY_GROUPS).flat().includes(muscle))return [];
 if(scope==='singles')return [muscle+'|'+side];
 const region=muscleGroup(muscle);
 // Groups select broad training regions; pairs select only the clicked muscle bilaterally.
 const broad={Arms:[...ANATOMY_GROUPS.Arms,...ANATOMY_GROUPS.Shoulders],Shoulders:[...ANATOMY_GROUPS.Arms,...ANATOMY_GROUPS.Shoulders],Chest:ANATOMY_GROUPS.Chest,Back:[...ANATOMY_GROUPS.Back,...ANATOMY_GROUPS.Neck],Neck:[...ANATOMY_GROUPS.Back,...ANATOMY_GROUPS.Neck],Core:[...ANATOMY_GROUPS.Core,'lower back'],'Legs & Hips':ANATOMY_GROUPS['Legs & Hips']};
 const muscles=scope==='groups'?broad[region]||[muscle]:[muscle];
 return muscles.flatMap(m=>sideNames.map(s=>m+'|'+s));
}
// Source catalog records muscle groups, not anatomical laterality. Never assume
// unilateral source exercises spare the other side. Avoid and Light take priority.
export function projectAnatomySelection(selection={}){
 const result={},priority={target:1,light:2,avoid:3,eliminate:4};
 for(const [id,mode] of Object.entries(selection)){
  const muscle=id.split('|')[0];
  if(!Object.values(ANATOMY_GROUPS).flat().includes(muscle)||!priority[mode])continue;
  if(!result[muscle]||priority[mode]>priority[result[muscle]])result[muscle]=mode;
 }
 return result;
}
export function applyAnatomySelection(selection,keys,mode,{paint=false}={}){
 const next={...selection},clear=!paint&&keys.every(k=>next[k]===mode);
 for(const k of keys){if(next[k]==='eliminate'&&mode!=='eliminate')continue;if(clear)delete next[k];else next[k]=mode}
 return next;
}


// Reference-informed 3D reconstruction. Coordinates are actual x/y/z points,
// y increases downward, positive z faces the front. Every muscle is an
// independent oriented ellipsoid; bone geometry and surface striations share
// the same projection. This is an illustrative model, not clinical imaging.
const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const plus=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/(Math.hypot(...a)||1));
const profiles={androgynous:{shoulder:1,hip:1,waist:1,limb:1,depth:1},male:{shoulder:1.09,hip:.92,waist:1.04,limb:1.06,depth:1.04},female:{shoulder:.91,hip:1.09,waist:.92,limb:.96,depth:.97}};
export const ANATOMY_MODELS=Object.freeze(Object.keys(profiles));
export function normalizeAnatomyModel(s){return ANATOMY_MODELS.includes(s)?s:'androgynous'}
// Average normalized blue silhouette measurements from the two supplied figures.
// These are visible silhouette widths only, not validation of hidden anatomy.
export const REFERENCE_PROFILE=Object.freeze([[.05,.081659],[.12,.059700],[.18,.226035],[.24,.252080],[.32,.290973],[.40,.329894],[.48,.356572],[.56,.333364],[.64,.166434],[.72,.138663],[.80,.150484],[.90,.110371],[.97,.117252]]);
const baseBody=[];
function add(name,side,a,b,w,d,kind='muscle',facing=0){baseBody.push({name,side,a,b,w,d,kind,facing})}
function mid(name,a,b,w,d,kind='body'){add(name,'',a,b,w,d,kind)}
mid('cranium',[0,13,0],[0,76,1],30,27,'bone');mid('head',[0,8,0],[0,96,1],34,31,'body');
mid('jaw',[0,58,9],[0,91,12],24,19,'bone');mid('throat',[0,76,0],[0,120,0],19,17,'body');
mid('thorax',[0,105,0],[0,265,0],69,39,'body');mid('abdomen',[0,220,0],[0,337,0],48,30,'body');mid('pelvis',[0,282,0],[0,367,0],62,36,'body');
mid('sternum',[0,121,34],[0,213,27],5,4,'bone');
for(let i=0;i<17;i++){const y=91+i*12;mid('vertebra',[0,y,-20],[0,y+10,-21],8,8,'bone')}
for(const s of [-1,1]){
 const side=s<0?'right':'left',P=(x,y,z)=>[s*x,y,z];
 const m=(name,a,b,w,d,face=0)=>add(name,side,P(...a),P(...b),w,d,'muscle',face);
 const b=(name,a,b,w,d)=>add(name,side,P(...a),P(...b),w,d,'bone');
 const shell=(name,a,b,w,d)=>add(name,side,P(...a),P(...b),w,d,'body');
 m('neck',[10,77,11],[19,113,5],7,8,1);m('traps',[9,83,-12],[59,122,-18],14,12,-1);
 b('clavicle',[6,118,25],[64,119,10],4,4);
 m('shoulders',[55,115,0],[79,177,0],23,25,0);
 m('chest',[9,130,26],[60,173,17],25,16,1);
 m('middle back',[10,128,-25],[56,183,-22],23,13,-1);
 m('lats',[53,169,-20],[23,266,-22],22,16,-1);
 m('lower back',[13,198,-29],[18,305,-25],13,10,-1);
 for(let i=0;i<4;i++)m('abdominals',[11,188+i*25,26],[14,216+i*25,26],12,9,1);
 m('abdominals',[44,203,13],[35,301,13],16,15,1);
 shell('upper arm',[77,158,0],[91,258,0],21,21);b('humerus',[77,159,0],[91,254,0],6,6);
 m('biceps',[76,164,15],[90,244,13],15,12,1);m('triceps',[78,165,-13],[91,246,-13],17,13,-1);
 shell('forearm',[92,248,0],[115,351,1],18,18);
 b('radius',[88,251,4],[111,348,4],4,4);b('ulna',[98,252,-4],[118,348,-4],4,4);
 m('forearms',[95,252,10],[113,350,9],14,12,1);m('forearms',[96,252,-10],[114,350,-9],14,12,-1);
 shell('palm',[116,348,1],[121,380,3],11,8);b('wrist',[116,347,0],[120,365,0],5,5);
 for(let i=0;i<4;i++){let x=114+i*5,y=375+(i===1?3:0);shell('finger',[x,y,3],[x+2,y+22-i*2,4],2.6,3);b('finger',[x,y,3],[x+2,y+19-i*2,4],1.1,1.4)}
 shell('thumb',[111,363,6],[105,384,9],3.7,4);
 b('ilium',[15,296,0],[48,335,0],15,11);b('pubis',[6,344,12],[29,358,12],7,6);
 m('glutes',[21,301,-22],[43,358,-22],26,18,-1);
 m('abductors',[49,308,0],[49,391,0],18,19);
 shell('thigh',[37,338,0],[32,491,0],29,30);
 b('femur',[36,347,0],[32,485,0],8,8);
 m('quadriceps',[39,342,19],[33,480,15],23,19,1);
 m('quadriceps',[19,362,15],[21,464,17],13,13,1);
 m('adductors',[12,350,0],[17,443,0],13,15);
 m('hamstrings',[37,350,-19],[32,483,-17],24,17,-1);
 b('patella',[32,477,15],[32,501,15],10,8);
 shell('lower leg',[32,490,0],[34,654,0],19,20);b('tibia',[31,493,2],[33,653,2],6,7);b('fibula',[43,500,-1],[40,645,-1],3,4);
 m('calves',[32,494,-12],[35,622,-10],19,17,-1);m('calves',[28,501,9],[30,627,6],13,10,1);
 shell('foot',[34,646,0],[36,677,19],15,19);b('ankle',[34,646,0],[35,669,10],7,8);
 for(let i=0;i<5;i++){const x=24+i*6;shell('toe',[x,668,22],[x,681,34-i*2],3.4,5);b('toe',[x,669,20],[x,680,31-i*2],1.6,2)}
}
// Rib arcs are actual 3D curves; both front and back use the same skeleton.
const ribs=[];
for(let i=0;i<11;i++)for(const s of [-1,1]){
 const y=123+i*10,w=18+47*Math.sin((i+1)/12*Math.PI*.83);
 const points=Array.from({length:23},(_,j)=>{const a=j/22*Math.PI;return [s*w*Math.sin(a),y+15*Math.sin(a)+5*j/22,-29*Math.cos(a)]});
 ribs.push(points)
}
const bonesLines=[...ribs];
function profilePoint(v,model){const p=profiles[model],y=v[1],blend=(a,b,t)=>a+(b-a)*t,shoulder=clamp(1-Math.abs(y-150)/150,0,1),hip=clamp(1-Math.abs(y-340)/110,0,1),waist=clamp(1-Math.abs(y-255)/65,0,1),f=1+(p.shoulder-1)*shoulder+(p.hip-1)*hip+(p.waist-1)*waist;return [v[0]*f,y,v[2]*p.depth]}
function geometry(model){return baseBody.map(o=>{const a=profilePoint(o.a,model),b=profilePoint(o.b,model),center=mul(plus(a,b),.5),axis=unit(sub(b,a)),u=unit(cross(axis,[0,0,1])),v=unit(cross(axis,u)),length=Math.hypot(...sub(b,a))/2+2;return {...o,center,axis:mul(axis,length),u:mul(u,o.w*profiles[model].limb),v:mul(v,o.d*profiles[model].depth)}})}
// Projected ellipsoid silhouette from its 3D covariance. Principal axes of
// the projected surface yield a smooth exact conic at every rotation angle.
function project(o,angle){const c=Math.cos(angle),s=Math.sin(angle),rot=p=>[p[0]*c+p[2]*s,p[1],-p[0]*s+p[2]*c],p=rot(o.center),axes=[o.axis,o.u,o.v].map(rot),xx=axes.reduce((n,a)=>n+a[0]*a[0],0),yy=axes.reduce((n,a)=>n+a[1]*a[1],0),xy=axes.reduce((n,a)=>n+a[0]*a[1],0),r=Math.sqrt((xx-yy)**2+4*xy*xy),rx=Math.sqrt(Math.max(0,(xx+yy+r)/2)),ry=Math.sqrt(Math.max(0,(xx+yy-r)/2)),theta=Math.atan2(2*xy,xx-yy)/2;return {x:p[0],y:p[1],z:p[2],rx,ry,theta,depth:Math.sqrt(axes.reduce((n,a)=>n+a[2]*a[2],0))}}
const f=n=>Number(n.toFixed(2));
// Twenty deterministic profile-refinement passes, using the visible reference
// silhouette. The y-dependent width corrections are applied in 3D, not to a
// flattened screenshot. The reported score is profile agreement, not identity.
function rawWidths(g){const shapes=g.map(o=>project(o,0));return REFERENCE_PROFILE.map(([y])=>{const at=8+y*673;let min=Infinity,max=-Infinity;for(const p of shapes){const c=Math.cos(p.theta),s=Math.sin(p.theta),xx=p.rx*p.rx*c*c+p.ry*p.ry*s*s,yy=p.rx*p.rx*s*s+p.ry*p.ry*c*c,xy=(p.rx*p.rx-p.ry*p.ry)*c*s,dy=at-p.y;if(dy*dy>yy||yy<=0)continue;const mid=p.x+xy/yy*dy,x=Math.sqrt(Math.max(0,(xx-xy*xy/yy)*(1-dy*dy/yy)));min=Math.min(min,mid-x);max=Math.max(max,mid+x)}return Number.isFinite(min)?(max-min)/673:0})}
function scaleGeometry(g,factors){const widthAt=y=>{const t=(y-8)/673;let i=REFERENCE_PROFILE.findIndex(r=>r[0]>=t);if(i<=0)return factors[i===0?0:factors.length-1];const a=REFERENCE_PROFILE[i-1][0],b=REFERENCE_PROFILE[i][0];return factors[i-1]+(factors[i]-factors[i-1])*clamp((t-a)/(b-a),0,1)};return g.map(o=>{const k=widthAt(o.center[1]);return {...o,center:[o.center[0]*k,o.center[1],o.center[2]],axis:[o.axis[0]*k,o.axis[1],o.axis[2]],u:[o.u[0]*k,o.u[1],o.u[2]],v:[o.v[0]*k,o.v[1],o.v[2]]}})}
const agreement=widths=>100*Math.max(0,1-widths.reduce((n,x,i)=>n+Math.abs(x-REFERENCE_PROFILE[i][1])/REFERENCE_PROFILE[i][1],0)/widths.length);
let calibration;
export function fitAnatomyProfile(){if(calibration)return calibration;const base=geometry('androgynous'),initial=rawWidths(base);let factors=initial.map(()=>1),widths=initial,score=agreement(widths);const history=[];for(let pass=0;pass<20;pass++){const step=.14*Math.pow(.88,pass);for(let i=0;i<factors.length;i++){for(const sign of [-1,1]){const candidate=factors.slice();candidate[i]=clamp(candidate[i]+sign*step,.65,1.35);const measured=rawWidths(scaleGeometry(base,candidate)),next=agreement(measured);if(next>score){factors=candidate;widths=measured;score=next}}}history.push(score)}calibration={factors,history,profileAgreement:score,initialAgreement:agreement(initial),measuredWidths:widths};return calibration}
const cached=new Map();
function fitted(model){if(cached.has(model))return cached.get(model);const out=scaleGeometry(geometry(model),fitAnatomyProfile().factors);cached.set(model,out);return out}
export function anatomyMap(selected={},model='androgynous',rotation=0){
 model=normalizeAnatomyModel(model);rotation=Number.isFinite(rotation)?rotation:0;
 const g=fitted(model);
 const body=(offset,angle,view)=>{
  const cos=Math.cos(angle),sin=Math.sin(angle),shapes=g.map(o=>({o,p:project(o,angle)})).sort((a,b)=>a.p.z-b.p.z);
  const ellipse=(p,cls,attrs='')=>'<ellipse class="'+cls+'" '+attrs+' cx="'+f(p.x)+'" cy="'+f(p.y)+'" rx="'+f(p.rx)+'" ry="'+f(p.ry)+'" transform="rotate('+f(p.theta/rad)+' '+f(p.x)+' '+f(p.y)+')"/>';
  const curve=ps=>'<polyline class="xray-rib" points="'+ps.map(v=>{const p=profilePoint(v,model);return f(p[0]*cos+p[2]*sin)+','+f(p[1])}).join(' ')+'"/>';
  const shell=shapes.filter(({o})=>o.kind==='body').map(({p})=>ellipse(p,'xray-shell')).join('');
  const bones=shapes.filter(({o})=>o.kind==='bone').map(({p})=>ellipse(p,'xray-bone')).join('')+bonesLines.map(curve).join('');
  const muscles=shapes.filter(({o})=>o.kind==='muscle'&&(!o.facing||o.facing*cos>-.22)).map(({o,p})=>{
   const id=o.name+'|'+o.side,state=selected[id]||selected[o.name]||'',attrs='data-muscle="'+o.name+'" data-muscle-id="'+id+'" data-muscle-side="'+o.side+'" data-muscle-group="'+muscleGroup(o.name)+'" data-anatomy-view="'+view+'" role="button" tabindex="0" aria-label="'+view+' '+name(o.side)+' '+name(o.name)+'" aria-pressed="'+!!state+'"';
   const streaks=[-.46,-.23,0,.23,.46].map(n=>{const x=p.x+Math.sin(p.theta)*p.ry*n,y=p.y-Math.cos(p.theta)*p.ry*n,dx=Math.cos(p.theta)*p.rx*.83,dy=Math.sin(p.theta)*p.rx*.83;return '<path class="xray-fiber" d="M'+f(x-dx)+' '+f(y-dy)+' Q'+f(x+p.ry*.1)+' '+f(y)+' '+f(x+dx)+' '+f(y+dy)+'"/>'}).join('');
   return ellipse(p,'muscle-region '+state,attrs)+streaks;
  }).join('');
  const skull=cos>.35?'<g class="xray-face" transform="translate('+f(8*sin)+' 0)"><ellipse cx="-12" cy="43" rx="8" ry="6"/><ellipse cx="12" cy="43" rx="8" ry="6"/><path d="M0 45l-5 13 10 0ZM-13 71Q0 76 13 71M-11 77h22M-6 69v10M0 69v10M6 69v10"/></g>':'';
  return '<g transform="translate('+offset+' 6)"><ellipse class="anatomy-platform" cx="0" cy="687" rx="80" ry="9"/>'+shell+bones+muscles+skull+'</g>';
 };
 const a=rotation*rad,b=a+Math.PI;
 return '<svg class="fitness-anatomy xray-anatomy" data-model="'+model+'" data-rotation="'+f(rotation)+'" viewBox="0 0 504 722" aria-label="Rotatable 3D anatomical muscle model"><defs><radialGradient id="xray-surface"><stop stop-color="#0a1934" stop-opacity=".16"/><stop offset=".67" stop-color="#214e9a" stop-opacity=".25"/><stop offset="1" stop-color="#90c8ff" stop-opacity=".78"/></radialGradient><radialGradient id="xray-bone"><stop stop-color="#d1efff" stop-opacity=".75"/><stop offset="1" stop-color="#568ed6" stop-opacity=".19"/></radialGradient><radialGradient id="xray-muscle"><stop stop-color="#08142d" stop-opacity=".2"/><stop offset=".76" stop-color="#2f64b0" stop-opacity=".35"/><stop offset="1" stop-color="#a3d6ff" stop-opacity=".75"/></radialGradient></defs>'+body(126,a,'Front')+body(378,b,'Back')+'<text x="126" y="715" text-anchor="middle">'+(Math.abs(rotation%360)<.1?'FRONT':Math.round((rotation%360+360)%360)+'°')+'</text><text x="378" y="715" text-anchor="middle">'+(Math.abs(rotation%360)<.1?'BACK':Math.round(((rotation+180)%360+360)%360)+'°')+'</text></svg>'
}
