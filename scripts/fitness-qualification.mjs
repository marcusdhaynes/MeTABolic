import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
const base='http://127.0.0.1:18893',server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'18893'},stdio:'inherit'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break}catch{}if(i===79)throw Error('Server unavailable');await new Promise(r=>setTimeout(r,150))}
 browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const rows=[
 {id:'a',name:'Barbell Row',equipment:'barbell',category:'strength',level:'beginner',force:'pull',mechanic:'compound',primaryMuscles:['middle back'],secondaryMuscles:['biceps','lower back']},
 {id:'b',name:'Cable Row',equipment:'cable',category:'strength',level:'intermediate',force:'pull',mechanic:'compound',primaryMuscles:['middle back'],secondaryMuscles:['biceps'],images:['Cable_Row/0.jpg'],instructions:['Pull the handle toward the torso.']},
 {id:'c',name:'Biceps Stretch',equipment:'body only',category:'stretching',level:'beginner',primaryMuscles:['biceps'],secondaryMuscles:[]},
 {id:'d',name:'Squat',equipment:'barbell',category:'strength',level:'beginner',primaryMuscles:['quadriceps'],secondaryMuscles:['glutes']},
 {id:'e',name:'Machine Row',equipment:'machine',category:'strength',level:'beginner',primaryMuscles:['middle back'],secondaryMuscles:[],supportMuscles:['abdominals']}];
 await p.route('**/exercises/Cable_Row/0.jpg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="80"><rect width="96" height="80" fill="#dce8f5"/><circle cx="48" cy="30" r="12" fill="#45617d"/></svg>'}));await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Fixture',items:rows}}));await p.goto(base+'/#move');await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('3 core exercises'));
 const root=p.locator('#fitness-discovery'),eq=id=>root.locator('[data-fit=equipment-toggle][data-value='+id+']'),clear=async()=>{await root.locator('.fit-top-actions [data-fit=clear]').click();await expandGroups()};const expandGroups=async()=>{const closed=root.locator('[data-fit=category-toggle][aria-expanded=false]');while(await closed.count())await closed.first().click()};
 assert.equal(await root.locator('.fit-map-panel.fit-split').count(),1);
 assert.equal(await root.locator('[data-fit=model-toggle],[data-fit=workouts],[data-fit=search-tab]').count(),0);
 const compactGeometry=await root.evaluate(el=>{const r=s=>el.querySelector(s).getBoundingClientRect(),m=r('#fitness-map'),b=r('[data-fit=layout-toggle]'),f=r('.fit-top-actions'),s=r('#exercise'),c=r('[data-fit=clear]');return {maximize:Math.abs(m.right-b.right-4)<1.1&&Math.abs(b.top-m.top-4)<1.1,search:s.right<=c.left&&Math.abs(s.top-c.top)<2,right:Math.abs(c.right-f.right)<2}});
 assert.ok(Object.values(compactGeometry).every(Boolean),JSON.stringify(compactGeometry));
 // Reloading creates a new workspace in compact mode. Geometry checks
 // for the expanded mode must enter it explicitly, not assume a prior click survived.
 const setLayout=async compact=>{
  const toggle=root.locator('[data-fit=layout-toggle]'),panel=root.locator('.fit-map-panel');
  if(await panel.evaluate(el=>el.classList.contains('fit-split'))!==compact)await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'),String(compact));
  assert.equal(await panel.evaluate(el=>el.classList.contains('fit-split')),compact);
 };
 await setLayout(false);
 assert.equal(await root.locator('.fit-matrix-core').count(),0);assert.equal(await root.locator('.fit-movement-group').count(),6);assert.equal(await root.locator('[data-fit=category-toggle][aria-expanded=false]').count(),6);assert.equal(await root.locator('.fit-title,.fit-top-icon,[data-fit=zoom],.fit-anatomy-caption').count(),0);assert.equal(await root.locator('[data-fit=layout-toggle]').count(),1);assert.deepEqual(await root.locator('.fit-category-card').evaluateAll(es=>es.map(e=>[e.dataset.category,e.style.gridColumn,e.style.gridRow])),[['Upper body','2','1'],['Lower body','1','1'],['Trunk & stability','2','2'],['Power & athletic','1','2'],['Locomotion & cardio','2','3'],['Mobility & combined','1','3']]);await expandGroups();assert.equal(await root.locator('.fit-matrix-core').count(),3);assert.equal(await root.locator('.fit-core-table thead th').count(),1);assert.deepEqual(await root.locator('.fit-top-actions > button').evaluateAll(es=>es.map(e=>e.dataset.fit)),['library','clear']);assert.equal(await root.locator('[data-fit=clear]').count(),1);assert.equal(await root.locator('[data-fit=movement-reset]').count(),0);assert.equal(await root.locator('.fit-map-panel .fit-core-table').count(),1);assert.equal(await root.locator('.fit-results-shell,.fit-sort,[data-fit=sort]').count(),0);assert.equal(await root.locator('.fit-matrix-core .fit-exercise-star').count(),0);assert.deepEqual(await root.locator('[data-core]').evaluateAll(es=>es.map(e=>e.dataset.core)),['Row','Squat','Stretch']);assert.equal(await root.locator('.fit-matrix-leaf').count(),0);
 const upper=root.locator('[data-category="Upper body"]');await upper.locator(':scope > [data-fit=category-toggle]').click();assert.equal(await root.locator('[data-core=Row]').count(),0);assert.equal(await root.locator('[data-core=Squat]').count(),1);await upper.locator(':scope > [data-fit=category-toggle] .fit-accordion-arrow').click();assert.equal(await root.locator('[data-core=Row]').count(),1);
 await root.locator('[data-core=Row] .fit-core-count').click();assert.equal(await root.locator('.fit-matrix-leaf').count(),3);await root.locator('[data-core=Row] .fit-accordion-arrow').click();assert.equal(await root.locator('.fit-matrix-leaf').count(),0);
 assert.equal(await p.locator('#moveform,#plan,.training-hero').count(),0);assert.equal(await root.locator('[data-fit=use]').count(),0);
 assert.equal(await root.locator('.fit-gallery,.fit-family-detail,.fit-equipment-rail').count(),0);
 const menu=root.locator('.fit-facet-popover'),trigger=k=>root.locator('[data-fit=facet-menu][data-value='+k+']');const openFacet=async k=>{if(['equipment','position','advanced'].includes(k))await trigger(k).click();else{await trigger('advanced').click();await menu.locator('[data-fit=facet-submenu][data-value='+k+']').click()}};await trigger('equipment').click();const buttons=menu.locator('[data-fit=equipment-toggle]');assert.equal(await buttons.count(),12);assert.equal(await buttons.first().getAttribute('data-value'),'bodyweight');assert.equal(await buttons.last().getAttribute('data-value'),'others');assert.equal(await menu.locator('[data-fit=equipment-toggle][aria-pressed=true]').count(),12);
 assert.equal(await menu.locator('.fit-equipment-option svg').count(),12);assert.equal(await menu.locator('.fit-equipment-option img').count(),0);
 await eq('barbell').click();assert.match(await root.locator('#fit-count').textContent(),/3 matching variants/);await eq('cable').click();await eq('others').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.equal(await root.locator('[data-core=Row]').count(),0);
 await p.reload();await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('1 matching variants'));assert.equal(await root.locator('.fit-split').count(),1,'reload defaults to compact');await setLayout(false);await trigger('equipment').click();assert.equal(await eq('others').getAttribute('aria-pressed'),'false');await clear();assert.match(await root.locator('#fit-count').textContent(),/5 matching variants/);
 await p.evaluate(()=>{window.__matrixPort=document.querySelector('.fit-table-scroll');window.__matrixHeader=document.querySelector('.fit-matrix thead');window.__matrixUnchanged=document.querySelector('[data-core=Squat]')});await root.locator('[data-fit=expand][data-value=Row]').click();assert.ok(await p.evaluate(()=>window.__matrixPort===document.querySelector('.fit-table-scroll')&&window.__matrixHeader===document.querySelector('.fit-matrix thead')&&window.__matrixUnchanged===document.querySelector('[data-core=Squat]')),'expanding a family must not rebuild unrelated rows');assert.equal(await root.locator('.fit-movement-facets').count(),0);assert.equal(await root.locator('.fit-matrix-leaf').count(),3);
 // Compare exercise scores while all three Row variants are still visible.
 const scoreA=await root.locator('[data-variant=a] .exercise-score-bubble').getAttribute('data-overall-score');const scoreB=await root.locator('[data-variant=b] .exercise-score-bubble').getAttribute('data-overall-score');assert.ok(Number(scoreA)>Number(scoreB)&&Number(scoreB)>0);assert.match(scoreA,/^[1-7]$/);assert.match(scoreB,/^[1-7]$/);
 assert.equal(await root.locator('.fit-matrix-leaf .exercise-score-bubble').count(),3);
 const bubbleLayout=await root.locator('.fit-matrix-leaf').evaluateAll(rows=>rows.every(row=>{const n=row.querySelector('.fit-leaf-name').getBoundingClientRect(),b=row.querySelector('.exercise-score-bubble').getBoundingClientRect(),s=row.querySelector('.fit-star-cell').getBoundingClientRect();return b.width>0&&n.right<=b.left+1&&b.right<=s.left+1}));
 assert.ok(bubbleLayout,'Every exercise score must sit to the right of its name and before the save star');
 const toolbar=root.locator('.fit-global-toolbar');const selectFacet=async(key,value)=>{await openFacet(key);await menu.locator('[data-fit=facet-value]').filter({hasText:value}).first().click()};
 assert.equal(await toolbar.count(),1);assert.deepEqual(await toolbar.locator('[data-fit=facet-menu]').evaluateAll(es=>es.map(e=>e.dataset.value)),['equipment','position','advanced']);await trigger('advanced').click();assert.deepEqual(await menu.locator('[data-fit=facet-submenu]').evaluateAll(es=>es.map(e=>e.dataset.value)),['angle','direction','placement','grip','stance','category']);await menu.locator('[data-fit=facet-submenu][data-value=angle]').click();assert.ok(await menu.locator('.fit-menu-heading button').evaluateAll(bs=>bs.every(b=>{const a=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return Math.abs(a.x+a.width/2-s.x-s.width/2)<1&&Math.abs(a.y+a.height/2-s.y-s.height/2)<1})));await menu.locator('[data-fit=facet-back]').click();assert.equal(await menu.locator('[data-fit=facet-submenu]').count(),6);await p.keyboard.press('Escape');assert.equal(await toolbar.locator('[data-fit=facet-menu][data-value=limbs],[data-fit=facet-menu][data-value=variation]').count(),0);assert.equal(await root.locator('.fit-controls').count(),0);assert.equal(await root.locator('.fit-core-table select').count(),0);
 await trigger('equipment').click();assert.equal(await menu.locator('.fit-menu-section').count(),1);assert.equal(await menu.locator('[data-fit=facet-value]').count(),0);for(const id of ['bodyweight','dumbbell','kettlebell','cable','bands','plate','medicine-ball','ez-bar','trap-bar','landmine','others'])await eq(id).click();await p.keyboard.press('Escape');assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);assert.equal(await root.locator('[data-core=Stretch]').count(),0);assert.equal(await root.locator('[data-core=Squat]').count(),1);assert.equal(await root.locator('[data-variant=a]').count(),1);assert.equal(await root.locator('[data-variant=b]').count(),0);
 await root.locator('[data-muscle="middle back"][data-muscle-side=left]').first().click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.equal(await root.locator('[data-core=Squat]').count(),0);
 assert.equal(await root.locator('[data-variant=b] .exercise-score-bubble').count(),0,'Excluded equipment must not appear even when scored');assert.equal(await root.locator('[data-variant=a] .exercise-score-bubble').getAttribute('data-overall-score'),scoreA,'Filtering must not change the overall exercise score');
 await root.locator('[data-variant=a] .fit-leaf-name').click();assert.equal(await p.locator('dialog.exercise-detail-card .legend-overall .exercise-score-bubble').getAttribute('data-overall-score'),scoreA);assert.match(await p.locator('dialog.exercise-detail-card .legend-evidence').textContent(),/Estimated muscular usefulness \(1–7\) · Difficulty 2\/10 · Demand 4\/10/);
 const contrast=await p.locator('dialog.exercise-detail-card').evaluate(el=>{const lum=c=>{const a=c.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722};return [...el.querySelectorAll('.legend-target-panel')].flatMap(panel=>{const bg=getComputedStyle(panel).backgroundColor;return [...panel.querySelectorAll('h3,.legend-target-head>b,.legend-target>span:first-child,.legend-target>strong,.legend-target small')].map(node=>{const a=lum(bg),b=lum(getComputedStyle(node).color);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})})});assert.ok(contrast.length>=6&&contrast.every(n=>n>=4.5),JSON.stringify(contrast));console.log('PASS overall score consistency and target text contrast');
 assert.equal(await p.locator('dialog.exercise-detail-card .legend-target-panel.role-secondary .legend-target-head b').textContent(),'2');assert.equal(await p.locator('dialog.exercise-detail-card .fit-leaf-role.support b').textContent(),'—');assert.equal(await p.locator('dialog.exercise-detail-card[open]').count(),1);await p.locator('[data-card-close]').click();
 await root.locator('[data-muscle="middle back"][data-muscle-side=left]').first().click();await clear();assert.match(await root.locator('#fit-count').textContent(),/5 matching variants/);assert.equal(await root.locator('.muscle-region.target,.muscle-region.light,.muscle-region.avoid').count(),0);await root.locator('[data-fit=expand][data-value=Row]').click();assert.equal(await root.locator('.fit-matrix-leaf').count(),3);
 assert.equal(await root.locator('[data-variant=b] .exercise-score-bubble').getAttribute('data-overall-score'),scoreB,'Restoring equipment must restore the original score');
 await root.locator('[data-variant=b] .fit-leaf-name').click();assert.equal(await p.locator('dialog.exercise-detail-card .legend-overall .exercise-score-bubble').getAttribute('data-overall-score'),scoreB);assert.equal(await p.locator('dialog.exercise-detail-card .legend-target-panel.role-secondary .legend-target-head b').textContent(),'1');await p.locator('[data-card-close]').click();assert.equal(await root.locator('[data-variant=b] [data-fit=use]').count(),0);
 await root.locator('[data-variant=e] .fit-leaf-name').click();assert.equal(await p.locator('dialog.exercise-detail-card .fit-leaf-role.support b').textContent(),'1');await p.locator('[data-card-close]').click();
 await clear();const map=root.locator('#fitness-map'),scope=k=>root.locator('[data-fit=scope][data-value='+k+']'),mode=k=>root.locator('[data-fit=mode][data-value='+k+']'),muscle=(k,side='left')=>map.locator('[data-muscle="'+k+'"][data-muscle-side='+side+']').first();
 assert.equal(await root.locator('.fit-target-segment').count(),3);assert.equal(await root.locator('.fit-mode-pill svg,.fit-mode-pill img').count(),0);assert.deepEqual(await root.locator('.fit-mode-pill button').allTextContents(),['Target','Light','Avoid']);assert.equal(await scope('pairs').getAttribute('aria-pressed'),'true');
 // Hover and hold must not change the selected targeting mode or pill geometry.
 await mode('avoid').hover();assert.equal(await mode('target').getAttribute('aria-pressed'),'true');
 const held=await mode('avoid').boundingBox();await p.mouse.move(held.x+held.width/2,held.y+held.height/2);await p.mouse.down();await p.waitForTimeout(425);assert.equal(await mode('avoid').evaluate(el=>el.classList.contains('is-held')),true);const heldSize=await mode('avoid').boundingBox();assert.ok(Math.abs(heldSize.width-held.width)<1&&Math.abs(heldSize.height-held.height)<1);await p.mouse.up();assert.equal(await mode('eliminate').getAttribute('aria-pressed'),'true');await scope('singles').click();await muscle('lower back').click();assert.ok(await map.locator('[data-muscle="lower back"].eliminate').count()>0);await clear();assert.ok(await map.locator('[data-muscle="lower back"].eliminate').count()>0);await mode('avoid').focus();await p.keyboard.press('Shift+Enter');await scope('singles').click();await muscle('lower back').click();await clear();assert.equal(await map.locator('.muscle-region.eliminate').count(),0);
 await scope('groups').scrollIntoViewIfNeeded();assert.ok(await scope('groups').evaluate(b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}),'Groups must have an unobstructed hit target');await scope('groups').click();await muscle('middle back').hover();assert.ok(await map.locator('[data-muscle=lats].anatomy-preview').count()>0);assert.equal(await map.locator('.muscle-region.target').count(),0);
 await muscle('middle back').click();assert.ok(await map.locator('[data-muscle=lats].target').count()>0);assert.match(await root.locator('#fit-count').textContent(),/3 matching variants/);assert.equal(await map.locator('svg').getAttribute('data-model'),'androgynous');assert.ok(await map.locator('[data-muscle=lats].target').count()>0);
 await clear();await scope('pairs').click();await muscle('middle back').click();assert.ok(await map.locator('[data-muscle="middle back"][data-muscle-side=right].target').count()>0);assert.equal(await map.locator('[data-muscle=lats].target').count(),0);
 await mode('avoid').click();await scope('singles').click();await muscle('lower back').hover();assert.equal(await map.locator('[data-muscle="lower back"][data-muscle-side=right].anatomy-preview').count(),0);
 await muscle('lower back').click();assert.ok(await map.locator('[data-muscle="lower back"][data-muscle-side=left].avoid').count()>0);assert.equal(await map.locator('[data-muscle="lower back"][data-muscle-side=right].avoid').count(),0);assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);
 await clear();await mode('light').click();await muscle('biceps').click();assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);
 await clear();
 await openFacet('position');
 const allTile=key=>menu.locator('[data-facet-all="'+key+'"]');
 const facetTile=(key,value)=>menu.locator('[data-fit=facet-value]').filter({hasText:value}).filter({has:menu.locator('.fit-menu-label')}).first();
 const holdAll=async key=>{const tile=allTile(key);await tile.scrollIntoViewIfNeeded();const b=await tile.boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();await p.waitForTimeout(700);await p.mouse.up()};
 await holdAll('position');assert.match(await root.locator('#fit-count').textContent(),/0 matching variants/);assert.equal(await menu.locator('[data-fit=facet-value][aria-pressed=true]').count(),0);
 const pos=menu.locator('[data-fit=facet-value]:not([data-facet-all])');assert.ok(await pos.count()>1);await pos.nth(0).click();await pos.nth(1).click();assert.equal(await menu.locator('[data-fit=facet-value]:not([data-facet-all])[aria-pressed=true]').count(),2);
 await allTile('position').click();assert.equal(await menu.locator('[data-fit=facet-value][aria-pressed=false]').count(),0);assert.match(await root.locator('#fit-count').textContent(),/5 matching variants/);
 await p.keyboard.press('Escape');await openFacet('equipment');await holdAll('equipment');assert.equal(await menu.locator('[data-fit=equipment-toggle][aria-pressed=true]').count(),0);assert.match(await root.locator('#fit-count').textContent(),/0 matching variants/);await allTile('equipment').click();assert.equal(await menu.locator('[data-fit=equipment-toggle][aria-pressed=true]').count(),12);await p.keyboard.press('Escape');
 await clear();await openFacet('grip');assert.equal(await menu.locator('.fit-menu-caption').allTextContents().then(a=>a.join('|')),'Hand Orientation|Hand Spacing');await p.keyboard.press('Escape');assert.equal(await menu.isVisible(),false);await trigger('equipment').click();await p.mouse.click(2,2);assert.equal(await menu.isVisible(),false);await root.locator('[data-fit=expand][data-value=Row]').click();assert.deepEqual(await root.locator('[data-variant] .fit-leaf-name').allTextContents(),['Barbell Row','Cable Row','Machine Row']);await root.locator('[data-variant=b] .fit-leaf-name').click();assert.ok(await p.locator('dialog.exercise-detail-card').evaluate(el=>getComputedStyle(el,'::backdrop').backdropFilter.includes('blur')));await p.locator('dialog.exercise-detail-card .exercise-detail-art img').evaluate(el=>el.decode());assert.ok(await p.locator('dialog.exercise-detail-card .exercise-detail-art img').evaluate(el=>el.naturalWidth>0),'The exercise photo must load under the actual server CSP');await p.locator('[data-card-star]').click();assert.equal(await p.locator('[data-card-star]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('[data-card-star]').evaluate(el=>getComputedStyle(el).color),'rgb(255, 223, 50)');await p.locator('[data-card-close]').click();assert.equal(await root.locator('[data-variant=b] [data-fit=save]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('[data-exercise-card=b]').count(),1);assert.equal(await root.locator('[data-variant=b] [data-fit=save]').evaluate(el=>getComputedStyle(el).color),'rgb(255, 223, 50)');assert.equal(await p.locator('.workout-board [data-board=create-template]').count(),0);assert.equal(await root.locator('[data-variant=a] [data-fit=save]').getAttribute('aria-pressed'),'false');await root.locator('.fit-top-actions [data-fit=library]').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.equal(await root.locator('[data-variant=b]').count(),1);assert.equal(await root.locator('[data-variant=a]').count(),0);await root.locator('.fit-top-actions [data-fit=library]').click();await clear();
 await p.locator('#fitness-workouts').scrollIntoViewIfNeeded();await p.setViewportSize({width:390,height:1200});
 const originalEmpty=await p.locator('.workout-board .planner-slot').first().evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,shape:el.querySelector('.slot-outline').innerHTML}));
 assert.equal(await p.locator('.workout-board .workout-slot-label').first().textContent(),'Workout 01');
 await p.locator('[data-exercise-card=b] [data-board=exercise-pick]').click();
 const firstEmpty=p.locator('.workout-board [data-drop-id=first] [data-auto-hold]');await firstEmpty.click();assert.equal(await p.locator('.workout-board .workout-deck').count(),0,'Tap on an empty workout square must not add a card');
 await p.locator('.workout-board').evaluate(el=>el.scrollIntoView({block:'start'}));
 const firstFrom=await p.locator('[data-exercise-card=b]').boundingBox(),firstTo=await firstEmpty.boundingBox();
 await p.mouse.move(firstFrom.x+firstFrom.width/2,firstFrom.y+firstFrom.height*.45);await p.mouse.down();await p.mouse.move(firstFrom.x+firstFrom.width/2,firstFrom.y+firstFrom.height*.45+12,{steps:3});await p.mouse.move(firstTo.x+firstTo.width/2,firstTo.y+firstTo.height/2,{steps:16});await p.mouse.up();
 assert.equal(await p.locator('.workout-board .workout-deck').count(),1,'Drag still adds exercises to an empty workout');
 await p.setViewportSize({width:390,height:1200});await p.locator('.workout-board').evaluate(el=>el.scrollIntoView({block:'start'}));const tcg=p.locator('[data-exercise-card=b]'),destination=p.locator('.workout-board .planner-slot').first();await tcg.scrollIntoViewIfNeeded();assert.equal(await tcg.locator('img').count(),1);
 // A card selection replaces the planner DOM, and a new image may not
 // have started loading yet. Require the live element to finish loading
 // before decoding it; a broken image must still fail qualification.
 await p.waitForFunction(()=>{const im=document.querySelector('[data-exercise-card=b] img');return !!im&&im.complete&&im.naturalWidth>0;},{},{timeout:15000});
 await tcg.locator('img').evaluate(async el=>{await el.decode();if(!el.isConnected||!el.naturalWidth)throw Error('Live workout pool artwork failed to decode')});
 assert.equal(await tcg.locator('img').getAttribute('loading'),'eager');
 await destination.locator('.workout-face-card').waitFor();assert.ok(await destination.locator('.deck-highlight').count()>0);await destination.locator('[data-board=deck-face]').click();assert.ok(await destination.locator('img').evaluate(el=>el.loading==='eager'),'Active deck artwork must load eagerly');
 // Browsing the deck face rerenders the pool; decode the replacement image, not the detached previous card.
 await p.waitForFunction(()=>{const im=document.querySelector('[data-exercise-card=b] img');return !!im&&im.complete&&im.naturalWidth>0;},{},{timeout:15000});
 await tcg.locator('img').evaluate(async im=>{await im.decode();if(!im.isConnected||!im.naturalWidth)throw Error('Replacement artwork failed to decode')});
 const design=await tcg.evaluate(el=>{
  const get=s=>el.querySelector(s),style=e=>getComputedStyle(e),bounds=e=>e.getBoundingClientRect(),r=bounds(el),art=get('.exercise-tcg-art'),im=get('img'),ir=bounds(im),ar=bounds(art),head=get('.exercise-tcg-head'),footer=get('.tcg-footer'),muscle=get('.exercise-tcg-muscle'),star=get('.exercise-tcg-star'),inspect=get('.tcg-inspect'),type=get('.tcg-classline'),equip=get('.exercise-tcg-type');
  return {
   compactWidth:Math.abs(r.width-94.5)<1,compactHeight:Math.abs(r.height-150)<1,
   portrait:r.height>r.width,frame:parseFloat(style(el).borderTopWidth)>0,
   foil:style(el).backgroundImage.includes('gradient'),rounded:parseFloat(style(el).borderRadius)>0,
   title:head.innerText.includes('Cable Row'),artLoaded:im.naturalWidth>0,
   cover:style(im).objectFit==='cover',edgeToEdge:Math.abs(ir.width-art.clientWidth)<1&&Math.abs(ir.height-art.clientHeight)<1,
   clipped:style(art).overflow==='hidden',emblem:!!get('.tcg-type-emblem'),
   category:type.innerText.includes('Strength'),mechanic:type.innerText.includes('Compound'),
   equipment:equip.innerText.includes('Cable'),muscle:muscle.innerText.includes('Middle Back'),
   difficulty:get('.tcg-difficulty').querySelectorAll('.lit').length===2&&footer.innerText.includes('Intermediate'),
   gold:style(star).color==='rgb(255, 223, 50)'&&bounds(star).top>=bounds(muscle).bottom-0.5&&bounds(star).bottom<=r.bottom&&bounds(get('.tcg-micro-label')).top>=bounds(muscle).top&&bounds(muscle.querySelector('b')).bottom<=bounds(muscle).bottom+.5,
   inspect:inspect.getAttribute('aria-label')==='View Cable Row',
   accessible:get('.exercise-tcg-main').getAttribute('aria-label').includes('Primary: Middle Back')
  }
 });assert.equal(Object.keys(design).length,20);assert.ok(Object.values(design).every(Boolean),'20 compact card design checks: '+JSON.stringify(design));await mkdir('artifacts/aurora/fitness',{recursive:true});await tcg.screenshot({path:'artifacts/aurora/fitness/tcg-compact.png'});
 const from=await tcg.boundingBox(),to=await destination.boundingBox();assert.ok(to.y>from.y,'Workout slots must be below the pool');await p.mouse.move(from.x+from.width/2,from.y+from.height*.45);await p.mouse.down();await p.mouse.move(from.x+from.width/2,from.y+from.height*.45+12,{steps:3});await p.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:16});assert.ok(await destination.evaluate(el=>el.classList.contains('planner-drop-hover')),'Exercise card must activate the workout drop target');await p.mouse.up();const plan=await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')));assert.equal(plan.boardSlots.find(x=>x.kind==='workout').plannedExercises.length,2);assert.equal(plan.moves.length,0);assert.equal(await p.locator('[data-exercise-card=b]').count(),1);await destination.locator('[data-board=deck-main]').click();assert.equal(await p.locator('dialog [data-plan-index]').count(),2);await p.locator('dialog [data-dismiss]').click();
 assert.equal(await destination.locator('.workout-deck').getAttribute('data-deck-size'),'2');assert.equal(await destination.locator('.workout-deck-back').count(),1);
 const deckGeometry=await destination.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('.workout-deck-stack').getBoundingClientRect(),c=el.querySelector('.tcg-compact').getBoundingClientRect(),label=el.parentElement.querySelector('.workout-slot-label'),l=label.getBoundingClientRect();return {exact:[b,c].every(r=>Math.abs(a.width-r.width)<1&&Math.abs(a.height-r.height)<1&&Math.abs(a.x-r.x)<1&&Math.abs(a.y-r.y)<1),size:Math.abs(a.width-94.5)<1&&Math.abs(a.height-150)<1,below:l.top>=a.bottom,onlyLabel:el.parentElement.querySelector('.slot-tools').children.length===1,outline:el.querySelector('.slot-outline')===null,name:label.textContent}});
 assert.deepEqual(deckGeometry,{exact:true,size:true,below:true,onlyLabel:true,outline:true,name:'Workout 01'});
 await p.locator('.workout-board .workout-slot-label').first().click();await p.locator('dialog [name=label]').fill('Pull Day');await p.locator('dialog button[type=submit]').click();assert.equal(await p.locator('.workout-board .workout-slot-label').first().textContent(),'Pull Day');
 await destination.locator('[data-board=deck-cycle][data-value="-1"]').click();assert.equal(await destination.locator('[data-deck-card]').getAttribute('data-deck-index'),'0');
 await p.locator('.workout-board').evaluate(el=>el.scrollIntoView({block:'start'}));const top=destination.locator('[data-deck-card]'),pool=p.locator('.workout-board .planner-pool');const f=await top.boundingBox(),z=await pool.boundingBox();
 await p.mouse.move(f.x+f.width/2,f.y+f.height*.42);await p.mouse.down();await p.mouse.move(f.x+f.width/2,f.y+f.height*.42-12,{steps:3});await p.mouse.move(z.x+z.width/2,z.y+18,{steps:16});assert.ok(await pool.evaluate(el=>el.classList.contains('planner-drop-hover')),'Deck card can return to pool');await p.mouse.up();
 assert.equal(await destination.locator('.workout-deck').getAttribute('data-deck-size'),'1');assert.equal(await p.locator('[data-exercise-card=b]').count(),1);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).moves.length),0);
 await destination.locator('[data-board=deck-return]').click();
 assert.equal(await destination.locator('.workout-deck').count(),0);assert.ok(await destination.evaluate(el=>el.classList.contains('empty')&&!el.classList.contains('has-workout-deck')));
 const restored=await destination.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,shape:el.querySelector('.slot-outline').innerHTML}));
 assert.deepEqual(restored,originalEmpty);assert.equal(await p.locator('.workout-board .workout-slot-label').first().textContent(),'Pull Day');assert.equal(await p.locator('[data-exercise-card=b]').count(),1);
 await p.locator('[data-exercise-card=b] [data-board=exercise-pick]').click();
 await p.locator('.workout-board [data-drop-id=new]').click();
 assert.equal(await p.locator('.workout-board .planner-slot').count(),2);
 const second=p.locator('.workout-board .planner-slot').nth(1);await second.locator('[data-board=deck-face]').click();await second.locator('[data-board=deck-return]').click();
 assert.equal(await p.locator('.workout-board .planner-slot').count(),1);
 assert.equal(await p.locator('.workout-board .planner-bubble').count(),1);
 // Hold to fill, release to choose, and preserve the original custom workflow.
 const empty=p.locator('.workout-board .planner-slot.empty [data-auto-hold]').first();
 await p.emulateMedia({reducedMotion:'no-preference'});await p.locator('[data-exercise-card=b] [data-board=exercise-pick]').click();await empty.scrollIntoViewIfNeeded();
 const hb=await empty.boundingBox();await p.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await p.mouse.down();
 await p.waitForFunction(()=>{const el=document.querySelector('[data-auto-hold].auto-holding');const v=Number(el?.style.getPropertyValue('--auto-fill'));return v>.15&&v<.9});
 const waves=await empty.evaluate(async el=>{const paths=[...el.querySelectorAll('[data-liquid-body]')],before=paths.map(p=>p.getAttribute('d'));await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);return {count:paths.length,distinct:new Set(before).size,changed:paths.every((p,i)=>p.getAttribute('d')!==before[i]),connected:paths.every(p=>p.isConnected)}});assert.deepEqual(waves,{count:3,distinct:3,changed:true,connected:true});
 const visibleBands=await empty.evaluate(el=>{const paths=[...el.querySelectorAll('[data-liquid-body]')],ys=paths.map(x=>Number(x.getAttribute('d').split(' ')[1]));return Math.max(...ys)-Math.min(...ys)});assert.ok(visibleBands>5,'water layers must be visibly separated, not merely distinct paths');
 await empty.screenshot({path:'artifacts/aurora/fitness/liquid-mid-fill.png'});
 await p.mouse.up();assert.equal(await p.locator('dialog.auto-workout-picker').count(),0);
 await empty.scrollIntoViewIfNeeded();const hb2=await empty.boundingBox();await p.mouse.move(hb2.x+hb2.width/2,hb2.y+hb2.height/2);await p.mouse.down();
 await p.locator('[data-auto-hold].auto-filled').waitFor({state:'attached'});
 const liquidBounds=await empty.evaluate(el=>{const slot=el.closest('.planner-slot'),water=el.querySelector('.auto-liquid'),outline=slot.querySelector('.slot-outline'),r=slot.getBoundingClientRect(),w=water.getBoundingClientRect(),o=outline.getBoundingClientRect();return {full:[w,o].every(b=>Math.abs(b.left-r.left)<1&&Math.abs(b.top-r.top)<1&&Math.abs(b.width-r.width)<1&&Math.abs(b.height-r.height)<1),clip:getComputedStyle(water).clipPath,progress:Number(el.style.getPropertyValue('--auto-fill'))}});
 assert.ok(liquidBounds.full&&liquidBounds.progress===1&&liquidBounds.clip.startsWith('inset(3%'),JSON.stringify(liquidBounds));
 await p.mouse.up();await p.emulateMedia({reducedMotion:'reduce'});
 const picker=p.locator('dialog.auto-workout-picker');await picker.waitFor();assert.equal(await picker.locator('[data-auto-type="Cardio"]').isDisabled(),true);
 const tiles=picker.locator('[data-auto-type]'),sheet=picker.locator('img.auto-workout-approved-art');
 const labels=['Full','Upper','Lower','Arms','Legs','Chest','Core','Cardio','Stretch'];
 assert.deepEqual(await tiles.allTextContents(),labels);
 assert.equal(await sheet.count(),1);assert.equal(await tiles.locator('small,svg,img').count(),0);
 await sheet.evaluate(img=>img.decode());
 const hashExpected=["edaed36a92bd529e22e016cc89459c7ab53215bc4f7033d8a3eb8b3ae2adf351","54a98638f25a10da9f88e2bab6fae2dbb88e0d02ccb82c2566c5126e122a2f13","3ed35997f29ca9e7d757dfb31c6c51d98d5001334d5d0740c06f718c4aabc68f","ca6508c7723d873cf879132946f90b1215ea9f137189ee0752d65e46bb052a99","916b798b1a655ca7e4cee560aadba5833f89e44b54af635de2aaca7b3add4e10","1742a159102b9bdd3e0bdea01b7e00ca093a08390dae5b88f0c08080e43dbd1c","b3141edc3b0a45d8390f8aa473ecb4e5115330c9ca8b43c035cd9fe90910ff10","12610926179d64fcb599fc0caaeac55a2dc488fcfadde8db800adbcda8d17259","43f302bbc61e3f00c136bc88cdf172833bb188db246a1c0dae044dd3b5d38d47"];
 // Twenty complete pixel passes, across five real viewport widths and four
 // device-layout revisits each. Each pass hashes the raw RGBA pixels in all
 // nine source cells independently, against hashes from the approved PNG.
 // The original image is never re-encoded or redrawn in the product.
 for(let pass=0;pass<20;pass++){
  const width=[320,360,390,430,768][pass%5];await p.setViewportSize({width,height:844});
  const result=await sheet.evaluate(async(img)=>{
   const width=img.naturalWidth,height=img.naturalHeight;
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
   const xs=[0,451,902,1353],ys=[0,387,774,1162],hashes=[];
   for(let i=0;i<9;i++){const col=i%3,row=Math.floor(i/3),pixels=ctx.getImageData(xs[col],ys[row],xs[col+1]-xs[col],ys[row+1]-ys[row]).data;const h=await crypto.subtle.digest('SHA-256',pixels);hashes.push(Array.from(new Uint8Array(h),n=>n.toString(16).padStart(2,'0')).join(''))}
   const r=img.getBoundingClientRect(),style=getComputedStyle(img),grid=img.parentElement.querySelector('.auto-workout-hit-grid');
   const buttons=[...grid.querySelectorAll('button')].map((el,i)=>{const b=el.getBoundingClientRect(),s=getComputedStyle(el);return {aligned:Math.abs(b.x-r.x-r.width*(i%3)/3)<1&&Math.abs(b.y-r.y-r.height*Math.floor(i/3)/3)<1&&Math.abs(b.width-r.width/3)<1&&Math.abs(b.height-r.height/3)<1,transparent:s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.backgroundImage==='none'&&s.boxShadow==='none'&&s.transform==='none',label:el.textContent}});
   return {width,height,hashes,buttons,ratio:Math.abs(r.height-r.width*1162/1353)<1,visible:r.width>=220&&r.left>=0&&r.right<=innerWidth,unmodified:style.filter==='none'&&style.opacity==='1'&&style.transform==='none'&&style.mixBlendMode==='normal'};
  });
  assert.equal(result.width,1353);assert.equal(result.height,1162);
  assert.deepEqual(result.hashes,hashExpected,'Approved nine artwork regions differ on pass '+(pass+1));
  assert.ok(result.ratio&&result.visible&&result.unmodified&&result.buttons.every((x,i)=>x.aligned&&x.transparent&&x.label===labels[i]),'Picker appearance or hit targets differ at width '+width+': '+JSON.stringify(result));
 }
 await p.setViewportSize({width:390,height:844});await picker.screenshot({path:'artifacts/aurora/fitness/auto-workout-picker.png'});
 // Also compare the actual native-resolution rendered bitmap (including all
 // button overlays) with the decoded source. No tolerance is permitted.
 const native=await ctx.newPage();await native.setViewportSize({width:1400,height:1220});
 try{
  await native.goto(base);
  await native.evaluate(({url,labels})=>{
   document.body.replaceChildren();document.body.style.cssText='margin:0;padding:0;display:block;background:#000';
   const div=document.createElement('div');div.className='auto-workout-types';div.style.width='1353px';
   const img=document.createElement('img');img.className='auto-workout-approved-art';img.src=url;img.width=1353;img.height=1162;img.alt='';div.append(img);
   const grid=document.createElement('div');grid.className='auto-workout-hit-grid';for(const label of labels){const button=document.createElement('button');button.disabled=true;button.setAttribute('aria-label',label);grid.append(button)}div.append(grid);document.body.append(div);
  },{url:'media/workout-picker-approved-18101459.png',labels});
  const reference=native.locator('.auto-workout-types img');await reference.evaluate(img=>img.decode());
  const shot=await native.locator('.auto-workout-types').screenshot({animations:'disabled',path:'artifacts/aurora/fitness/approved-picker-native.png'});
  const observed=await native.evaluate(async encoded=>{
   const shot=new Image();shot.src='data:image/png;base64,'+encoded;await shot.decode();
   const canvas=document.createElement('canvas');canvas.width=1353;canvas.height=1162;const ctx=canvas.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(document.querySelector('.auto-workout-approved-art'),0,0);const original=ctx.getImageData(0,0,1353,1162).data;
   ctx.clearRect(0,0,1353,1162);ctx.drawImage(shot,0,0);const actual=ctx.getImageData(0,0,1353,1162).data;
   let differingPixels=0;for(let i=0;i<original.length;i+=4){if(original[i]!==actual[i]||original[i+1]!==actual[i+1]||original[i+2]!==actual[i+2]||original[i+3]!==actual[i+3])differingPixels++}
   return {width:shot.naturalWidth,height:shot.naturalHeight,differingPixels};
  },shot.toString('base64'));
  assert.deepEqual(observed,{width:1353,height:1162,differingPixels:0},'Native rendering must be an exact copy of the approved image');
 }finally{await native.close()}
 console.log('PASS 20 artwork verification passes, 180 exact tile pixel hashes, native 1353x1162 screenshot zero pixel differences, and unchanged nine-button layout');
 await picker.locator('[data-auto-type="Upper Body"]').click();assert.equal(await picker.count(),0);
 assert.equal(await destination.locator('.workout-deck').getAttribute('data-deck-size'),'1');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).moves.length),0);
 await destination.locator('[data-board=deck-face]').click();await destination.locator('[data-board=deck-return]').click();assert.equal(await destination.locator('.workout-deck').count(),0);
 // Exercise a real touch pointer, including pointer capture and release.
 const touch=await ctx.newCDPSession(p);await empty.scrollIntoViewIfNeeded();const tr=await empty.boundingBox();
 const point={x:tr.x+tr.width/2,y:tr.y+tr.height/2};
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
 await p.locator('[data-auto-hold].auto-filled').waitFor({state:'attached'});
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await picker.waitFor();await picker.locator('[data-dismiss]').click();await touch.detach();
 console.log('PASS liquid hold cancellation, mouse and touch completed hold, no tap assignment, visible layered waves and unchanged manual drag controls');

 assert.equal(await p.locator('.workout-board .workout-slot-label').first().textContent(),'Pull Day');
 await p.setViewportSize({width:390,height:844});await p.locator('#fitness-exercises').scrollIntoViewIfNeeded();
 await setLayout(true);
 await mkdir('artifacts/aurora/fitness',{recursive:true});await p.screenshot({path:'artifacts/aurora/fitness/mobile.png',fullPage:true});
 await setLayout(false);
 for(const width of [320,360,390,430,768,1024,1440]){await p.setViewportSize({width,height:844});const size=await p.evaluate(()=>{const r=document.querySelector('.fit-table-scroll'),nav=document.querySelector('.horizon-header nav');return {screen:innerWidth,page:document.documentElement.scrollWidth,visible:r.clientWidth,table:r.scrollWidth,nav:nav.getBoundingClientRect().height}});assert.ok(size.page<=size.screen,'overflow at '+width+': '+JSON.stringify(size));assert.ok(await toolbar.locator('.fit-global-filter-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'three filters must fit at '+width);assert.equal(await toolbar.locator('[data-fit=filter-scroll],.fit-trigger-chevron').count(),0);assert.ok(size.table<=size.visible+1,'catalogue must fit viewport');assert.ok(size.nav<=49,'dock too tall: '+size.nav);const anatomy=await p.evaluate(()=>{const panel=document.querySelector('.fit-map-panel'),map=document.querySelector('#fitness-map'),svg=map.querySelector('svg'),row=document.querySelector('.fit-anatomy-controls'),scope=row.querySelector('.fit-scope-pill'),mode=row.querySelector('.fit-mode-pill'),reset=panel.querySelector('[data-fit=clear]'),p=panel.getBoundingClientRect(),m=map.getBoundingClientRect(),s=svg.getBoundingClientRect(),a=scope.getBoundingClientRect(),b=mode.getBoundingClientRect(),c=reset.getBoundingClientRect(),style=getComputedStyle(panel),left=parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth),right=parseFloat(style.paddingRight)+parseFloat(style.borderRightWidth);return {fills:Math.abs(m.left-p.left-left)<1.1&&Math.abs(p.right-m.right-right)<1.1&&Math.abs(s.width-m.width)<1.1,ratio:Math.abs(s.height-s.width*722/504)<1.1,below:a.top>=m.bottom-1,aligned:Math.abs(a.top-b.top)<1,order:a.right<=b.left+1&&c.top>=m.bottom-1&&c.right<=p.right,separated:row.getBoundingClientRect().top>=m.bottom-1,vertical:[scope,mode].every(g=>{const r=[...g.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return r.every((b,i)=>!i||b.top>=r[i-1].bottom-1)}),labels:[...row.querySelectorAll('.fit-horizontal-pill button')].every(x=>x.scrollWidth<=x.clientWidth+1)}});assert.ok(Object.values(anatomy).every(Boolean),'anatomy layout at '+width+': '+JSON.stringify(anatomy));assert.ok(await p.evaluate(()=>document.querySelector('.fit-table-scroll').scrollWidth<=document.querySelector('.fit-table-scroll').clientWidth+1));await p.locator('.fit-table-scroll').evaluate(el=>el.scrollLeft=el.scrollWidth);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow after horizontal scroll at '+width);await p.locator('.fit-table-scroll').evaluate(el=>el.scrollLeft=0)}
 // Rotation is drag-only; no on-screen rotation buttons.
 assert.equal(await root.locator('.fit-rotation-controls,[data-fit=rotate],[data-fit=rotation-reset]').count(),0);
 const svg=root.locator('.xray-anatomy'),initialModel=await svg.innerHTML();
 await svg.scrollIntoViewIfNeeded();const rot=await svg.boundingBox();await p.mouse.move(rot.x+rot.width*.47,rot.y+rot.height*.35);await p.mouse.down();await p.mouse.move(rot.x+rot.width*.47+45,rot.y+rot.height*.35,{steps:6});await p.mouse.up();assert.ok(Math.abs(Number(await svg.getAttribute('data-rotation'))-319.5)<2,'Fallback rightward drag must rotate negatively');assert.notEqual(await svg.innerHTML(),initialModel);
 // The split view is reversible, preserves selection and confines catalogue growth.
 for(const width of [320,360,390,430,768,1024,1440]){
  await p.setViewportSize({width,height:844});await setLayout(false);
  const toggle=root.locator('[data-fit=layout-toggle]'),map=root.locator('#fitness-map'),panel=root.locator('.fit-map-panel');
  const anchored=async()=>panel.evaluate(el=>{const m=el.querySelector('#fitness-map').getBoundingClientRect(),b=el.querySelector('[data-fit=layout-toggle]').getBoundingClientRect();return {top:b.top-m.top,right:m.right-b.right,inside:b.left>=m.left&&b.bottom<=m.bottom}});
  const checkAnchor=async()=>{const a=await anchored();assert.ok(a.inside&&Math.abs(a.top-4)<1.1&&Math.abs(a.right-4)<1.1,'maximize anchor at '+width+': '+JSON.stringify(a))};
  await checkAnchor();
  const fullWidth=await map.evaluate(el=>el.getBoundingClientRect().width);
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');await checkAnchor();
  const measure=await panel.evaluate(el=>{const m=el.querySelector('#fitness-map').getBoundingClientRect(),s=el.querySelector('.fit-anatomy-sidebar').getBoundingClientRect(),r=el.querySelector('.fit-core-scroll').getBoundingClientRect(),pool=document.querySelector('#fitness-workouts .planner-pool').getBoundingClientRect(),search=document.querySelector('#fitness-discovery').getBoundingClientRect();return {map:m.width,side:s.width,height:s.height,mapHeight:m.height,sideRight:s.left>=m.right,contained:r.bottom<=s.bottom+1&&r.height>0,poolAligned:Math.abs(pool.left-search.left)<2&&Math.abs(pool.width-search.width)<2,overflow:document.documentElement.scrollWidth>innerWidth}});
  assert.ok(await root.locator('.fit-global-filter-line').evaluate(el=>{const a=[...el.children].map(e=>e.getBoundingClientRect());return a.length===3&&a.every(b=>Math.abs(b.top-a[0].top)<1)&&a[0].right<=a[1].left+1&&a[1].right<=a[2].left+1}),'split filters must share a row');assert.ok(Math.abs(measure.map-fullWidth/2)<=3&&Math.abs(measure.map-measure.side)<1.1&&Math.abs(measure.height-measure.mapHeight)<1.5&&measure.sideRight&&measure.contained&&measure.poolAligned&&!measure.overflow,'split at '+width+': '+JSON.stringify(measure));
  const initialHeight=await panel.evaluate(el=>el.getBoundingClientRect().height),workoutY=await p.locator('#fitness-workouts').evaluate(el=>el.offsetTop);
  const group=root.locator('[data-category="Upper body"] > [data-fit=category-toggle]');await group.evaluate(el=>el.scrollIntoView({block:'center'}));await group.click();await group.click();
  const row=root.locator('[data-core=Row] [data-fit=expand]');await row.evaluate(el=>el.scrollIntoView({block:'center'}));await row.click();await row.click();
  assert.ok(Math.abs(await panel.evaluate(el=>el.getBoundingClientRect().height)-initialHeight)<1,'accordion expansion must not resize split panel');
  assert.equal(await p.locator('#fitness-workouts').evaluate(el=>el.offsetTop),workoutY,'workout position must remain fixed');
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');await checkAnchor();assert.ok(Math.abs(await map.evaluate(el=>el.getBoundingClientRect().width)-fullWidth)<1);
 }
 assert.equal(await p.locator('#fitness-workouts').isVisible(),true);assert.equal(await root.locator('.fit-query-panel').isVisible(),true);assert.ok(await p.locator('.planner-page .workout-board').count());
 assert.equal(await root.locator('[data-fit=workouts],[data-fit=search-tab]').count(),0);

 await p.locator('#fitness-workouts').scrollIntoViewIfNeeded();assert.equal(await p.locator('#fitness-workouts').isVisible(),true);assert.equal(await root.locator('.fit-query-panel').isVisible(),true);assert.ok(await p.locator('#fitness-workouts').evaluate(el=>el.getBoundingClientRect().top<innerHeight&&el.getBoundingClientRect().bottom>0));
 await p.locator('#fitness-exercises').scrollIntoViewIfNeeded();assert.equal(await p.locator('#fitness-workouts').isVisible(),true);assert.ok(await root.locator('#fitness-exercises').evaluate(el=>el.getBoundingClientRect().top<innerHeight&&el.getBoundingClientRect().bottom>0));
 await p.screenshot({path:'artifacts/aurora/fitness/desktop.png',fullPage:true});
 // Large-catalog stress fixture: all core rows remain available, and native scrolling does not rebuild the DOM.
 const big=JSON.parse(await readFile(new URL('../test/fixtures/movement-catalog.json',import.meta.url),'utf8'));
 await p.unroute('**/exercises.json');await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Performance fixture',items:big}}));await p.setViewportSize({width:390,height:844});await p.reload();await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('32 core exercises'));assert.equal(await root.locator('.fit-split').count(),1,'large catalogue reload defaults to compact');await setLayout(false);
 await expandGroups();
 // Full catalogue: every visible option uses a four-high grid, uniform tile geometry,
 // title-cased labels and fully contained illustrations.
 for(const width of [320,390,1024]){
  await p.setViewportSize({width,height:844});
  for(const key of ['equipment','position','angle','direction','placement','grip','stance','category']){
   await openFacet(key);
   const layout=await menu.evaluate(el=>({grids:[...el.querySelectorAll('.fit-menu-grid')].map(g=>({rows:getComputedStyle(g).gridTemplateRows,flow:getComputedStyle(g).gridAutoFlow,tiles:[...g.querySelectorAll('.fit-menu-option')].map(b=>{const br=b.getBoundingClientRect(),a=b.querySelector('.fit-menu-art'),ar=a.getBoundingClientRect(),pic=a.firstElementChild,pr=pic.getBoundingClientRect(),label=b.querySelector('.fit-menu-label').textContent;return {w:br.width,h:br.height,contained:pr.left>=br.left-1&&pr.right<=br.right+1&&pr.top>=br.top-1&&pr.bottom<=br.bottom+1&&pr.width<=ar.width+1&&pr.height<=ar.height+1,label}})})),bounds:el.getBoundingClientRect().toJSON()}));
   assert.ok(layout.bounds.left>=0&&layout.bounds.right<=width+1,key+' viewport');
   for(const grid of layout.grids){assert.equal(grid.rows,'53px 53px 53px 53px');assert.equal(grid.flow,'column');for(const t of grid.tiles){assert.equal(t.w,70);assert.equal(t.h,53);assert.ok(t.contained,key+' clipped '+t.label);assert.equal(t.label,t.label.replace(/\b\w/g,c=>c.toUpperCase()),key+' title case')}}
   await p.keyboard.press('Escape');
  }
 }
 await p.setViewportSize({width:390,height:844});
 const measured=await p.evaluate(async()=>{const port=document.querySelector('.fit-table-scroll'),table=port.querySelector('table'),header=table.tHead,first=table.querySelector('tbody'),last=table.querySelector('tbody:last-child');let mutations=0;const observer=new MutationObserver(records=>mutations+=records.length);observer.observe(table,{childList:true,subtree:true});const intervals=[];let lastTime=performance.now();for(let i=0;i<40;i++){port.scrollTop=(port.scrollHeight-port.clientHeight)*i/39;port.scrollLeft=(port.scrollWidth-port.clientWidth)*(i%10)/9;await new Promise(requestAnimationFrame);const now=performance.now();intervals.push(now-lastTime);lastTime=now}observer.disconnect();return {rows:table.querySelectorAll('.fit-matrix-core').length,mutations,portStable:port===document.querySelector('.fit-table-scroll'),headerStable:header===table.tHead,firstStable:first===table.querySelector('tbody'),lastStable:last===table.querySelector('tbody:last-child'),bottom:Math.abs(port.scrollTop-(port.scrollHeight-port.clientHeight))<2,bounded:port.clientHeight<=innerHeight*.69,horizontal:port.scrollWidth<=port.clientWidth+1,medianFrameMs:intervals.sort((a,b)=>a-b)[Math.floor(intervals.length/2)]}});
 assert.equal(measured.rows,32);assert.equal(measured.mutations,0);assert.ok(measured.portStable&&measured.headerStable&&measured.firstStable&&measured.lastStable&&measured.bottom&&measured.bounded&&measured.horizontal,JSON.stringify(measured));console.log('PASS native scrolling performance stress: '+JSON.stringify(measured));assert.deepEqual(errors,[]);console.log('PASS 12 equipment filters, persisted state, global filter rail, cross-movement filtering, selected-exercise roles, alphabetical order within restored groups, individual favorites, responsive dock, seven viewports and preserved Workouts');

 // Real catalog entry with an intentionally oversized name, at the narrowest
 // viewport, in both anatomy layouts and the actual saved-card renderer.
 const longName='Cable Row With Extremely Long Alternating Single Arm Exercise Variation For Testing';
 await p.unroute('**/exercises.json');await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Long title fixture',items:[{...rows[1],id:'long-title',name:longName}]}}));
 await p.setViewportSize({width:320,height:844});await p.reload();await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('1 core exercise'));
 await expandGroups();await root.locator('[data-fit=expand]').first().click();
 const name=root.locator('[data-variant=long-title] .fit-leaf-name'),textName=name.locator('strong');
 const assertName=async locator=>{const result=await locator.evaluate(el=>{const c=getComputedStyle(el);const rect=el.getBoundingClientRect();return {nowrap:c.whiteSpace==='nowrap',ellipsis:c.textOverflow==='ellipsis',clipped:el.scrollWidth>el.clientWidth,inside:rect.left>=0&&rect.right<=innerWidth+1,name:el.textContent}});assert.ok(result.nowrap&&result.ellipsis&&result.clipped&&result.inside&&result.name===longName,JSON.stringify(result))};
 await assertName(textName);assert.equal(await name.getAttribute('title'),longName);
 await setLayout(false);await assertName(textName);
 await name.click();const detail=p.locator('dialog.exercise-detail-card'),detailName=detail.locator('h2');assert.equal(await detailName.textContent(),longName);assert.ok(await detailName.evaluate(el=>getComputedStyle(el).whiteSpace==='nowrap'&&el.scrollWidth>el.clientWidth));await detailName.focus();await detailName.press('ArrowRight');assert.ok(await detailName.evaluate(el=>el.scrollLeft>0));await detail.locator('[data-card-star]').click();await detail.locator('[data-card-close]').click();
 const cardName=p.locator('[data-exercise-card=long-title] .exercise-tcg-head b');await cardName.scrollIntoViewIfNeeded();await assertName(cardName);assert.equal(await cardName.getAttribute('title'),longName);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);console.log('PASS full-slot liquid geometry and single-line long exercise titles with original font sizes and accessible full text');
}finally{await browser?.close();server.kill()}
