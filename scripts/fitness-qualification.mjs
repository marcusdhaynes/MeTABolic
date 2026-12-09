import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
const base='http://127.0.0.1:18893',server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'18893'},stdio:'inherit'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break}catch{}if(i===79)throw Error('Server unavailable');await new Promise(r=>setTimeout(r,150))}
 browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const rows=[
 {id:'a',name:'Barbell Row',equipment:'barbell',category:'strength',level:'beginner',force:'pull',mechanic:'compound',primaryMuscles:['middle back'],secondaryMuscles:['biceps','lower back']},
 {id:'b',name:'Cable Row',equipment:'cable',category:'strength',level:'intermediate',force:'pull',mechanic:'compound',primaryMuscles:['middle back'],secondaryMuscles:['biceps']},
 {id:'c',name:'Biceps Stretch',equipment:'body only',category:'stretching',level:'beginner',primaryMuscles:['biceps'],secondaryMuscles:[]},
 {id:'d',name:'Squat',equipment:'barbell',category:'strength',level:'beginner',primaryMuscles:['quadriceps'],secondaryMuscles:['glutes']}];
 await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Fixture',items:rows}}));await p.goto(base+'/#move');await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('3 families'));
 const root=p.locator('#fitness-discovery');assert.equal(await root.locator('.fit-family').count(),3);
 const eq=id=>root.locator('[data-fit=equipment-toggle][data-value='+id+']');
 assert.equal(await root.locator('.fit-equipment-rail button[aria-pressed=true]').count(),10);
 await p.waitForFunction(()=>[...document.querySelectorAll('.fit-equipment-rail img')].every(img=>img.complete&&img.naturalWidth>0));
 await eq('barbell').click();assert.equal(await eq('barbell').getAttribute('aria-pressed'),'false');assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);
 await eq('cable').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.equal(await root.locator('.fit-family[data-value=Rows]').count(),0);
 await root.locator('[data-fit=view][data-value=table]').click();assert.equal(await root.locator('[data-fit=expand][data-value=Rows]').count(),0);
 await p.reload();await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('1 matching variants'));assert.equal(await eq('barbell').getAttribute('aria-pressed'),'false');assert.equal(await eq('cable').getAttribute('aria-pressed'),'false');
 await eq('barbell').click();await eq('cable').click();assert.match(await root.locator('#fit-count').textContent(),/4 matching variants/);
 // Exact shared Aurora glass material, compared against the actual dashboard planner.
 const shared=await p.evaluate(()=>{const a=getComputedStyle(document.querySelector('.fit-map-panel')),b=getComputedStyle(document.querySelector('.workout-board'));return {a:a.backgroundImage,b:b.backgroundImage,ab:a.borderTopColor,bb:b.borderTopColor}});assert.equal(shared.a,shared.b);assert.equal(shared.ab,shared.bb);

 await root.locator('.fit-muscle-picker summary').click();
 await root.locator('[data-fit=muscle][data-value="middle back"]').click();assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);
 await root.locator('[data-fit=mode][data-value=avoid]').click();await root.locator('[data-fit=muscle][data-value="lower back"]').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.ok(await root.locator('[data-muscle="lower back"].avoid').count());
 await root.locator('[data-fit=view][data-value=table]').click();await root.locator('[data-fit=sort][data-value=name]').click();assert.equal(await root.locator('th[aria-sort=ascending]').count(),1);await root.locator('[data-fit=sort][data-value=name]').click();assert.equal(await root.locator('th[aria-sort=descending]').count(),1);
 await root.locator('[data-fit=expand][data-value=Rows]').click();assert.equal(await root.locator('.fit-equipment').count(),1);await root.locator('.fit-deviation>summary').click();await root.locator('.fit-equipment>summary').click();await root.locator('.fit-variant>summary').click();await root.locator('[data-fit=use]').click();assert.equal(await p.locator('#moveform [name=name]').inputValue(),'Cable Row');
 await root.locator('.fit-control-title [data-fit=clear]').click();await root.locator('[data-fit=mode][data-value=light]').click();await root.locator('[data-fit=muscle][data-value=biceps]').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);
 await root.locator('[data-fit=view][data-value=cards]').click();assert.equal(await root.locator('.fit-family').count(),1);assert.equal(await root.locator('.fit-family-detail').count(),1);
 await root.locator('.fit-control-title [data-fit=clear]').click();await mkdir('artifacts/aurora/fitness',{recursive:true});await p.screenshot({path:'artifacts/aurora/fitness/mobile.png',fullPage:true});
 for(const width of [320,360,390,430,768,1024,1440]){await p.setViewportSize({width,height:844});for(const mode of ['cards','table']){await root.locator('[data-fit=view][data-value='+mode+']').click();const size=await p.evaluate(()=>({screen:innerWidth,page:document.documentElement.scrollWidth,panel:document.querySelector('.fit-results-shell').getBoundingClientRect().width,results:document.querySelector('#exerciseResults').getBoundingClientRect().width}));assert.ok(size.page<=size.screen,mode+' overflow at '+width+': '+JSON.stringify(size));assert.ok(size.results<=size.panel,mode+' results exceed panel at '+width);}}await root.locator('[data-fit=view][data-value=cards]').click();
 assert.ok(await p.locator('.planner-page .workout-board').count());
 const refChecks=[
 ['fitness heading',()=>root.locator('.fit-title h2').textContent().then(x=>x==='Fitness')],
 ['top search',()=>root.locator('.fit-searchform input').isVisible()],
 ['five navigation tabs',()=>root.locator('.fit-nav-tabs button').count().then(x=>x===5)],
 ['front and back anatomy',()=>root.locator('.fitness-anatomy [data-muscle]').count().then(x=>x>60)],
 ['three targeting modes',()=>root.locator('.fit-modes button').count().then(x=>x===3)],
 ['selected muscle area',()=>root.locator('#fit-selected').isVisible()],
 ['six compact filter fields',()=>root.locator('.fit-search-options>.fit-filters select').count().then(x=>x===6)],
 ['search CTA',()=>root.locator('.fit-search-actions .fit-search-button').isVisible()],
 ['results header',()=>root.locator('.fit-results-title h2').textContent().then(x=>x==='Exercise Results')],
 ['card and table switches',()=>root.locator('.fit-view button').count().then(x=>x===2)],
 ['sort select',()=>root.locator('.fit-sort select').isVisible()],
 ['ten equipment icons',()=>root.locator('.fit-equipment-rail button img').count().then(x=>x===10)],
 ['horizontal family strip',()=>root.locator('.fit-family-grid').evaluate(x=>getComputedStyle(x).display==='flex'&&getComputedStyle(x).overflowX==='auto')],
 ['selected family',()=>root.locator('.fit-family[aria-pressed=true]').count().then(x=>x===1)],
 ['expanded detail panel',()=>root.locator('.fit-family-detail').isVisible()],
 ['three role counters',()=>root.locator('.fit-family-heading .fit-counts>span').count().then(x=>x===3)],
 ['deviation and equipment nesting',()=>root.locator('.fit-deviation .fit-equipment').count().then(x=>x>0)],
 ['equipment and source variant nesting',()=>root.locator('.fit-equipment .fit-variant').count().then(x=>x>0)],
 ['advantages and limitations',()=>root.locator('.fit-variant[open] .fit-tradeoffs').first().isVisible()],
 ['Workouts below search',()=>p.evaluate(()=>document.querySelector('#fitness-discovery').getBoundingClientRect().bottom<=document.querySelector('.planner-page .workout-board').getBoundingClientRect().top+1)]
 ];
 for(const [name,check] of refChecks){assert.ok(await check(),'Reference check: '+name);console.log('PASS reference structure: '+name)}

 await p.screenshot({path:'artifacts/aurora/fitness/desktop.png',fullPage:true});assert.deepEqual(errors,[]);console.log('PASS fitness selection, filtering, sorting, hierarchy, activity integration and responsiveness');
}finally{await browser?.close();server.kill()}
