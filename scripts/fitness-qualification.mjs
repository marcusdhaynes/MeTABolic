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
 {id:'d',name:'Squat',equipment:'barbell',category:'strength',level:'beginner',primaryMuscles:['quadriceps'],secondaryMuscles:['glutes']},
 {id:'e',name:'Machine Row',equipment:'machine',category:'strength',level:'beginner',primaryMuscles:['middle back'],secondaryMuscles:[],supportMuscles:['abdominals']}];
 await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Fixture',items:rows}}));await p.goto(base+'/#move');await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('3 core exercises'));
 const root=p.locator('#fitness-discovery'),eq=id=>root.locator('[data-fit=equipment-toggle][data-value='+id+']'),clear=()=>root.locator('.fit-control-title [data-fit=clear]').click();
 assert.equal(await root.locator('.fit-matrix-core').count(),3);assert.equal(await root.locator('.fit-gallery,.fit-family-detail,.fit-equipment-rail').count(),0);
 const buttons=root.locator('.fit-matrix thead [data-fit=equipment-toggle]');assert.equal(await buttons.count(),12);assert.equal(await buttons.first().getAttribute('data-value'),'bodyweight');assert.equal(await buttons.last().getAttribute('data-value'),'others');assert.equal(await root.locator('.fit-matrix thead button[aria-pressed=true]').count(),12);
 await p.waitForFunction(()=>[...document.querySelectorAll('.fit-matrix thead img')].every(i=>i.complete&&i.naturalWidth>0));
 await eq('barbell').click();assert.match(await root.locator('#fit-count').textContent(),/3 matching variants/);await eq('cable').click();await eq('others').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);assert.equal(await root.locator('[data-core=Rows]').count(),0);
 await p.reload();await p.waitForFunction(()=>document.querySelector('#fit-count')?.textContent.includes('1 matching variants'));assert.equal(await eq('others').getAttribute('aria-pressed'),'false');await clear();assert.match(await root.locator('#fit-count').textContent(),/5 matching variants/);
 await root.locator('[data-fit=expand][data-value=Rows]').click();assert.equal(await root.locator('.fit-matrix-deviation').count(),1);
 await root.locator('.fit-matrix-deviation [data-fit=deviation]').click();assert.equal(await root.locator('.fit-matrix-leaf').count(),3);
 assert.equal(await root.locator('[data-variant=a] .fit-role-cell.secondary b').textContent(),'2');assert.equal(await root.locator('[data-variant=b] .fit-role-cell.secondary b').textContent(),'1');assert.equal(await root.locator('[data-variant=a] .fit-role-cell.support b').textContent(),'—');assert.equal(await root.locator('[data-variant=e] .fit-role-cell.support b').textContent(),'1');
 await root.locator('[data-variant=a] .fit-matrix-name [data-fit=variant]').click();assert.equal(await root.locator('.fit-matrix-detail').count(),1);
 await root.locator('[data-variant=b] [data-fit=use]').click();assert.equal(await p.locator('#moveform [name=name]').inputValue(),'Cable Row');
 await clear();await root.locator('.fit-muscle-picker summary').click();await root.locator('[data-fit=muscle][data-value="middle back"]').click();assert.match(await root.locator('#fit-count').textContent(),/3 matching variants/);
 await root.locator('[data-fit=mode][data-value=avoid]').click();await root.locator('[data-fit=muscle][data-value="lower back"]').click();assert.match(await root.locator('#fit-count').textContent(),/2 matching variants/);
 await clear();await root.locator('[data-fit=mode][data-value=light]').click();await root.locator('[data-fit=muscle][data-value=biceps]').click();assert.match(await root.locator('#fit-count').textContent(),/1 matching variants/);
 await clear();await root.locator('.fit-matrix thead [data-fit=sort][data-value=name]').click();assert.equal(await root.locator('th[aria-sort=ascending]').count(),1);await root.locator('.fit-matrix thead [data-fit=sort][data-value=name]').click();assert.equal(await root.locator('th[aria-sort=descending]').count(),1);
 await mkdir('artifacts/aurora/fitness',{recursive:true});await p.screenshot({path:'artifacts/aurora/fitness/mobile.png',fullPage:true});
 for(const width of [320,360,390,430,768,1024,1440]){await p.setViewportSize({width,height:844});const size=await p.evaluate(()=>{const r=document.querySelector('.fit-table-scroll'),nav=document.querySelector('.horizon-header nav');return {screen:innerWidth,page:document.documentElement.scrollWidth,visible:r.clientWidth,table:r.scrollWidth,nav:nav.getBoundingClientRect().height}});assert.ok(size.page<=size.screen,'overflow at '+width+': '+JSON.stringify(size));assert.ok(size.table>size.visible,'table should scroll');assert.ok(size.nav<=49,'dock too tall: '+size.nav);assert.ok(await p.evaluate(()=>document.querySelector('.fit-table-scroll').scrollWidth>document.querySelector('.fit-table-scroll').clientWidth));await p.locator('.fit-table-scroll').evaluate(el=>el.scrollLeft=el.scrollWidth);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow after horizontal scroll at '+width);await p.locator('.fit-table-scroll').evaluate(el=>el.scrollLeft=0)}
 assert.ok(await p.locator('.planner-page .workout-board').count());assert.ok(await p.evaluate(()=>document.querySelector('#fitness-discovery').getBoundingClientRect().bottom<=document.querySelector('.planner-page .workout-board').getBoundingClientRect().top+1));
 await p.screenshot({path:'artifacts/aurora/fitness/desktop.png',fullPage:true});assert.deepEqual(errors,[]);console.log('PASS 12 equipment filters, persisted state, flat matrix, row-level roles, sorting, responsive dock, seven viewports and preserved Workouts');
}finally{await browser?.close();server.kill()}
