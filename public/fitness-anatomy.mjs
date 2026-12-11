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
 'Arms':['biceps','triceps','forearms'],'Core':['abdominals'],'Glutes':['glutes'],
 'Legs':['quadriceps','hamstrings','abductors','adductors'],'Calves':['calves'],'Neck':['neck']
});
const sideNames=['left','right'];
export const muscleGroup=muscle=>Object.keys(ANATOMY_GROUPS).find(g=>ANATOMY_GROUPS[g].includes(muscle))||muscle;
export function muscleSide(view,mirror){return (view==='Front'?!mirror:mirror)?'right':'left'}
export function anatomySelectionKeys(muscle,side,scope='pairs'){
 if(!sideNames.includes(side)||!Object.values(ANATOMY_GROUPS).flat().includes(muscle))return [];
 if(scope==='singles')return [muscle+'|'+side];
 const muscles=scope==='groups'?ANATOMY_GROUPS[muscleGroup(muscle)]||[muscle]:[muscle];
 return muscles.flatMap(m=>sideNames.map(s=>m+'|'+s));
}
// Source catalog records muscle groups, not anatomical laterality. Never assume
// unilateral source exercises spare the other side. Avoid and Light take priority.
export function projectAnatomySelection(selection={}){
 const result={},priority={target:1,light:2,avoid:3};
 for(const [id,mode] of Object.entries(selection)){
  const muscle=id.split('|')[0];
  if(!Object.values(ANATOMY_GROUPS).flat().includes(muscle)||!priority[mode])continue;
  if(!result[muscle]||priority[mode]>priority[result[muscle]])result[muscle]=mode;
 }
 return result;
}
export function applyAnatomySelection(selection,keys,mode,{paint=false}={}){
 const next={...selection},clear=!paint&&keys.every(k=>next[k]===mode);
 for(const k of keys){if(clear)delete next[k];else next[k]=mode}
 return next;
}

export function anatomyMap(selected={}){
 const body=(regions,offset,view)=>'<g transform="translate('+offset+' 0)"><ellipse class="anatomy-platform" cx="124" cy="687" rx="83" ry="13"/><ellipse class="anatomy-platform inner" cx="124" cy="687" rx="57" ry="7"/><path class="anatomy-neutral" d="'+outline+'"/>'+[false,true].map(mirror=>'<g '+(mirror?'transform="translate(248 0) scale(-1 1)"':'')+'>'+regions.map(([k,d],i)=>{const side=muscleSide(view,mirror),id=k+'|'+side,state=selected[id]||selected[k]||'',first=regions.findIndex(([m])=>m===k)===i;return '<path d="'+d+'" class="muscle-region '+state+'" data-muscle="'+k+'" data-muscle-id="'+id+'" data-muscle-side="'+side+'" data-muscle-group="'+muscleGroup(k)+'" data-anatomy-view="'+view+'" role="button" tabindex="'+(first?'0':'-1')+'" aria-label="'+view+' '+name(side)+' '+name(k)+'" aria-pressed="'+!!state+'"></path>'}).join('')+[hand,foot,knee,shin].map(d=>'<path class="anatomy-neutral" d="'+d+'"/>').join('')+'</g>').join('')+'</g>';
 return '<svg class="fitness-anatomy" viewBox="0 0 504 722" aria-label="Interactive front and back muscle map"><defs><linearGradient id="anatomy-line" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9cf8ff"/><stop offset=".45" stop-color="#66bbff"/><stop offset="1" stop-color="#b0a2ff"/></linearGradient><radialGradient id="anatomy-mist"><stop stop-color="#79d8f5" stop-opacity=".22"/><stop offset="1" stop-color="#7264ff" stop-opacity="0"/></radialGradient></defs><ellipse class="anatomy-aura" cx="124" cy="340" rx="124" ry="340" fill="url(#anatomy-mist)"/><ellipse class="anatomy-aura" cx="380" cy="340" rx="124" ry="340" fill="url(#anatomy-mist)"/>'+body(front,0,'Front')+body(back,256,'Back')+'<text x="124" y="715" text-anchor="middle">FRONT</text><text x="380" y="715" text-anchor="middle">BACK</text></svg>'
}
