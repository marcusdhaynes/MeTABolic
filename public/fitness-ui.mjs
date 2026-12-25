import {exerciseScores,cleanSelections} from './exercise-score.mjs';
import {CORE_FAMILIES,facetOptions,filterMovement,filterPictogram,equipmentPictogram} from './fitness-facets.mjs';
import {MUSCLES,filterExercises,equipmentNotes,lowDemand,movementTags,EQUIPMENT_TOGGLES,equipmentToggleKey,equipmentName,documentedDifferences,legacyFamilyName,familyName} from './fitness-search.mjs';
import {anatomyMap,anatomySelectionKeys,applyAnatomySelection,projectAnatomySelection,muscleGroup} from './fitness-anatomy.mjs';
import {loadExerciseCatalog} from './catalog.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=s=>String(s??'Not recorded').replace(/\b\w/g,c=>c.toUpperCase());
const imageBase='https://raw.githubusercontent.com/yuhonas/free-exercise-db/1932bd844ae839ec2d9bcdc95be43f49636ee0d4/exercises/';
const img=e=>{const p=e?.images?.[0];return typeof p==='string'&&/^[\w .()'&+,-]+\/\d+\.jpg$/i.test(p)?'<img loading="lazy" decoding="async" alt="'+esc(e.name)+'" src="'+imageBase+p.split('/').map(encodeURIComponent).join('/')+'">':'<span class="fitness-photo-empty">No source image</span>'};
export function createFitness({exerciseIds=()=>[],toggleExercise=()=>false,importExercises=()=>{},getSelections=()=>({}),saveSelections=()=>{},getExerciseNote=()=>'',saveExerciseNote=()=>false,noteOwner=()=>null}={}){
 const categoryOrder=['Upper body','Lower body','Trunk & stability','Power & athletic','Locomotion & cardio','Mobility & combined'];
 const collapsedGroups=new Set(categoryOrder);
 const resetCategories=()=>{collapsedGroups.clear();categoryOrder.forEach(g=>collapsedGroups.add(g))};
 let mode='target',scope='pairs',sideSelected=cleanSelections(getSelections()),selected=projectAnatomySelection(sideSelected),opts={sort:'name',dir:'asc',q:'',match:'any'},view='table',items=[],loaded=false,pending=null,limit=24,open=new Set(),openDeviations=new Set(),openVariants=new Set(),activeFamily='',tag='',savedOnly=false,splitAnatomy=true;let saved=exerciseIds();
 let movementFilters={},anatomyRotation=0,anatomyModel='androgynous';
 function modelSettings(){return '<p class="muted"><a href="anatomy-licenses.txt" target="_blank" rel="noopener">Anatomy asset credits</a>.</p>'}
 // Packaged builds must never present a different anatomical figure as a substitute.
 // The SVG remains available only for unbundled development environments.
 const approvedOnly=/^[a-f0-9]{12,64}$/i.test(document.querySelector('meta[name="metabolic-build"]')?.content||'');
 let meshView=null,meshHost=null,meshModel='',meshToken=0,meshImport=null;
 const meshSelections=()=>Object.fromEntries(Object.entries(sideSelected).map(([k,v])=>[k,v==='eliminate'?'avoid':v]));
 function syncMesh(){if(meshView)meshView.setSelection(meshSelections(),[...keysFor(hoveredMuscle)],mode==='eliminate'?'avoid':mode)}
 async function mountMesh(){const map=root()?.querySelector('#fitness-map');if(!map||meshHost===map)return;
  if(meshView){anatomyRotation=meshView.getRotation();meshView.dispose();meshView=null}
  meshHost=map;meshModel=anatomyModel;const token=++meshToken;map.dataset.meshStatus='loading';
  try{meshImport??=import('./anatomy-engine.mjs');const engine=await meshImport;if(token!==meshToken||!map.isConnected)return;
   const v=await engine.createAnatomyView(map,{model:anatomyModel,rotation:anatomyRotation,onSelect(hit){const keys=anatomySelectionKeys(hit.muscle,hit.side,scope);if(keys.length){sideSelected=applyAnatomySelection(sideSelected,keys,mode);refreshMap()}},onHover(hit){if(meshView)meshView.setSelection(meshSelections(),hit?anatomySelectionKeys(hit.muscle,hit.side,scope):[],mode==='eliminate'?'avoid':mode)}});
   if(token!==meshToken||!map.isConnected){v?.dispose();return}if(!v)throw Error('Mesh unavailable');meshView=v;meshModel=anatomyModel;v.setModel(anatomyModel);map.dataset.meshStatus='ready';syncMesh()
  }catch(e){if(token===meshToken&&map.isConnected){map.dataset.meshStatus='unavailable';map.dataset.meshError=String(e?.message||e);map.title=approvedOnly?'Original 3D anatomy could not load. Retry without changing your data.':'Detailed anatomy unavailable; simplified selection map retained.';
   if(approvedOnly){const notice=document.createElement('div');notice.className='approved-anatomy-retry';notice.setAttribute('role','status');const message=document.createElement('span');message.textContent='Original 3D Anatomy Unavailable';const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=()=>location.reload();notice.append(message,retry);map.querySelector('.approved-anatomy-retry')?.remove();map.append(notice)}}}
 }
 function redrawAnatomy(){const map=root()?.querySelector('#fitness-map');if(!map)return;if(meshView&&meshHost===map){meshModel=anatomyModel;meshView.setModel(anatomyModel);return}if(!approvedOnly){map.innerHTML=anatomyMap(sideSelected,anatomyModel,anatomyRotation);previewMuscle(null)}mountMesh()}



 const facetFields=[['equipment','Equipment'],['position','Position'],['angle','Angle'],['direction','Direction'],['placement','Placement'],['grip','Grip'],['stance','Stance'],['category','Training Type']].map(([key,label])=>({key,label}));
 const primaryFields=[...facetFields.slice(0,2),{key:'advanced',label:'Advanced'}],advancedFields=facetFields.slice(2);
 const fieldKeys=facetFields.map(f=>f.key).filter(k=>k!=='equipment').concat('gripWidth');
 const familyGroup=name=>CORE_FAMILIES.find(f=>f.name===name)?.group||'Needs review';
 const root=()=>document.getElementById('fitness-discovery');
 const controls=[],extras=[];
 const values=k=>['primary','secondary','support'].includes(k)?[['','Any'],...MUSCLES.map(m=>[m,title(m)])]:k==='demand'?[['','Any'],['low','Low-demand candidates']]:k==='match'?[['any','Any target'],['all','All targets']]:[['','Any'],...[...new Set(items.map(x=>x[k]).filter(Boolean))].sort().map(v=>[v,title(v)])];
 const options=k=>values(k).map(([v,t])=>'<option value="'+esc(v)+'" '+((opts[k]||'')===v?'selected':'')+'>'+esc(t)+'</option>').join('');
 function selectionHTML(){return MUSCLES.filter(m=>selected[m]).map(m=>'<button type="button" data-fit="remove" data-value="'+m+'" class="fit-chip '+selected[m]+'">'+title(m)+' ×</button>').join('')||'<small>Choose a region on either figure.</small>'}
 let disabledEquipment=new Set();try{const stored=JSON.parse(localStorage.getItem('metabolic-fitness-equipment')||'[]');if(Array.isArray(stored))disabledEquipment=new Set(stored.filter(k=>EQUIPMENT_TOGGLES.some(([id])=>id===k)))}catch{}
 const persistEquipment=()=>{try{localStorage.setItem('metabolic-fitness-equipment',JSON.stringify([...disabledEquipment]))}catch{}};
 function refreshEquipment(){root()?.querySelectorAll('[data-fit=equipment-toggle]').forEach(b=>b.setAttribute('aria-pressed',String(!disabledEquipment.has(b.dataset.value))))}
 const symbols={figure:'<circle cx="12" cy="4" r="2.2"/><path d="M7 9l5-2 5 2 2 6m-14 0 2-6m5-2v8m0 0-3 6m3-6 3 6"/>','figure-female':'<circle cx="12" cy="4" r="2.2"/><path d="M7 10l5-3 5 3 2 5m-14 0 2-5m3-1-2 8h8l-2-8m-3 8v4m2-4v4"/>',fitness:'<path d="M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 8-8"/>',light:'<path d="M4 20 17 7M8 16C5 6 19 4 21 3c-1 9-5 16-13 13Z"/>',avoid:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',book:'<path d="M6 3h12v18l-6-4-6 4Z"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',table:'<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18"/>',chart:'<path d="M3 20V4m0 16h18M5 14l5-5 4 3 6-8"/>',plus:'<path d="M12 5v14M5 12h14"/>',star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z"/>',rotateleft:'<path d="M3 11a9 9 0 1 1 3 7M3 4v7h7"/>',rotateright:'<path d="M21 11a9 9 0 1 0-3 7m3-14v7h-7"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".75" fill="currentColor" stroke="none"/>',reset:'<path d="M4 12a8 8 0 1 0 3-6M4 4v7h7"/>',expand:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',contract:'<path d="M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6"/>',sliders:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',body:'<circle cx="12" cy="4" r="2"/><path d="m8 21 2-9-4 2-2-6m12 13-2-9 4 2 2-6M8 9h8M12 7v8"/>'};
 const glyph=k=>'<svg class="fit-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(symbols[k]||symbols.fitness)+'</svg>';
 const filterHTML=([k,t])=>'<label><span>'+glyph(k==='equipment'?'fitness':k==='primary'?'target':k==='secondary'?'layers':'sliders')+esc(t)+'</span><select data-fit-filter="'+k+'" aria-label="'+esc(t)+'">'+options(k)+'</select></label>';
 const sortOptions=[['relevance','Relevance'],['name','Exercise family'],['equipment','Equipment'],['category','Category'],['level','Difficulty'],['variants','Variants'],['primary','Primary muscles'],['secondary','Secondary muscles'],['support','Support muscles']];
 function panel(){sideSelected=cleanSelections(getSelections());selected=projectAnatomySelection(sideSelected);return '<section id="fitness-discovery" class="fitness-discovery aurora-glass"><div id="fitness-exercises" class="fit-query-panel"><div class="fit-map-panel'+(splitAnatomy?' fit-split':'')+'"><div id="fitness-map"'+(approvedOnly?' data-approved-anatomy="true"':'')+'>'+(approvedOnly?'':anatomyMap(sideSelected,anatomyModel,anatomyRotation))+'</div><button type="button" class="fit-layout-toggle fit-map-maximize" data-fit="layout-toggle" aria-controls="fitness-map fit-anatomy-sidebar" aria-pressed="'+splitAnatomy+'" aria-label="'+(splitAnatomy?'Maximize anatomy':'Minimize anatomy')+'" title="'+(splitAnatomy?'Maximize anatomy':'Minimize anatomy')+'">'+glyph(splitAnatomy?'expand':'contract')+'</button><div id="fit-anatomy-sidebar" class="fit-anatomy-sidebar"><div class="fit-compact-nav fit-top-actions" role="group" aria-label="Exercise workspace actions"><form id="exercise" class="fit-searchform"><input name="q" aria-label="Search exercises" maxlength="150" placeholder="Search…" value="'+esc(opts.q)+'"><button type="submit" aria-label="Search">'+glyph('search')+'</button></form><button type="button" data-fit="clear" aria-label="Reset muscle map and filters" title="Reset exercise workspace">'+glyph('reset')+'</button><button type="button" data-fit="info" aria-label="Exercise instructions and scoring guide" title="Exercise instructions and scoring guide" aria-haspopup="dialog">'+glyph('info')+'</button></div><div class="fit-anatomy-controls"><div class="fit-scope-pill fit-horizontal-pill" role="group" aria-label="Muscle selection scope">'+['groups','pairs','singles'].map(k=>'<button type="button" data-fit="scope" data-value="'+k+'" aria-label="'+title(k)+'" title="'+(k==='groups'?'Select a training region: chest, back, shoulders, arms, core, legs and hips, or neck':k==='pairs'?'Select matching muscles on both sides':'Select a muscle on one side')+'" aria-pressed="'+(scope===k)+'">'+title(k)+'</button>').join('')+'</div><div class="fit-mode-pill fit-horizontal-pill" role="group" aria-label="Muscle targeting mode">'+['target','light',mode==='eliminate'?'eliminate':'avoid'].map(k=>'<button type="button" class="fit-target-segment '+k+'" data-fit="mode" data-value="'+k+'" aria-label="'+title(k)+'" aria-pressed="'+(mode===k)+'">'+title(k)+'</button>').join('')+'</div>'+toolbarHTML()+'</div><div class="fit-integrated-results"><span id="fit-count" class="sr-only">Local exercise library</span><div id="exerciseResults" aria-live="polite"></div><small class="sr-only">Free Exercise DB. Muscle selections use documented groups, not left or right involvement.</small></div></div></div></div></section>'}

 const roles=['primary','secondary','support'];
 const devKey=(g,d)=>JSON.stringify([g.name,d.name]);
 const roleLabel={primary:'Primary',secondary:'Secondary',support:'Support'};
 const roleText=(x,role)=>x.roles[role]===null?'Not recorded':x.roles[role].join(', ')||'None listed';
 const roleCount=(x,role)=>x.roles[role]?.length??'—';
 function refreshSaved(){saved=exerciseIds();result()}

 function toggleSavedOnly(){savedOnly=!savedOnly;tag='';if(savedOnly){for(const g of currentMatrix()){collapsedGroups.delete(familyGroup(g.name));open.add(g.name)}}refreshTags();result()}
 function showExerciseGuide(trigger){
  closeMenu();const d=document.createElement('dialog');d.className='planner-dialog fit-guide';d.setAttribute('aria-labelledby','fit-guide-title');
  const levels=['Very Low','Low','Moderate','Good','Very Good','Excellent','Exceptional'];
  const colors=['#ac535b','#bd7640','#a98b35','#7c9448','#568a55','#36866d','#217d65'];
  const examples=[
   {name:'Barbell Squat',category:'strength',mechanic:'compound',level:'beginner',equipment:'barbell',primaryMuscles:['quadriceps'],secondaryMuscles:['calves','glutes','hamstrings','lower back']},
   {name:'Clean and Jerk',category:'olympic weightlifting',mechanic:'compound',level:'expert',equipment:'barbell',primaryMuscles:['shoulders'],secondaryMuscles:['abdominals','glutes','hamstrings','lower back','quadriceps','traps','triceps']},
   {name:'Barbell Curl',category:'strength',mechanic:'isolation',level:'beginner',equipment:'barbell',primaryMuscles:['biceps'],secondaryMuscles:['forearms']}
  ];
  const meter=(label,v)=>'<div class="fit-guide-meter"><span>'+label+'</span><span class="fit-guide-track"><i style="width:'+v*10+'%"></i></span><b>'+v+'/10</b></div>';
  d.innerHTML='<div class="planner-dialog-head"><h2 id="fit-guide-title">Exercise Guide</h2><button type="button" data-guide-close aria-label="Close exercise guide">×</button></div>'+
   '<section><h3>Find Your Exercise</h3><div class="fit-guide-steps"><div>'+glyph('search')+'<span><b>Search &amp; Filter</b><small>Search by name or use the equipment and movement filters.</small></span></div><div>'+glyph('target')+'<span><b>Select Muscles</b><small>Target primary muscles, choose Light for secondary work, or Avoid unwanted involvement. Hold Avoid for Eliminate; Reset keeps permanent exclusions.</small></span></div><div>'+glyph('star')+'<span><b>Build A Workout</b><small>Tap a result for its card. Star individual exercises to add them to your workout pool.</small></span></div></div></section>'+
   '<section><h3>Overall Exercise Score · 1–7</h3><div class="fit-guide-scale" aria-label="Seven rating levels">'+levels.map((v,i)=>'<div><b style="--guide-color:'+colors[i]+'">'+(i+1)+'</b><small>'+v+'</small></div>').join('')+'</div><p class="fit-guide-emphasis"><strong>Few exercises are inherently “bad.”</strong> A low score does not mean an exercise is worthless. It means it achieves less under these particular metrics. A targeted isolation, mobility or cardio exercise may be excellent for its own purpose.</p></section>'+
   '<section><h3>What Changes The Score?</h3><div class="fit-guide-factors"><div><b>+ Primary Muscles</b><small>Effectiveness and number of directly trained muscles.</small></div><div><b>+ Secondary Muscles</b><small>Effectiveness and number of indirectly trained muscles, with diminishing returns.</small></div><div><b>− Technical Difficulty</b><small>More skill and coordination can reduce the score.</small></div><div><b>− Physical Demand</b><small>Excessive combined difficulty and demand reduce the score more. Normal exertion is not a bad thing.</small></div></div><p>Estimated resistance stimulus and loading progression also influence the result. The rating is an estimate, not measured activation, fatigue, injury risk or a personalized training recommendation.</p></section>'+
   '<section><h3>Compare Three Exercises</h3><div class="fit-guide-examples">'+examples.map(x=>{const r=exerciseScores(x);return '<article><div class="fit-guide-example-head"><b>'+esc(x.name)+'</b>'+scoreBubble(r.overall)+'</div><div class="fit-guide-targets"><span>Primary <b>'+r.primary.length+'</b></span><span>Secondary <b>'+r.secondary.length+'</b></span></div>'+meter('Primary Effectiveness',r.primary[0].score)+meter('Secondary Effectiveness',r.secondary[0].score)+meter('Difficulty',r.difficulty)+meter('Demand',r.demand)+'</article>'}).join('')+'</div><p>Muscle effectiveness, difficulty and demand use separate 10-point scales. Overall usefulness uses 1–7. Workout Fit measures coverage of the selected workout goals.</p></section>'+
   '<div class="fit-guide-actions"><button type="button" data-guide-saved>'+ (savedOnly?'Show All Exercises':'Show Saved Exercises Only')+'</button><button type="button" class="primary" data-guide-close>Done</button></div>';
  document.body.append(d);d.querySelectorAll('[data-guide-close]').forEach(b=>b.onclick=()=>d.close());d.querySelector('[data-guide-saved]').onclick=()=>{toggleSavedOnly();d.close()};
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}});
  d.onclose=()=>{d.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true})};d.showModal();
 }
 function starExercise(x){toggleExercise(x);refreshSaved()}
 document.addEventListener('metabolic:exercise-pool-changed',refreshSaved);
 function openExercise(raw){
  const x=items.find(e=>String(e.id)===String(raw.id))||raw;
  const muscles={primary:Array.isArray(x.primaryMuscles)?x.primaryMuscles:[],secondary:Array.isArray(x.secondaryMuscles)?x.secondaryMuscles:[],support:Array.isArray(x.supportMuscles)?x.supportMuscles:null};
  const sourceRoles=x.roles||muscles,ratings=exerciseScores(x),notes=equipmentNotes(x),modal=document.createElement('dialog');modal.className='exercise-detail-card exercise-tcg-legend tcg-collector';modal.dataset.trainingType=ratings.types.includes('Cardio')?'cardio':ratings.types.includes('Stretch')?'mobility':String(x.category||'strength').toLowerCase();modal.setAttribute('aria-label',x.name);const owner=noteOwner();
  const pictures=(x.images||[]).filter(p=>typeof p==='string'&&/^[\w .()'&+,-]+\/\d+\.jpg$/.test(p)).slice(0,4);
  const art=pictures.length?'<div class="exercise-detail-art">'+pictures.map((p,i)=>'<figure><img src="'+imageBase+p.split('/').map(encodeURIComponent).join('/')+'" alt="'+esc(x.name)+' — position '+(i+1)+'"><figcaption>Position '+(i+1)+'</figcaption></figure>').join('')+'</div>':'<div class="exercise-detail-art no-art">'+glyph('fitness')+'<span>No Source Image</span></div>';
  const ratingPanel=(label,rows)=>'<section class="legend-target-panel role-'+label.toLowerCase()+'"><div class="legend-target-head"><h3>'+label+' Targets</h3><b>'+rows.length+'</b></div>'+ (rows.length?rows.map(r=>'<div class="legend-target"><span>'+esc(title(r.muscle))+'</span><span class="legend-meter"><i style="width:'+(r.score*10)+'%"></i></span><strong>'+r.score+'<small>/10</small></strong></div>').join(''):'<small>None recorded</small>')+'</section>';
  modal.innerHTML='<div class="exercise-detail-heading"><span class="exercise-detail-kicker">MeTABolic · Exercise Series</span><div class="exercise-detail-actions"><button type="button" data-card-star aria-label="Add to workout pool">☆</button><button type="button" data-card-close aria-label="Close exercise card">×</button></div><h2 tabindex="0" title="'+esc(x.name)+'" aria-label="'+esc(x.name)+'">'+esc(x.name)+'</h2></div><div class="legend-overall"><span>Overall Exercise Score</span>'+scoreBubble(ratings.overall)+'</div><div class="legend-type-ribbon">'+(ratings.types.length?ratings.types.map(t=>'<span>'+esc(t)+'</span>').join(''):'<span>Unclassified</span>')+'</div>'+art+'<div class="exercise-detail-type">'+[x.equipment,x.category,x.level,x.force,x.mechanic].filter(Boolean).map(v=>'<span>'+esc(title(v))+'</span>').join('')+'</div><div class="tcg-rules-field"><div class="legend-ratings">'+ratingPanel('Primary',ratings.primary)+ratingPanel('Secondary',ratings.secondary)+'</div><p class="legend-evidence">Estimated muscular usefulness (1–7) · Difficulty '+ratings.difficulty+'/10 · Demand '+ratings.demand+'/10 · Target-specific effectiveness may differ · not measured activation, fatigue or a safety rating.</p><div class="exercise-detail-muscles fit-leaf-roles">'+roles.filter(role=>role==='support').map(role=>{const m=sourceRoles[role];return '<div class="fit-leaf-role '+role+'"><span>'+roleLabel[role]+'</span><b>'+(m?.length??'—')+'</b><small>'+esc(m===null||m===undefined?'Not recorded':m.join(', ')||'None listed')+'</small></div>'}).join('')+'</div><section class="exercise-detail-instructions"><h3>How To Perform</h3>'+((x.instructions||[]).length?'<ol>'+(x.instructions||[]).map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol>':'<p class="muted">Instructions not recorded.</p>')+'</section>'+(notes?'<section class="exercise-detail-notes"><h3>Equipment Notes</h3><p><b>Advantages:</b> '+esc(notes[0])+'</p><p><b>Limitations:</b> '+esc(notes[1])+'</p></section>':'')+'<section class="exercise-detail-notes tcg-user-notes"><h3>User Notes</h3><textarea data-user-note aria-label="User Notes" maxlength="4000" rows="3" placeholder="Your cues, adjustments or reminders…">'+esc(getExerciseNote(String(x.id)))+'</textarea><div class="tcg-note-actions"><small data-note-status aria-live="polite"></small><button type="button" data-note-save>Save Notes</button></div></section></div><small class="exercise-detail-source">'+esc([x.source||'Free Exercise DB',x.license].filter(Boolean).join(' · '))+'</small>';
  const star=modal.querySelector('[data-card-star]'),update=()=>{const active=exerciseIds().includes(String(x.id));star.textContent=active?'★':'☆';star.setAttribute('aria-pressed',String(active));star.setAttribute('aria-label',active?'Remove from workout pool':'Add to workout pool');star.title=star.getAttribute('aria-label')};
  document.body.append(modal);update();modal.showModal();const note=modal.querySelector('[data-user-note]'),status=modal.querySelector('[data-note-status]');let savedNote=note.value;const storeNote=()=>{if(noteOwner()!==owner){status.textContent='Account changed — reopen this card.';return}if(saveExerciseNote(String(x.id),note.value)){savedNote=note.value;status.textContent='Saved to your journal'}else status.textContent='Unable to save'};modal.querySelector('[data-note-save]').onclick=storeNote;note.addEventListener('input',()=>{status.textContent='Unsaved changes'});note.addEventListener('change',()=>{if(note.value!==savedNote)storeNote()});
  const fullName=modal.querySelector('.exercise-detail-heading h2');
  // One-line title remains fully readable by swiping, or arrow keys when focused.
  fullName.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();fullName.scrollBy({left:e.key==='ArrowRight'?48:-48})}});
  star.onclick=()=>{starExercise(x);update()};modal.querySelector('[data-card-close]').onclick=()=>modal.close();modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});modal.onclose=()=>{if(noteOwner()===owner&&note.value!==savedNote)storeNote();modal.remove()};
  modal.querySelectorAll('img').forEach(im=>im.addEventListener('error',()=>{const span=document.createElement('span');span.className='fitness-photo-empty';span.textContent='Image unavailable';im.replaceWith(span)},{once:true}));
 }

 // The catalog is immutable for the current session. Accordion and detail interactions
 // reuse its filtered index; only changes to search criteria invalidate the index.
 let matrixCache=null, matrixKey='', baseKey='', baseRows=[], renderedOut=null, renderedHeader='', rowCache=new Map(), renderEpoch=0, mapObserver=null;
 let toolbarKey='';
 function compactMovementGroups(rows){const map=new Map();for(const x of rows){let g=map.get(x.family);if(!g){g={name:x.family,variants:[]};map.set(x.family,g)}g.variants.push(x)}for(const g of map.values())g.variants.sort((a,b)=>(b.relevance||0)-(a.relevance||0)||a.name.localeCompare(b.name));return [...map.values()]}
 function currentMatrix(){
  const baseOpts={...opts,muscles:selected,disabledEquipment:[...disabledEquipment],savedIds:savedOnly?saved:null};
  const nextBaseKey=JSON.stringify([loaded,baseOpts]);
  if(baseKey!==nextBaseKey){baseKey=nextBaseKey;baseRows=loaded?filterExercises(items,baseOpts):[]}
  const key=JSON.stringify([baseKey,movementFilters]);
  if(matrixCache===null||matrixKey!==key){matrixKey=key;matrixCache=loaded?compactMovementGroups(filterMovement(baseRows,movementFilters)):[];renderEpoch++}
  return matrixCache
 }
 const equipmentArt=equipmentPictogram;
 const artCache=new Map();
 const art=(key,value)=>{const k=key+'|'+value;if(!artCache.has(k))artCache.set(k,key==='equipment'&&value==='Barbell'?equipmentArt('barbell'):filterPictogram(key,value));return artCache.get(k)};
 let menuKey='',menuAnchor=null,insideAdvanced=false;
 const advancedArt='<svg class="fit-filter-pictogram" viewBox="0 0 96 64" aria-hidden="true"><g stroke-linecap="round"><path d="M12 15H84M12 32H84M12 49H84" stroke="#253c50" stroke-width="8"/><path d="M12 14H84M12 31H84M12 48H84" stroke="#b8d0df" stroke-width="4"/><g fill="#dcebf4" stroke="#4b647b" stroke-width="2"><rect x="25" y="6" width="14" height="17" rx="5"/><rect x="59" y="23" width="14" height="17" rx="5"/><rect x="39" y="40" width="14" height="17" rx="5"/></g><path d="M29 10V18M63 27V35M43 44V52" stroke="#fff" stroke-width="2"/></g></svg>';
 function toolbarHTML(){
  return '<div class="fit-global-toolbar fit-header-toolbar"><div class="fit-global-filter-scroll" role="group" aria-label="All exercise filters"><div class="fit-global-filter-line">'+primaryFields.map(({key,label})=>'<button type="button" class="fit-facet-trigger" data-fit="facet-menu" data-value="'+key+'" aria-label="'+esc(label)+' filter" aria-haspopup="dialog" aria-expanded="false"><span class="fit-trigger-art"></span><span class="fit-trigger-label">'+esc(label)+'</span></button>').join('')+'</div></div></div>';
 }
 const selectedValues=k=>movementFilters[k]??[];
 const hasFacet=k=>Object.hasOwn(movementFilters,k);
 const allOptions=k=>facetOptions(items,{},k).map(o=>o.value);
 function menuOptions(k){
  const counts=new Map(facetOptions(baseRows,movementFilters,k).map(o=>[o.value,o.count]));
  const values=[...new Set([...allOptions(k),...selectedValues(k)])];
  return [{value:'',count:null},...values.map(value=>({value,count:counts.get(value)||0}))];
 }
 function facetPressed(k,v){return v?selectedValues(k).includes(v):!hasFacet(k)||(allOptions(k).length>0&&allOptions(k).every(x=>selectedValues(k).includes(x)))}
 function applyAll(key,clear=false){
  if(key==='equipment'){disabledEquipment=new Set(clear?EQUIPMENT_TOGGLES.map(([id])=>id):[]);delete movementFilters.equipment;persistEquipment()}
  else if(fieldKeys.includes(key))movementFilters[key]=clear?[]:allOptions(key);
  limit=24;result();
 }
 function renderMenu(){
  const r=root(),menu=r?.querySelector('.fit-facet-popover');if(!menu||!menuKey)return;
  const label=menuKey==='advanced'?'Advanced':facetFields.find(f=>f.key===menuKey)?.label||menuKey;
  const section=(k,name)=>'<div class="fit-menu-section"><div class="fit-menu-caption">'+esc(title(name))+'</div><div class="fit-menu-grid" tabindex="0" aria-label="'+esc(title(name))+' options">'+menuOptions(k).map(({value,count})=>'<button type="button" class="fit-menu-option" data-fit="facet-value" data-value="'+esc(JSON.stringify([k,value]))+'"'+(!value?' data-facet-all="'+k+'" title="Tap: select all · Hold: deselect all"':'')+' aria-pressed="'+facetPressed(k,value)+'"><span class="fit-menu-art">'+art(k,value)+'</span><span class="fit-menu-label">'+esc(value?title(value):'All')+'</span>'+(count===null?'':'<small>'+count+'</small>')+'<span class="fit-menu-check" aria-hidden="true">'+(facetPressed(k,value)?'✓':'')+'</span></button>').join('')+'</div></div>';
  const advanced='<div class="fit-menu-section"><div class="fit-menu-grid fit-advanced-grid" tabindex="0" aria-label="Advanced Filter Categories">'+advancedFields.map(({key,label})=>{const v=selectedValues(key)[0]||'',w=key==='grip'?selectedValues('gripWidth')[0]||'':'';const defaults={angle:'Incline',direction:'Lateral',placement:'Front',grip:'Neutral',stance:'Wide',category:'Strength'};return '<button type="button" class="fit-menu-option fit-advanced-option" data-fit="facet-submenu" data-value="'+key+'" aria-label="'+esc(label)+' filter" aria-haspopup="dialog"><span class="fit-menu-art">'+art(w&&!v?'gripWidth':key,v||w||defaults[key])+'</span><span class="fit-menu-label">'+esc(label)+'</span><span class="fit-advanced-chevron" aria-hidden="true">›</span>'+(hasFacet(key)||(key==='grip'&&hasFacet('gripWidth'))?'<span class="fit-menu-check" aria-hidden="true">✓</span>':'')+'</button>'}).join('')+'</div></div>';
  const equipment='<div class="fit-menu-section"><div class="fit-menu-caption">Available Equipment · Tap to Include or Exclude</div><div class="fit-menu-grid" tabindex="0" aria-label="Available Equipment Options"><button type="button" class="fit-menu-option" data-fit="equipment-all" data-facet-all="equipment" title="Tap: select all · Hold: deselect all" aria-pressed="'+!disabledEquipment.size+'"><span class="fit-menu-art">'+filterPictogram('equipment','')+'</span><span class="fit-menu-label">All Equipment</span><span class="fit-menu-check">'+(!disabledEquipment.size?'✓':'')+'</span></button>'+EQUIPMENT_TOGGLES.map(([id,label])=>'<button type="button" class="fit-menu-option fit-equipment-option" data-fit="equipment-toggle" data-value="'+id+'" aria-label="'+esc(label)+'" aria-pressed="'+!disabledEquipment.has(id)+'"><span class="fit-menu-art">'+equipmentArt(id)+'</span><span class="fit-menu-label">'+esc(title(label))+'</span><span class="fit-menu-check" aria-hidden="true">'+(!disabledEquipment.has(id)?'✓':'')+'</span></button>').join('')+'</div></div>';
  const before=menu.querySelector('.fit-menu-body')?.scrollTop||0,scrolls=[...menu.querySelectorAll('.fit-menu-grid')].map(g=>g.scrollLeft),active=document.activeElement?.closest?.('.fit-menu-option'),focus=active&&menu.contains(active)?[active.dataset.fit,active.dataset.value]:null;
  menu.setAttribute('aria-label',label+' filter');menu.innerHTML='<div class="fit-menu-heading">'+(insideAdvanced&&menuKey!=='advanced'?'<button type="button" data-fit="facet-back" aria-label="Back to Advanced"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>':'')+'<strong>'+esc(label)+'</strong><button type="button" data-fit="facet-close" aria-label="Close filter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div><div class="fit-menu-body">'+(menuKey==='advanced'?advanced:menuKey==='equipment'?equipment:menuKey==='grip'?section('grip','Hand orientation')+section('gripWidth','Hand spacing'):section(menuKey,label))+'</div>';
  menu.querySelector('.fit-menu-body').scrollTop=before;menu.querySelectorAll('.fit-menu-grid').forEach((g,i)=>g.scrollLeft=scrolls[i]||0);
  if(focus){[...menu.querySelectorAll('.fit-menu-option')].find(x=>x.dataset.fit===focus[0]&&x.dataset.value===focus[1])?.focus({preventScroll:true})}
 }
 function positionMenu(){
  if(!menuAnchor?.isConnected)return;
  const menu=root()?.querySelector('.fit-facet-popover');if(!menu)return;
  const rect=menuAnchor.getBoundingClientRect(),columns=Math.max(2,...[...menu.querySelectorAll('.fit-menu-grid')].map(g=>Math.ceil(g.children.length/4))),w=Math.min(660,columns*74+16,window.innerWidth-16),h=Math.min(600,Math.max(100,window.innerHeight-16));
  menu.style.width=w+'px';menu.style.maxHeight=h+'px';
  menu.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-w-8))+'px';
  // Keep the workspace actions and filter rail outside the popover hit area.
  const topActions=root()?.querySelector('.fit-top-actions')?.getBoundingClientRect();
  const rail=menuAnchor.closest('.fit-anatomy-controls')?.getBoundingClientRect();
  const lower=Math.max(rect.bottom,rail?.bottom??rect.bottom)+3,upper=Math.min(rect.top,topActions?.top??rect.top)-3;
  const below=Math.max(0,window.innerHeight-lower-8),above=Math.max(0,upper-8);
  const useBelow=below>=Math.min(h,menu.scrollHeight)||below>=above;
  const available=useBelow?below:above;
  menu.style.maxHeight=Math.min(h,available)+'px';
  const measured=Math.min(h,available,menu.scrollHeight);
  menu.style.top=Math.max(8,useBelow?lower:upper-measured)+'px';
 }
 function closeMenu(restore=false){
  const menu=root()?.querySelector('.fit-facet-popover'),anchor=menuAnchor;
  menuKey='';menuAnchor=null;insideAdvanced=false;anchor?.setAttribute('aria-expanded','false');
  if(menu){if(typeof menu.hidePopover==='function'&&menu.matches(':popover-open'))menu.hidePopover();menu.hidden=true}
  if(restore)anchor?.focus({preventScroll:true});
 }
 function openMenu(button){
  if(menuKey===button.dataset.value){closeMenu(true);return}
  closeMenu();menuAnchor=button;menuKey=button.dataset.value;insideAdvanced=menuKey==='advanced';
  const menu=root()?.querySelector('.fit-facet-popover');if(!menu)return;
  button.setAttribute('aria-expanded','true');menu.hidden=false;renderMenu();
  if(typeof menu.showPopover==='function')menu.showPopover();
  positionMenu();menu.querySelector('.fit-menu-option[aria-pressed=true],.fit-menu-option')?.focus({preventScroll:true})
 }
 function refreshGlobalToolbar(out){
  const key=JSON.stringify([baseKey,movementFilters,[...disabledEquipment]]);
  if(toolbarKey===key)return;
  toolbarKey=key;
  for(const button of out.querySelectorAll('[data-fit=facet-menu]')){
   const k=button.dataset.value,values=selectedValues(k),v=values[0]||'',width=k==='grip'?selectedValues('gripWidth')[0]||'':'';
   if(k==='advanced'){const n=advancedFields.filter(f=>hasFacet(f.key)||(f.key==='grip'&&hasFacet('gripWidth'))).length;button.querySelector('.fit-trigger-label').textContent='Advanced';if(!button.dataset.artKey){button.dataset.artKey='advanced';button.querySelector('.fit-trigger-art').innerHTML=advancedArt}button.classList.toggle('is-active',n>0);button.title=n?'Advanced: '+n+' active filters':'Advanced filters';button.setAttribute('aria-label',n?'Advanced filters, '+n+' active':'Advanced filter');continue}
   const defaultLabel=facetFields.find(f=>f.key===k).label;
   const active=Boolean(hasFacet(k)||(k==='grip'&&hasFacet('gripWidth'))||(k==='equipment'&&disabledEquipment.size));
   const caption=hasFacet(k)?(values.length?values.map(title).join(' · '):'None selected'):[v,width].filter(Boolean).map(title).join(' · ')||(k==='equipment'&&disabledEquipment.size?(12-disabledEquipment.size)+' Enabled':defaultLabel);
   button.querySelector('.fit-trigger-label').textContent=hasFacet(k)?defaultLabel+' ('+values.length+')':defaultLabel;
   const defaultArt={equipment:'Barbell',position:'Standing',angle:'Incline',direction:'Lateral',placement:'Front',grip:'Neutral',stance:'Wide',category:'Strength'};const artKey=(width&&!v?'gripWidth':k)+'|'+(v||width||defaultArt[k]);if(button.dataset.artKey!==artKey){button.dataset.artKey=artKey;button.querySelector('.fit-trigger-art').innerHTML=art(width&&!v?'gripWidth':k,v||width||defaultArt[k])}
   button.classList.toggle('is-active',active);button.title=defaultLabel+': '+(active?caption:'All');
  }

  if(menuKey==='equipment'){refreshEquipment();const all=root()?.querySelector('[data-fit=equipment-all]');if(all){all.setAttribute('aria-pressed',String(!disabledEquipment.size));all.querySelector('.fit-menu-check').textContent=disabledEquipment.size?'':'✓'}root()?.querySelectorAll('.fit-equipment-option').forEach(b=>{b.querySelector('.fit-menu-check').textContent=disabledEquipment.has(b.dataset.value)?'':'✓'})}else if(menuKey){renderMenu();positionMenu()}
 }
 let poolObserver=null,observedPool=null,overlayAnimation=null,overlayParts=[],overlayFrame=0;
 function syncPoolHeight(){
  const r=root(),windowBox=r?.closest('.fitness-search-window'),pool=windowBox?.parentElement.querySelector(':scope > .planner-pool');if(!pool||!windowBox)return;
  const resize=()=>{if(pool.isConnected&&windowBox.isConnected){const h=pool.getBoundingClientRect().height+'px';windowBox.style.setProperty('--fitness-pool-height',h);document.querySelector('.aurora-home .meal-board')?.style.setProperty('--meal-search-height',h)}};
  if(observedPool!==pool){poolObserver?.disconnect();observedPool=pool;if('ResizeObserver' in window){poolObserver=new ResizeObserver(resize);poolObserver.observe(pool)}}
  resize();
 }
 document.addEventListener('fitness:pool-resized',syncPoolHeight);
 function setExpanded(expanded,animate=true){
  const r=root(),panel=r?.querySelector('.fit-map-panel'),button=panel?.querySelector('[data-fit=layout-toggle]');if(!r||!panel||!button)return;
  if(expanded===!splitAnatomy)return;
  // Capture the rendered positions before cancelling a reversed animation.
  // Layout and WebGL backing-store size change once, not on every frame.
  const parts=[panel.querySelector('#fitness-map'),panel.querySelector('.fit-anatomy-sidebar')].filter(Boolean);
  const from=r.getBoundingClientRect(),partFrom=parts.map(el=>el.getBoundingClientRect());
  closeMenu();cancelAnimationFrame(overlayFrame);overlayFrame=0;
  const previous=overlayAnimation;overlayAnimation=null;previous?.cancel();overlayParts.forEach(a=>a.cancel());overlayParts=[];
  const useMotion=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof r.animate==='function';
  r.classList.toggle('fit-layout-animating',useMotion);
  splitAnatomy=!expanded;
  if(!expanded&&typeof r.hidePopover==='function'&&r.matches(':popover-open'))r.hidePopover();
  r.toggleAttribute('data-fitness-expanded',expanded);
  panel.classList.toggle('fit-split',splitAnatomy);
  button.setAttribute('aria-pressed',String(splitAnatomy));
  const label=expanded?'Minimize anatomy':'Maximize anatomy';button.setAttribute('aria-label',label);button.title=label;button.innerHTML=glyph(expanded?'contract':'expand');
  if(expanded){r.setAttribute('role','region');r.setAttribute('aria-label','Expanded fitness search');if(typeof r.showPopover==='function'){r.setAttribute('popover','manual');try{r.showPopover()}catch{r.removeAttribute('popover')}}}
  else{r.removeAttribute('popover');r.removeAttribute('role');r.removeAttribute('aria-label');syncPoolHeight()}
  if(useMotion){
   const to=r.getBoundingClientRect();
   if(from.width&&from.height&&to.width&&to.height){
    const sx=from.width/to.width,sy=from.height/to.height,partTo=parts.map(el=>el.getBoundingClientRect());
    const transform=(x,y,xscale,yscale)=>'translate3d('+x+'px,'+y+'px,0) scale('+xscale+','+yscale+')';
    const frames=start=>[{transform:start,transformOrigin:'top left'},{transform:transform(0,0,1,1),transformOrigin:'top left'}];
    const timing={duration:360,easing:'cubic-bezier(.2,.55,.25,1)',fill:'both'};
    const animation=r.animate(frames(transform(from.left-to.left,from.top-to.top,sx,sy)),timing);
    overlayAnimation=animation;
    // The compact map and sidebar reflow from side-by-side to stacked on
    // phones. Compensate their initial positions for the outer transform
    // so they travel from the actual old geometry instead of jumping.
    overlayParts=parts.flatMap((el,i)=>{
     const f=partFrom[i],t=partTo[i];
     if(!f.width||!f.height||!t.width||!t.height)return [];
     const deltaX=(f.left-from.left)/sx-(t.left-to.left),deltaY=(f.top-from.top)/sy-(t.top-to.top);
     return [el.animate(frames(transform(deltaX,deltaY,f.width/(t.width*sx),f.height/(t.height*sy))),timing)];
    });
    const all=[animation,...overlayParts];
    for(const a of all){a.pause();a.currentTime=0}
    // Let new layout and the one-time renderer resize settle before the
    // compositor clock starts; slow WebViews otherwise skip initial frames.
    overlayFrame=requestAnimationFrame(()=>{overlayFrame=requestAnimationFrame(()=>{
     overlayFrame=0;if(overlayAnimation===animation)for(const a of all)a.play();
    })});
    const finish=()=>{if(overlayAnimation===animation){overlayAnimation=null;overlayParts=[];r.classList.remove('fit-layout-animating');for(const a of all)a.cancel()}};
    animation.onfinish=finish;
   }else r.classList.remove('fit-layout-animating');
  }
  button.focus({preventScroll:true});
 }
 function toggleAnatomyLayout(){setExpanded(splitAnatomy)}
 function beforeRender(){if(!splitAnatomy)setExpanded(false,false);else if(overlayAnimation){cancelAnimationFrame(overlayFrame);overlayFrame=0;const previous=overlayAnimation;overlayAnimation=null;previous.cancel();overlayParts.forEach(a=>a.cancel());overlayParts=[];root()?.classList.remove('fit-layout-animating')}poolObserver?.disconnect();observedPool=null}
 document.addEventListener('pointerdown',e=>{
  const r=root();if(splitAnatomy||!r||e.target.closest?.('dialog[open],.fit-facet-popover'))return;
  const b=r.getBoundingClientRect(),outside=!r.contains(e.target)||e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom;
  if(outside){setExpanded(false);e.preventDefault();e.stopPropagation()}
 },true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!splitAnatomy&&!menuKey&&!document.querySelector('dialog[open]')){e.preventDefault();setExpanded(false)}},true);
 function observeAnatomy(){
  const el=root()?.querySelector('#fitness-map');mapObserver?.disconnect();
  if(!el||!('IntersectionObserver' in window))return;
  mapObserver=new IntersectionObserver(entries=>{for(const entry of entries)entry.target.classList.toggle('fit-map-offscreen',!entry.isIntersecting)},{rootMargin:'40px'});
  mapObserver.observe(el)
 }
 function scoreBubble(score){const value=score===null?'—':String(score);return '<span class="exercise-score-bubble" data-overall-score="'+(score===null?'unknown':value)+'" aria-label="'+(score===null?'Overall score unavailable':'Overall exercise score '+value+' out of 7')+'" title="Estimated usefulness: muscle effectiveness and coverage versus difficulty and demand (1–7)">'+value+'</span>'}
 function result(){
  const r=root(),out=r?.querySelector('#exerciseResults');if(!out)return;
  const priorScroll=out.querySelector('.fit-table-scroll'),oldScroll=priorScroll?.scrollLeft||0,oldTop=priorScroll?.scrollTop||0;
  const previous=document.activeElement?.closest?.('[data-fit]'),focus=previous&&out.contains(previous)?[previous.dataset.fit,previous.dataset.value]:null;
  const sourceGroups=currentMatrix();
  const groups=[...sourceGroups].sort((a,b)=>Math.max(0,...b.variants.map(x=>x.relevance||0))-Math.max(0,...a.variants.map(x=>x.relevance||0))||a.name.localeCompare(b.name));
  const sections=[...categoryOrder,...new Set(groups.map(g=>familyGroup(g.name)).filter(g=>!categoryOrder.includes(g)))];
  r.querySelector('#fit-count').textContent=loaded?groups.length+' core exercises · '+groups.reduce((n,g)=>n+g.variants.length,0)+' matching variants / '+items.length+' catalog exercises':'Local exercise library';
  const familyHTML=g=>{
   const expanded=open.has(g.name);
   const core='<tr class="fit-matrix-core fit-core-row'+(expanded?' is-open':'')+'" data-core="'+esc(g.name)+'"><th scope="row"><button type="button" class="fit-core-open" data-fit="expand" data-value="'+esc(g.name)+'" aria-expanded="'+expanded+'" title="'+esc(g.name)+'"><span class="fit-core-chevron fit-accordion-arrow" aria-hidden="true"></span><span>'+esc(g.name)+'</span></button></th><td class="fit-core-count"><span aria-label="'+g.variants.length+' variants">'+g.variants.length+'</span></td><td></td></tr>';
   if(!expanded)return core;
   const matching=g.variants;
   return core+matching.map(x=>{
    return '<tr class="fit-matrix-leaf fit-filter-result" data-variant="'+esc(x.id)+'"><td colspan="2"><div class="fit-leaf-top"><button type="button" class="fit-leaf-name" data-drag-kind="exercise" data-drag-id="'+esc(x.id)+'" data-search-exercise="'+esc(JSON.stringify(x))+'" draggable="false" data-fit="variant" data-value="'+esc(x.id)+'" aria-haspopup="dialog" title="'+esc(x.name)+'"><span class="fit-accordion-arrow" aria-hidden="true"></span><strong>'+esc(x.name)+'</strong></button>'+scoreBubble((x.ratings||exerciseScores(x)).overall)+'</div></td><td class="fit-star-cell"><button type="button" class="fit-exercise-star" data-fit="save" data-value="'+esc(x.id)+'" aria-label="Save '+esc(x.name)+'" aria-pressed="'+saved.includes(String(x.id))+'">'+(saved.includes(String(x.id))?'★':'☆')+'</button></td></tr>';


   }).join('');
  };
  // Keep the native scrollport, table header, and unaffected row groups alive.
  // This preserves momentum, focus and both scroll offsets when an accordion changes.
  if(renderedOut!==out||!out.querySelector('.fit-matrix')){
   renderedOut=out;renderedHeader='';toolbarKey='';rowCache.clear();
   closeMenu();out.innerHTML='<div class="fit-facet-popover" popover="manual" role="dialog" hidden></div><div class="fit-table-scroll fit-core-scroll" tabindex="0" role="region" aria-label="Core exercise catalogue"><table class="fit-table fit-matrix fit-core-table"><colgroup><col><col class="fit-count-col"><col class="fit-save-col"></colgroup><tbody class="fit-category-body"><tr><td colspan="3"><div class="fit-category-columns"></div></td></tr></tbody></table></div>';
  }
  const port=out.querySelector('.fit-table-scroll'),table=port.querySelector('table');
  const bindImages=el=>el.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{const label=document.createElement('span');label.className='fitness-photo-empty';label.textContent='Image unavailable';img.replaceWith(label)},{once:true}));
  refreshEquipment();refreshGlobalToolbar(r);refreshTags();
  const grid=table.querySelector('.fit-category-columns');
  const wanted=new Set(groups.filter(g=>!collapsedGroups.has(familyGroup(g.name))).map(g=>g.name));
  for(const [name,entry] of rowCache){if(!wanted.has(name)){entry.node.remove();rowCache.delete(name)}}
  for(const [index,group] of sections.entries()){
   const familyRows=groups.filter(g=>familyGroup(g.name)===group),closed=collapsedGroups.has(group);
   let section=[...grid.children].find(el=>el.dataset.category===group);
   if(!section){
    section=document.createElement('section');section.className='fit-movement-group fit-category-card';section.dataset.category=group;
    section.style.gridColumn=String(index%2===0?2:1);section.style.gridRow=String(Math.floor(index/2)+1);
    section.innerHTML='<button type="button" class="fit-category-open" data-fit="category-toggle" data-value="'+esc(group)+'" aria-expanded="false"><span class="fit-accordion-arrow" aria-hidden="true"></span><span class="fit-category-label">'+esc(title(group))+'</span><span class="fit-category-count" aria-label="0 matching exercises">0</span></button><table class="fit-category-table" aria-label="'+esc(title(group))+' movements"><colgroup><col><col class="fit-count-col"><col class="fit-save-col"></colgroup></table>';
    grid.append(section);
   }
   const groupButton=section.querySelector('.fit-category-open'),nested=section.querySelector('.fit-category-table');
   const count=familyRows.reduce((sum,g)=>sum+g.variants.length,0),countEl=groupButton.querySelector('.fit-category-count');countEl.textContent=String(count);countEl.setAttribute('aria-label',count+' matching '+(count===1?'exercise':'exercises'));groupButton.setAttribute('aria-expanded',String(!closed));nested.hidden=closed;section.classList.toggle('is-collapsed',closed);
   if(closed)continue;
   let cursor=nested.querySelector('tbody');
   for(const g of familyRows){
    const expanded=open.has(g.name);
    const signature=JSON.stringify([renderEpoch,expanded,expanded?g.variants.filter(x=>saved.includes(String(x.id))).map(x=>x.id):[],expanded?g.variants.filter(x=>openVariants.has(x.id)).map(x=>x.id):[]]);
    let entry=rowCache.get(g.name);
    if(!entry){entry={node:document.createElement('tbody'),signature:''};rowCache.set(g.name,entry)}
    if(entry.signature!==signature){entry.node.innerHTML=familyHTML(g);entry.signature=signature;bindImages(entry.node)}
    if(entry.node!==cursor)nested.insertBefore(entry.node,cursor);
    cursor=entry.node.nextElementSibling;
   }
  }
  for(const section of [...grid.children])if(!sections.includes(section.dataset.category))section.remove();
  let empty=out.querySelector('.fit-no-results');
  if(!groups.length){if(!empty){empty=document.createElement('div');empty.className='fit-no-results';grid.after(empty)}empty.innerHTML=loaded?'No exercise matches these constraints. Adjust your filters.':'Exercise catalog is unavailable. <button type="button" data-fit="retry">Retry</button>'}else empty?.remove();
  if(port!==priorScroll){port.scrollLeft=oldScroll;port.scrollTop=oldTop}
  if(focus&&!out.contains(document.activeElement)){const buttons=out.querySelectorAll('[data-fit]');for(const button of buttons){if(button.dataset.fit===focus[0]&&button.dataset.value===focus[1]){button.focus({preventScroll:true});break}}}

 }
 async function mount(){if(!root())return;syncPoolHeight();sideSelected=cleanSelections(getSelections());selected=projectAnatomySelection(sideSelected);saved=exerciseIds();observeAnatomy();mountMesh();syncMesh();if(loaded){if(opts.q){const matches=currentMatrix();for(const g of matches)collapsedGroups.delete(familyGroup(g.name));if(matches.length===1)open.add(matches[0].name)}result();return}if(!pending)pending=loadExerciseCatalog().then(d=>{items=d.items.map(x=>({...x,source:d.source,license:d.license}));try{const direct=localStorage.getItem('metabolic-fitness-saved-exercises'),legacy=direct===null,ids=JSON.parse(direct??localStorage.getItem('metabolic-fitness-saved')??'[]');if(Array.isArray(ids)&&ids.length){importExercises(items.filter(e=>ids.includes(String(e.id))||legacy&&(ids.includes(familyName(e))||ids.includes(legacyFamilyName(e)))));localStorage.removeItem('metabolic-fitness-saved-exercises');localStorage.removeItem('metabolic-fitness-saved')}}catch{}saved=exerciseIds();loaded=true;matrixCache=null}).catch(()=>{}).finally(()=>{pending=null});await pending;const r=root();if(!r)return;for(const [k] of [...controls,...extras]){const el=r.querySelector('[data-fit-filter="'+k+'"]');if(el)el.innerHTML=options(k)}if(opts.q){const matches=currentMatrix();for(const g of matches)collapsedGroups.delete(familyGroup(g.name));if(matches.length===1)open.add(matches[0].name)}result()}
 function jumpToSection(id){closeMenu();document.getElementById(id)?.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'})}
 function refreshTags(){root()?.querySelectorAll('[data-fit=tag]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value==='Saved'?savedOnly:!savedOnly&&(tag||'All')===x.dataset.value)));root()?.querySelectorAll('[data-fit=library]').forEach(x=>{x.setAttribute('aria-pressed',String(savedOnly));x.textContent=savedOnly?'★':'☆'})}
 let anatomyFrame=0;
 function refreshMap(defer=false){
  const r=root();if(!r)return;selected=projectAnatomySelection(sideSelected);saveSelections(sideSelected);syncMesh();
  r.querySelectorAll('[data-muscle-id]').forEach(el=>{const k=el.dataset.muscleId;el.classList.remove('target','light','avoid','eliminate');if(sideSelected[k])el.classList.add(sideSelected[k]);const keys=anatomySelectionKeys(el.dataset.muscle,el.dataset.muscleSide,scope);el.setAttribute('aria-pressed',String(keys.length>0&&keys.every(id=>sideSelected[id]===mode)))});
  limit=24;if(defer){if(!anatomyFrame)anatomyFrame=requestAnimationFrame(()=>{anatomyFrame=0;result()})}else{if(anatomyFrame){cancelAnimationFrame(anatomyFrame);anatomyFrame=0}result()}
 }
 const keysFor=el=>el?anatomySelectionKeys(el.dataset.muscle,el.dataset.muscleSide,scope):[];
 let hoveredMuscle=null;
 function previewMuscle(el){
  hoveredMuscle=el;
  const r=root();if(!r)return;const keys=new Set(keysFor(el));
  r.querySelectorAll('[data-muscle-id]').forEach(p=>{p.classList.toggle('anatomy-preview',keys.has(p.dataset.muscleId));p.classList.toggle('preview-target',keys.has(p.dataset.muscleId)&&mode==='target');p.classList.toggle('preview-light',keys.has(p.dataset.muscleId)&&mode==='light');p.classList.toggle('preview-avoid',keys.has(p.dataset.muscleId)&&['avoid','eliminate'].includes(mode))});

 }
 function setMuscle(el){const keys=keysFor(el);if(!keys.length)return;sideSelected=applyAnatomySelection(sideSelected,keys,mode);refreshMap();previewMuscle(el)}
 function query(q){open.clear();resetCategories();opts.q=q.trim();const field=root()?.querySelector('#exercise [name=q]');if(field)field.value=opts.q;limit=24;mount();jumpToSection('fitness-exercises')}
 document.addEventListener('click',e=>{const r=root();if(menuKey&&!e.target.closest?.('.fit-facet-popover,[data-fit=facet-menu]'))closeMenu();if(!r||!r.contains(e.target))return;const m=e.target.closest('[data-muscle]');if(m){if(Date.now()>suppressPaintClick)setMuscle(m);return}let b=e.target.closest('[data-fit]');if(!b&&!e.target.closest('button,a,input,select,textarea,.fit-matrix-detail,.fit-leaf-roles')){const row=e.target.closest('.fit-movement-group,.fit-matrix-core,.fit-matrix-leaf');b=row?.querySelector('[data-fit=category-toggle],[data-fit=expand],[data-fit=variant]')}if(!b)return;const {fit:k,value:v}=b.dataset;switch(k){case'facet-menu':openMenu(b);break;case'facet-submenu':if(insideAdvanced&&advancedFields.some(f=>f.key===v)){menuKey=v;renderMenu();positionMenu();r.querySelector('.fit-menu-option')?.focus({preventScroll:true})}break;case'facet-back':if(insideAdvanced){menuKey='advanced';renderMenu();positionMenu();r.querySelector('.fit-menu-option')?.focus({preventScroll:true})}break;case'facet-close':closeMenu(true);break;case'facet-value':{const [key,value]=JSON.parse(v);if(!fieldKeys.includes(key))break;if(!value){applyAll(key);break}const next=new Set(selectedValues(key));if(next.has(value))next.delete(value);else next.add(value);movementFilters[key]=[...next];limit=24;result();break}case'equipment-all':applyAll('equipment');break;case'equipment-toggle':if(!EQUIPMENT_TOGGLES.some(([id])=>id===v))break;disabledEquipment.has(v)?disabledEquipment.delete(v):disabledEquipment.add(v);persistEquipment();refreshEquipment();limit=24;result();break;case'library':toggleSavedOnly();break;case'info':showExerciseGuide(b);break;case'layout-toggle':toggleAnatomyLayout();break;case'search-tab':jumpToSection('fitness-exercises');break;case'save':{const x=items.find(x=>String(x.id)===v);if(x)starExercise(x);break}case'workouts':jumpToSection('fitness-workouts');break;case'scope':if(['groups','pairs','singles'].includes(v)){scope=v;r.querySelectorAll('[data-fit=scope]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===scope)));refreshMap();previewMuscle(hoveredMuscle)}break;case'mode':if(suppressModeClick===b&&e.detail!==0){suppressModeClick=null;break}if(['target','light','avoid','eliminate'].includes(v)){mode=v;r.querySelectorAll('[data-fit=mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===mode)));refreshMap();previewMuscle(hoveredMuscle)}break;case'clear':closeMenu();sideSelected=Object.fromEntries(Object.entries(sideSelected).filter(([,v])=>v==='eliminate'));selected=projectAnatomySelection(sideSelected);scope='pairs';mode='target';const avoidButton=r.querySelector('[data-fit=mode][data-value=eliminate]');if(avoidButton){avoidButton.dataset.value='avoid';avoidButton.textContent='Avoid';avoidButton.setAttribute('aria-label','Avoid');avoidButton.classList.replace('eliminate','avoid')}anatomyRotation=0;r.querySelectorAll('[data-fit=scope]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===scope)));r.querySelectorAll('[data-fit=mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===mode)));if(meshView)meshView.setRotation(0);else redrawAnatomy();previewMuscle(null);tag='';savedOnly=false;open.clear();resetCategories();movementFilters={};openDeviations.clear();openVariants.clear();disabledEquipment.clear();persistEquipment();refreshEquipment();refreshTags();opts={sort:'name',dir:'asc',q:'',match:'any'};r.querySelector('#exercise [name=q]').value='';r.querySelectorAll('[data-fit-filter]').forEach(x=>x.value=opts[x.dataset.fitFilter]||'');refreshMap();break;case'category-toggle':{if(collapsedGroups.has(v))collapsedGroups.delete(v);else collapsedGroups.add(v);result();break}case'expand':{const was=open.has(v);open.clear();if(!was)open.add(v);result();break}case'deviation':openDeviations.has(v)?openDeviations.delete(v):openDeviations.add(v);result();break;case'variant':{const x=items.find(x=>String(x.id)===v);if(x)openExercise(x);break}case'retry':mount();break;}});
 // Long-press All clears only its own facet. Short taps still select all.
 let allHold=null,allSuppressed=0;
 function cancelAllHold(){if(allHold)allHold.button.classList.remove('fit-all-holding');allHold=null}
 document.addEventListener('pointerdown',e=>{
  allSuppressed=0;cancelAllHold();const button=e.target.closest?.('[data-facet-all]');
  if(!button||!root()?.contains(button)||e.button!==0||!e.isPrimary)return;
  allHold={button,key:button.dataset.facetAll,id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now()};
  button.classList.add('fit-all-holding');
 },true);
 document.addEventListener('pointermove',e=>{if(allHold?.id===e.pointerId&&Math.hypot(e.clientX-allHold.x,e.clientY-allHold.y)>10)cancelAllHold()},{passive:true});
 document.addEventListener('pointerup',e=>{if(allHold?.id!==e.pointerId)return;const held=allHold;cancelAllHold();if(performance.now()-held.at>=650&&held.button.isConnected){allSuppressed=performance.now()+450;e.preventDefault();applyAll(held.key,true)}},true);
 document.addEventListener('click',e=>{if(e.detail&&performance.now()<allSuppressed){allSuppressed=0;e.preventDefault();e.stopImmediatePropagation()}},true);
 document.addEventListener('pointercancel',cancelAllHold);window.addEventListener('blur',cancelAllHold);
 document.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-facet-all]'))e.preventDefault()});
 document.addEventListener('keydown',e=>{const b=e.target.closest?.('[data-facet-all]');if(b&&e.shiftKey&&e.key==='Enter'){e.preventDefault();applyAll(b.dataset.facetAll,true)}});
 let paint=null,suppressPaintClick=0,heldMode=null,suppressModeClick=null,orbit=null,orbitFrame=0;
 document.addEventListener('pointerover',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&e.pointerType!=='touch')previewMuscle(m)});
 document.addEventListener('pointerout',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&!e.relatedTarget?.closest?.('[data-muscle-id]'))previewMuscle(null)});
 document.addEventListener('focusin',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m))previewMuscle(m)});
 document.addEventListener('focusout',e=>{if(e.target.closest?.('[data-muscle-id]'))previewMuscle(null)});
 document.addEventListener('pointerdown',e=>{
  if(menuKey&&!e.target.closest?.('.fit-facet-popover,[data-fit=facet-menu]'))closeMenu();
  const b=e.target.closest?.('[data-fit=mode]');if(b&&root()?.contains(b)&&e.button===0){suppressModeClick=null;heldMode={button:b,id:e.pointerId,at:performance.now()};b.classList.remove('hold-released');b.classList.add('is-held');return}
  const map=e.target.closest?.('#fitness-map');if(e.target.closest?.('.anatomy-mesh-canvas'))return;if(map&&root()?.contains(map)&&e.button===0&&!e.shiftKey){orbit={id:e.pointerId,x:e.clientX,y:e.clientY,initial:anatomyRotation,moved:false};return}
  const m=e.target.closest?.('[data-muscle-id]');if(!m||!root()?.contains(m)||e.button!==0)return;
  paint={id:e.pointerId,x:e.clientX,y:e.clientY,start:m,seen:new Set(),moved:false};previewMuscle(m)
 });
 document.addEventListener('pointermove',e=>{
  if(orbit?.id===e.pointerId){const dx=e.clientX-orbit.x,dy=e.clientY-orbit.y;if(!orbit.moved&&Math.abs(dx)<7)return;if(!orbit.moved&&Math.abs(dy)>Math.abs(dx)*1.5){orbit=null;return}orbit.moved=true;anatomyRotation=(orbit.initial-dx*.9+3600)%360;if(!orbitFrame)orbitFrame=requestAnimationFrame(()=>{orbitFrame=0;redrawAnatomy()});return}
  if(!paint||paint.id!==e.pointerId)return;if(!paint.moved&&Math.hypot(e.clientX-paint.x,e.clientY-paint.y)<7)return;
  paint.moved=true;const m=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-muscle-id]');const keys=[...new Set([...keysFor(paint.start),...keysFor(m)])].filter(k=>!paint.seen.has(k));if(keys.length){keys.forEach(k=>paint.seen.add(k));sideSelected=applyAnatomySelection(sideSelected,keys,mode,{paint:true});refreshMap(true)}previewMuscle(m)
 },{passive:true});
 function toggleEliminate(button){mode=button.dataset.value==='eliminate'?'avoid':'eliminate';button.dataset.value=mode;button.textContent=title(mode);button.setAttribute('aria-label',title(mode));button.classList.toggle('eliminate',mode==='eliminate');button.classList.toggle('avoid',mode==='avoid');root()?.querySelectorAll('[data-fit=mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===mode)));refreshMap();previewMuscle(hoveredMuscle)}
 document.addEventListener('keydown',e=>{const b=e.target.closest?.('[data-fit=mode][data-value=avoid],[data-fit=mode][data-value=eliminate]');if(b&&e.shiftKey&&e.key==='Enter'){e.preventDefault();toggleEliminate(b)}});
 const stopPaint=e=>{if(orbit?.id===e.pointerId){if(orbit.moved){suppressPaintClick=Date.now()+350;if(orbitFrame){cancelAnimationFrame(orbitFrame);orbitFrame=0}redrawAnatomy()}orbit=null}

  if(heldMode?.id===e.pointerId){const {button,at}=heldMode;button.classList.remove('is-held');if(e.type==='pointercancel'||performance.now()-at>=350){suppressModeClick=button;button.classList.add('hold-released');if(e.type!=='pointercancel'&&['avoid','eliminate'].includes(button.dataset.value))toggleEliminate(button)}heldMode=null}
  if(paint?.id===e.pointerId){if(paint.moved||e.type==='pointercancel'){suppressPaintClick=Date.now()+400;if(anatomyFrame){cancelAnimationFrame(anatomyFrame);anatomyFrame=0;result()}}paint=null;if(e.pointerType==='touch')previewMuscle(null)}
 };
 document.addEventListener('pointerup',stopPaint);document.addEventListener('pointercancel',stopPaint);
 document.addEventListener('pointerout',e=>{const b=e.target.closest?.('[data-fit=mode]');if(b&&!b.contains(e.relatedTarget))b.classList.remove('hold-released')});
 document.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-fit=mode]')&&root()?.contains(e.target))e.preventDefault()});
 document.addEventListener('keydown',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&['Enter',' '].includes(e.key)){e.preventDefault();setMuscle(m)}});
 document.addEventListener('keydown',e=>{if(!menuKey)return;if(e.key==='Escape'){e.preventDefault();closeMenu(true);return}if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!e.target.closest?.('.fit-facet-popover'))return;const grid=e.target.closest('.fit-menu-grid');if(!grid)return;e.preventDefault();const buttons=[...grid.querySelectorAll('.fit-menu-option')],i=buttons.indexOf(document.activeElement),delta={ArrowDown:1,ArrowUp:-1,ArrowLeft:-4,ArrowRight:4}[e.key]||0;buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,i+delta))]?.focus()});
 window.addEventListener('hashchange',()=>{closeMenu();if(meshView){anatomyRotation=meshView.getRotation();meshView.dispose();meshView=null}meshHost=null;meshToken++},{capture:true});
 window.addEventListener('resize',()=>{if(menuKey)positionMenu()});
 let menuPositionFrame=0;document.addEventListener('scroll',e=>{if(menuKey&&!e.target.closest?.('.fit-facet-popover')&&!menuPositionFrame)menuPositionFrame=requestAnimationFrame(()=>{menuPositionFrame=0;if(menuKey){if(!menuAnchor?.isConnected)closeMenu();else positionMenu()}})},{capture:true,passive:true});
 return {panel,mount,query,modelSettings,openExercise,beforeRender}
}
