import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {verifySomnielBrowser} from './somniel-browser-qualification.mjs';
const port=18889, base='http://localhost:'+port;
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:'inherit'});
let pass=0;function ok(name){console.log('PASS '+name);pass++}
try{
for(let i=0;i<80;i++){try{const r=await fetch(base);if(r.ok)break}catch{}if(i===79)throw Error('server not started');await new Promise(r=>setTimeout(r,150))}
for(const file of ['media/strength.jpg','media/bodyweight.jpg','media/cardio.jpg','media/lower-body.jpg','brand-dark.svg']){const r=await fetch(base+'/'+file);assert.equal(r.status,200,file);assert.equal(r.headers.get('content-type'),file.endsWith('.jpg')?'image/jpeg':'image/svg+xml');const bytes=new Uint8Array(await r.arrayBuffer());assert.ok(bytes.length>100,file);if(file.endsWith('.jpg'))assert.deepEqual(Array.from(bytes.slice(0,3)),[255,216,255],file)}ok('all visual assets served with correct MIME types');
// Verify the actual HTTP import graph before launching expensive browser suites.
const checkedModules=new Set();async function checkModule(path){if(checkedModules.has(path))return;checkedModules.add(path);const r=await fetch(new URL(path,base));assert.equal(r.status,200,'Missing application module: '+path);assert.match(r.headers.get('content-type')||'',/javascript/,'Invalid module MIME: '+path);const source=await r.text();for(const m of source.matchAll(/(?:\bfrom\s*|\bimport\s*)['"]\.\/([\w-]+\.mjs)['"]/g))await checkModule('/'+m[1]);}const html=await (await fetch(base)).text();
for(const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.mjs)["']/g))await checkModule('/'+m[1].replace(/^\.\//,''));
assert.ok(checkedModules.has('/exercise-score.mjs')&&checkedModules.has('/updates.mjs'));ok('complete application static import graph served');
const worker=await fetch(base+'/sw.js');assert.equal(worker.status,200);const workerSource=await worker.text();
const shellSource=workerSource.match(/const SHELL=\[([\s\S]*?)\]\.map\(resolve\)/);assert.ok(shellSource,'Service worker shell manifest is missing');
const shellFiles=[...shellSource[1].matchAll(/'\.\/([^']+)'/g)].map(m=>m[1]);assert.ok(shellFiles.length>=35);
for(const asset of shellFiles){const response=await fetch(base+'/'+asset);assert.equal(response.status,200,'Offline shell asset failed: '+asset);assert.ok((await response.arrayBuffer()).byteLength>0,'Empty shell asset: '+asset);}
ok('all '+shellFiles.length+' required offline shell assets served');
for(const [engine,kind] of [[chromium,'Chromium'],[firefox,'Firefox'],[webkit,'WebKit']]){
const browser=await engine.launch();try{
if(kind==='Chromium')await verifySomnielBrowser(browser,base,ok);
const ctx=await browser.newContext({viewport:{width:360,height:740},reducedMotion:'reduce'});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.stack||e.message));await p.addInitScript(()=>{if(!localStorage.getItem('metabolic-v1'))localStorage.setItem('metabolic-v1',JSON.stringify({theme:'forest',water:[],foods:[],weights:[],moves:[]}))});// Hold the app module to verify the first visible frame is already the real dashboard.
let releaseApp;const gate=new Promise(resolve=>{releaseApp=resolve});
await p.route('**/app.mjs',async route=>{await gate;await route.continue()});
try{await p.goto(base,{waitUntil:'commit'});await p.locator('.aurora-home .aurora-hero').waitFor({state:'visible'});assert.equal(await p.locator('html').getAttribute('data-theme'),'calm');assert.equal(await p.locator('html').getAttribute('data-app-ready'),null);assert.equal(await p.locator('#boot-recovery,.boot-orbit').count(),0);assert.equal(await p.locator('body>header').evaluate(el=>getComputedStyle(el).visibility),'visible');assert.equal(await p.locator('body>main').evaluate(el=>getComputedStyle(el).visibility),'visible');assert.equal(await p.locator('.aurora-dial').count(),5);assert.equal(await p.locator('.equation-cell').count(),5);await p.locator('.daily-summary').waitFor({state:'visible'});ok(kind+' direct Aurora dashboard before app modules execute')}finally{releaseApp()}
try{await p.locator('html[data-app-ready=true]').waitFor({state:'attached'})}catch(e){throw Error(kind+' application startup failed: '+errors.join('\n'),{cause:e})}await p.unroute('**/app.mjs');assert.equal(await p.locator('#boot-recovery,.boot-orbit').count(),0);ok(kind+' app shell');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);ok(kind+' responsive width');
const scrollbarCheck=async page=>page.evaluate(async()=>{
 const probe=document.createElement('div');probe.style.cssText='position:fixed;left:0;top:0;width:100px;height:80px;overflow:auto;z-index:-1';probe.innerHTML='<div style="width:300px;height:400px"></div>';document.body.append(probe);
 try{const hidden=getComputedStyle(probe).scrollbarWidth==='none'||getComputedStyle(probe,'::-webkit-scrollbar').display==='none';const noGutter=probe.clientWidth===100&&probe.clientHeight===80;probe.scrollTop=50;probe.scrollLeft=40;const nested=probe.scrollTop===50&&probe.scrollLeft===40;return {hidden,noGutter,nested,root:getComputedStyle(document.documentElement).scrollbarWidth==='none'||getComputedStyle(document.documentElement,'::-webkit-scrollbar').display==='none'}}finally{probe.remove()}
});
assert.deepEqual(await scrollbarCheck(p),{hidden:true,noGutter:true,nested:true,root:true});
await p.evaluate(()=>window.scrollTo(0,250));assert.ok(await p.evaluate(()=>scrollY)>0);await p.evaluate(()=>window.scrollTo(0,0));ok(kind+' hidden scrollbars preserve page and nested scrolling');assert.equal(await p.locator('#metabolic-scrollbar-policy').count(),1);await p.evaluate(()=>{const sheet=document.querySelector('link[rel=stylesheet]');sheet.disabled=true});try{assert.deepEqual(await scrollbarCheck(p),{hidden:true,noGutter:true,nested:true,root:true});}finally{await p.evaluate(()=>document.querySelector('link[rel=stylesheet]').disabled=false)}ok(kind+' inline scrollbar policy independent of stylesheet');
assert.ok(await p.locator('.planner-day').count()>=28);const selectedDay=await p.locator('.planner-day[aria-pressed=true]').getAttribute('data-value');await p.getByRole('button',{name:'Previous month'}).click();assert.notEqual(await p.locator('.planner-day[aria-pressed=true]').getAttribute('data-value'),selectedDay);await p.locator('.planner-month-nav').getByRole('button',{name:'Today',exact:true}).click();assert.equal(await p.locator('.planner-day[aria-pressed=true]').getAttribute('data-value'),selectedDay);ok(kind+' calendar navigation');
const schedule=p.locator('.schedule-blueprint');await schedule.waitFor();
const scheduleGeometry=await schedule.evaluate(el=>{
 const root=el.querySelector('.schedule-blueprint-inner'),r=root.getBoundingClientRect();
 const loc=s=>root.querySelector(s).getBoundingClientRect(),within=(s,y,h)=>{const b=loc(s);return Math.abs((b.y-r.y)/r.height-y)<.015&&Math.abs(b.height/r.height-h)<.015};
 const compact=!!el.closest('.dashboard-summary-stack');
 const days=[...root.querySelectorAll('.schedule-token')].map(e=>e.getBoundingClientRect()),pool=[...root.querySelectorAll('.schedule-pool-token')].map(e=>e.getBoundingClientRect());
 return {ratio:Math.abs(r.width/r.height-(compact?1421/519:1421/1038))<.02,header:within('.planner-head',compact?.03:.033,compact?.16:.111),dates:within('.planner-schedule-title',compact?.03:.152,compact?.16:.078),week:within('.planner-week-builder',compact?.22:.244,compact?.30:.19),pool:within('.schedule-pool',compact?.55:.533,compact?.42:.209),return:compact?!root.querySelector('.schedule-return-zone'):within('.schedule-return-zone',.764,.072),footer:compact?!root.querySelector('.planner-settings-link'):within('.planner-settings-link',.865,.093),instruction:compact?!root.querySelector('.planner-pool-label'):!!root.querySelector('.planner-pool-label'),expandedCards:!compact||pool.every(b=>b.height/r.height>.30&&b.bottom<=r.bottom),days:days.length===7&&days.every(b=>Math.abs(b.width-days[0].width)<1.1&&Math.abs(b.y-days[0].y)<1.1),tokens:pool.length===3&&pool.every(b=>Math.abs(b.height-pool[0].height)<1.1),icons:root.querySelectorAll('.schedule-calendar-art').length===3,grips:root.querySelectorAll('.schedule-grip i').length===18,contained:root.scrollWidth<=root.clientWidth+1};
});assert.ok(Object.values(scheduleGeometry).every(Boolean),kind+' actual schedule reference geometry: '+JSON.stringify(scheduleGeometry));ok(kind+' actual schedule blueprint geometry');

const pool=schedule.locator('[data-board=schedule-pick][data-id=Workout]'),firstDay=schedule.locator('.schedule-token').nth(0),secondDay=schedule.locator('.schedule-token').nth(1);
await pool.click();await firstDay.click();assert.equal(await firstDay.getAttribute('data-schedule-type'),'Workout');assert.ok(await schedule.locator('.schedule-calendar-art').count()===3);
await firstDay.click();await secondDay.click();assert.equal(await firstDay.getAttribute('data-schedule-type'),null);assert.equal(await secondDay.getAttribute('data-schedule-type'),'Workout');
await secondDay.click();await pool.click();assert.equal(await secondDay.getAttribute('data-schedule-type'),null);
const dragCard=async(from,to)=>{await schedule.scrollIntoViewIfNeeded();await from.scrollIntoViewIfNeeded();const a=await from.boundingBox(),b=await to.boundingBox();await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});await p.mouse.up()};
await dragCard(pool,firstDay);assert.equal(await firstDay.getAttribute('data-schedule-type'),'Workout');await dragCard(firstDay,secondDay);assert.equal(await secondDay.getAttribute('data-schedule-type'),'Workout');await dragCard(secondDay,pool);assert.equal(await secondDay.getAttribute('data-schedule-type'),null);
assert.equal(await schedule.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);ok(kind+' calendar tokens tap, drag, move, return and fit mobile');
await mkdir('artifacts/aurora/schedule',{recursive:true});
await schedule.screenshot({path:'artifacts/aurora/schedule/'+kind+'-empty.png',animations:'disabled'});
for(const [i,type] of ['Workout','Light','Workout','Rest','Light','Light','Rest'].entries()){await schedule.locator('[data-board=schedule-pick][data-id='+type+']').click();await schedule.locator('.schedule-token').nth(i).click();}
assert.equal(await schedule.locator('.schedule-token[data-schedule-type]').count(),7);
await schedule.screenshot({path:'artifacts/aurora/schedule/'+kind+'-populated.png',animations:'disabled'});
for(let i=0;i<7;i++){await schedule.locator('.schedule-token').nth(i).click();await schedule.locator('.schedule-pool-token').first().click();}
assert.equal(await schedule.locator('.schedule-token[data-schedule-type]').count(),0);
ok(kind+' captured actual empty and filled schedule, then restored empty week');

const hitDock=()=>p.locator('nav button').evaluateAll(bs=>bs.filter(b=>b.getBoundingClientRect().width>0).every(b=>{const r=b.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit?.closest('button')===b}));assert.equal(await hitDock(),true,kind+' mobile dock must be above dashboard');await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight/2));assert.equal(await hitDock(),true,kind+' dock must remain clickable while scrolling');await p.evaluate(()=>window.scrollTo(0,0));ok(kind+' navigation hit testing');
assert.equal(await p.locator('meta[name=metabolic-ui]').getAttribute('content'),'aurora-r7');assert.equal(await p.locator('.aurora-hero').count(),1);assert.equal(await p.locator('.aurora-dial').count(),5);assert.equal(await p.locator('[data-tdee-open]').count(),0);assert.equal(await p.locator('html').evaluate(el=>getComputedStyle(el).getPropertyValue('--accent').trim()),'#c4fff8');assert.equal(await p.locator('html').getAttribute('data-theme'),'calm');assert.equal(await p.locator('.four-dials').count(),1);await p.getByRole('button',{name:'Open profile and preferences'}).click();await p.locator('.account-tabs [data-account-tab=settings]').click();await p.locator('#tab-counter-preferences [name=showTdeeBubble]').check();await p.locator('#tab-counter-preferences button[type=submit]').click();await p.getByRole('button',{name:'Close account'}).click();assert.equal(await p.locator('.aurora-dial').count(),6);await p.locator('[data-tdee-open]').click();assert.equal(await p.locator('.tdee-window .tdee-panel').count(),1);await p.locator('.tdee-window [data-close]').click();assert.equal(await p.locator('.tdee-window').count(),0);assert.equal(await p.locator('.grid.dashboard').count(),0);ok(kind+' migrated legacy theme and completely new dashboard');await p.locator('#header-quick').click();await p.getByRole('heading',{name:'What are you tracking?'}).waitFor();assert.equal(await p.locator('dialog[open]').evaluate(el=>getComputedStyle(el).scrollbarWidth==='none'||getComputedStyle(el,'::-webkit-scrollbar').display==='none'),true);await p.getByRole('button',{name:'Close quick log'}).click();assert.equal(await p.locator('nav [data-page=move]').count(),0);await p.locator('[data-workouts-open]').click();await p.waitForFunction(()=>document.documentElement.dataset.page==='today');await p.locator('#fitness-workouts').scrollIntoViewIfNeeded();assert.equal(await p.locator('#fitness-workouts').isVisible(),true);assert.equal(await p.locator('#fitness-workouts > .planner-page > .workout-board').count(),1);assert.equal(await p.locator('#fitness-workouts .workout-gallery,#fitness-workouts .category-strip,#fitness-workouts .move-grid').count(),0);ok(kind+' quick log and clean workout planner');await p.locator('nav [data-page=today]').click();await p.waitForFunction(()=>document.documentElement.dataset.page==='today');


await p.getByRole('button',{name:'Open profile and preferences'}).click();await p.locator('.account-tabs [data-account-tab=settings]').click();const accountSize=await p.locator('.account-shell').boundingBox();await p.locator('.account-tabs [data-account-tab=account]').click();assert.equal((await p.locator('.account-shell').boundingBox()).height,accountSize.height);await p.locator('.account-tabs [data-account-tab=settings]').click();await p.locator('#target input').fill('2000');await p.locator('#target button').click();await p.getByRole('button',{name:'ocean',exact:true}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),'ocean');ok(kind+' goal and theme');
for(const theme of ['light','plum','forest','calm','system','ocean']){await p.getByRole('button',{name:theme,exact:true}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),theme);assert.equal(await p.getByRole('button',{name:theme,exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}ok(kind+' complete theme switching');await p.getByRole('button',{name:'Close account'}).click();

assert.equal(await p.locator('nav [data-page=food],nav [data-page=meals],.meal-board [data-meal-search],.meal-board [data-go=meals]').count(),0);await p.locator('.aurora-home .meal-board #search').waitFor();assert.equal(await p.locator('.aurora-home .meal-board > .meal-search-panel').count(),1);assert.equal(await p.locator('.aurora-home .meal-board > .planner-pool:not(.meal-search-panel)').count(),1);await p.locator('#search').waitFor();await p.locator('.meal-board [data-board=tab][data-value=Recipes]').click();await p.locator('[data-recipe-start=manual]').click();await p.locator('#recipe-form [name=name]').fill('Test Rice');await p.locator('#recipe-form [name=kcal]').fill('100');await p.locator('#recipe-form [name=weight]').fill('50');await p.locator('#recipe-form [name=protein]').fill('2.5');await p.locator('#recipe-form [type=submit]').click();await p.locator('.meal-board [data-board=pick]').filter({hasText:'Test Rice'}).waitFor();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).foods.length),0);await p.locator('.meal-board [data-board=pick]').filter({hasText:'Test Rice'}).click();await p.locator('.meal-board .planner-slot-main').first().click();await p.locator('nav [data-page=today]').click();await p.locator('.hero-center small').filter({hasText:'100 / 2,000 kcal'}).waitFor();assert.equal(await p.locator('.ring strong').textContent(),'19.0');ok(kind+' manual recipe and TAB calculation');await p.locator('.aurora-home .meal-board #search').waitFor();await p.locator('[data-tdee-open]').click();await p.locator('.tdee-window [data-meal-diary]').click();await p.locator('.meal-diary-dialog [data-edit-food]').first().click();await p.locator('dialog [name=grams]').fill('60');await p.getByRole('button',{name:'Save changes'}).click();await p.getByRole('button',{name:'Close food diary'}).click();await p.locator('.tdee-window [data-close]').click();await p.locator('nav [data-page=today]').click();await p.locator('.hero-center small').filter({hasText:'120 / 2,000 kcal'}).waitFor();ok(kind+' food portion editing');
await p.locator('.aurora-home .meal-board #search').waitFor();await p.locator('.meal-board [data-board=tab][data-value=Recipes]').click();await p.locator('.meal-board [data-board=pick]').filter({hasText:'Test Rice'}).click();await p.locator('.meal-board [data-board=drop][data-id=new]').click();await p.locator('[data-tdee-open]').click();await p.locator('.tdee-window [data-meal-diary]').click();assert.equal(await p.locator('.meal-diary-dialog').getByText('Test Rice',{exact:true}).count(),2);await p.getByRole('button',{name:'Close food diary'}).click();await p.locator('.tdee-window [data-close]').click();await p.locator('.meal-board [data-board=tab][data-value=Favorites]').click();ok(kind+' saved recipe reuse');
if(await p.locator('#food-search-options-toggle').getAttribute('aria-expanded')==='false')await p.locator('#food-search-options-toggle').click();await p.locator('#search [name=source]').selectOption('local');await p.locator('#search [name=q]').fill('rice');await p.locator('#results [data-result]').first().waitFor();const firstFood=p.locator('#results .food-search-result').first();assert.equal(await firstFood.locator('[data-food-quantity]').count(),1);assert.equal(await firstFood.locator('[data-food-unit]').count(),1);assert.equal(await firstFood.locator('[data-food-unit] option[value=oz]').count(),0);await p.locator('[data-food-unit-system=imperial]').click();assert.equal(await firstFood.locator('[data-food-unit] option[value=g]').count(),0);await firstFood.locator('[data-food-unit]').selectOption('oz');await firstFood.locator('[data-food-quantity]').fill('2');assert.equal(await firstFood.locator('[data-food-unit]').inputValue(),'oz');await p.locator('[data-food-unit-system=metric]').click();assert.equal(await firstFood.locator('[data-food-unit]').inputValue(),'g');assert.ok(Math.abs(Number(await firstFood.locator('[data-food-quantity]').inputValue())-56.69904625)<.0001);assert.match(await p.locator('#results .food-tab-badge').first().textContent(),/TABs/);await firstFood.locator('[data-food-drag-title]').click();assert.ok(Math.abs(Number(await p.locator('dialog [name=grams]').inputValue())-56.69904625)<.0001);await p.locator('dialog [name=servings]').fill('2');const per=Number(await p.locator('dialog [name=grams]').inputValue());assert.ok(per>0);await p.locator('dialog [data-serving-count="0.5"]').click();assert.ok(Math.abs(Number(await p.locator('dialog [name=grams]').inputValue())-per/4)<.0001);await p.locator('dialog [data-close]').click();
const readFoods=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).foods);
const beforeQuick=await readFoods(),latestSlot=await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).boardSlots.filter(x=>x.kind==='meal').at(-1).id);
await firstFood.locator('[data-result]').click();const quick=(await readFoods()).at(-1);assert.equal(quick.slotId,latestSlot);assert.ok(Math.abs(quick.grams-56.69904625)<.0001);assert.equal((await readFoods()).length,beforeQuick.length+1);
const oldViewport=p.viewportSize();await p.setViewportSize({width:390,height:1200});
await p.locator('.meal-board').evaluate(el=>el.scrollIntoView({block:'start'}));
const mealToken=p.locator('[data-meal-food="'+quick.id+'"]');await mealToken.scrollIntoViewIfNeeded();
// Each extra item makes the retained icon smaller and animates the resize.
const originalRadius=Number(await mealToken.getAttribute('data-food-radius'));
await p.emulateMedia({reducedMotion:'no-preference'});await firstFood.locator('[data-result]').click();
const extra=(await readFoods()).at(-1),extraToken=p.locator('[data-meal-food="'+extra.id+'"]');
assert.ok(Number(await mealToken.getAttribute('data-food-radius'))<originalRadius);
assert.ok(await mealToken.evaluate(el=>el.getAnimations().some(a=>a.effect?.getKeyframes().some(k=>k.scale!==undefined))));
await p.emulateMedia({reducedMotion:'reduce'});await p.locator('.meal-board').evaluate(el=>el.scrollIntoView({block:'start'}));
await mealToken.evaluate(el=>el.getAnimations().forEach(a=>a.finish()));await extraToken.evaluate(el=>el.getAnimations().forEach(a=>a.finish()));
await mealToken.click();assert.ok(Number(await mealToken.evaluate(el=>el.style.zIndex))>Number(await extraToken.evaluate(el=>el.style.zIndex)));await p.locator('dialog.ingredient-quantity-dialog [data-dismiss]').click();
const extraRect=await extraToken.boundingBox();await p.mouse.move(extraRect.x+extraRect.width/2,extraRect.y+extraRect.height/2);await p.mouse.down();await p.mouse.move(8,extraRect.y+100,{steps:12});await p.mouse.up();assert.equal((await readFoods()).length,beforeQuick.length+1);assert.equal(Number(await mealToken.getAttribute('data-food-radius')),originalRadius);
await p.locator('.meal-food-dissolve').waitFor({state:'detached'});
const aFood=await mealToken.boundingBox(),otherMeal=await p.locator('.meal-board .planner-slot[data-drop-kind=meal]').first().boundingBox();
await p.mouse.move(aFood.x+aFood.width/2,aFood.y+aFood.height/2);await p.mouse.down();await p.mouse.move(otherMeal.x+otherMeal.width/2,otherMeal.y+otherMeal.height/2,{steps:12});await p.mouse.up();
assert.notEqual((await readFoods()).find(x=>x.id===quick.id).slotId,latestSlot);
await p.emulateMedia({reducedMotion:'no-preference'});
const moved=await mealToken.boundingBox();await p.mouse.move(moved.x+moved.width/2,moved.y+moved.height/2);await p.mouse.down();await p.mouse.move(8,moved.y+100,{steps:12});await p.mouse.up();assert.equal((await readFoods()).length,beforeQuick.length);assert.equal(await mealToken.count(),0);
const destruction=p.locator('.meal-food-dissolve');
await destruction.locator('.meal-dissolve-shard').first().waitFor({state:'attached'});
assert.equal(await destruction.locator('.meal-dissolve-shard').count(),9);
assert.equal(await destruction.locator('.meal-dissolve-spark').count(),12);
await destruction.locator('.meal-dissolve-core').waitFor({state:'visible'});
await p.waitForFunction(()=>document.querySelector('.meal-food-dissolve')?.classList.contains('meal-dissolve-play'));
assert.ok(await destruction.locator('.meal-dissolve-shard').first().evaluate(el=>el.getAnimations().length>0),'fragment animation must actually run');
await destruction.waitFor({state:'detached'});
await p.emulateMedia({reducedMotion:'reduce'});
await firstFood.locator('[data-result]').click();
const calmFood=(await readFoods()).at(-1);const calmToken=p.locator('[data-meal-food="'+calmFood.id+'"]');await calmToken.scrollIntoViewIfNeeded();
const calmRect=await calmToken.boundingBox();await p.mouse.move(calmRect.x+calmRect.width/2,calmRect.y+calmRect.height/2);await p.mouse.down();await p.mouse.move(8,calmRect.y+100,{steps:12});await p.mouse.up();
assert.equal((await readFoods()).length,beforeQuick.length);
const calmDestruction=p.locator('.meal-food-dissolve-calm.meal-dissolve-play');await calmDestruction.waitFor({state:'attached'});assert.equal(await calmDestruction.locator('.meal-dissolve-shard').count(),0);assert.equal(await calmDestruction.locator('.meal-dissolve-core').evaluate(el=>getComputedStyle(el).animationDuration),'0.56s');await calmDestruction.waitFor({state:'detached'});
await p.setViewportSize(oldViewport);ok(kind+' quick add, food folder transfer and drag removal');
const chooseMarket=async value=>{const toggle=p.locator('#food-search-options-toggle');if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true');await p.locator('#search [name=market]').selectOption(value,{timeout:10000});assert.equal(await p.locator('#search [name=market]').inputValue(),value);await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'false')};assert.equal(await p.locator('[data-food-favorite-new],[data-favorite-market],[data-food-favorite-result]').count(),0);assert.equal(await p.locator('.meal-board .meal-library-extra #food-favorites').count(),1);assert.deepEqual(await p.locator('#food-favorites details').evaluateAll(es=>es.map(e=>e.dataset.favoriteGroup)),['market','other','store','restaurant','brand']);const chip=p.locator('#results [data-food-favorite-chip]').first();const chipId=await chip.getAttribute('data-food-favorite-chip');const old=await chip.getAttribute('aria-pressed');await chip.click();assert.equal(await chip.getAttribute('aria-pressed'),old==='true'?'false':'true');assert.equal(await p.evaluate(id=>JSON.parse(localStorage.getItem('metabolic-v1')).foodFavorites.some(f=>f.id===id),chipId),old!=='true');await chip.click();assert.equal(await chip.getAttribute('aria-pressed'),old);const addFoodButton=p.locator('#results [data-result]').first();assert.equal(await addFoodButton.locator('svg path').getAttribute('d'),'M12 5v14M5 12h14');assert.match(await addFoodButton.getAttribute('aria-label'),/^Add /);assert.equal(await addFoodButton.isEnabled(),true);assert.equal(await firstFood.locator('.food-result-data-source').innerText().then(s=>s.trim().length>0),true);assert.equal(await firstFood.locator('[data-food-quantity]').inputValue().then(v=>Number(v)>0),true);await chooseMarket('');assert.equal(await p.locator('[data-food-translate]').count(),0);await chooseMarket('iran');await p.locator('#search [name=q]').fill('پیتزا');await p.waitForFunction(()=>document.querySelector('#results')?.textContent.includes('No matching foods'));assert.equal(await p.locator('#results [data-result]').count(),0);await chooseMarket('');ok(kind+' live food search, strict market and retained quantity controls');
await p.locator('.meal-board [data-board=tab][data-value=Recipes]').click();await p.locator('[data-recipe-start=ingredients]').click();await p.locator('#recipe-form [name=name]').fill('Ingredient Recipe');if(await p.locator('#food-search-options-toggle').getAttribute('aria-expanded')==='false')await p.locator('#food-search-options-toggle').click();await p.locator('#search [name=source]').selectOption('local');await p.locator('#search [name=q]').fill('rice');const recipeResult=p.locator('#results .food-search-result').first();await recipeResult.waitFor();await recipeResult.locator('[data-food-unit]').selectOption('g');await recipeResult.locator('[data-food-quantity]').fill('50');const expectedKcal=await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('metabolic-v1'));const rice=d.foods.find(x=>/rice/i.test(x.name));return rice?.nutrients?.kcal==null?null:rice.nutrients.kcal*50/rice.grams});await recipeResult.locator('[data-recipe-add]').click();await p.locator('#recipe-form .recipe-ingredient').waitFor();await p.locator('#recipe-form [type=submit]').click();const savedRecipe=await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('metabolic-v1'));return {recipe:d.meals.find(x=>x.name==='Ingredient Recipe'),foods:d.foods.length}});assert.equal(savedRecipe.foods,2);assert.equal(savedRecipe.recipe.category,'Recipes');assert.equal(savedRecipe.recipe.items.length,1);assert.ok(Math.abs(savedRecipe.recipe.items[0].nutrients.kcal-expectedKcal)<.11);await p.locator('.meal-board [data-board=pick]').filter({hasText:'Ingredient Recipe'}).waitFor();ok(kind+' ingredient recipe auto-calculates without logging');
// Selecting a saved meal exposes its ingredient chain without disrupting click-to-schedule.
await p.locator('.meal-board [data-board=pick]').filter({hasText:'Ingredient Recipe'}).click();
const chain=p.locator('.saved-meal-chain');
await chain.locator('[data-saved-chain-amount]').first().waitFor();
await chain.locator('[data-saved-chain-amount]').first().click();
await p.locator('.ingredient-quantity-dialog [name=amount]').fill('75');
await p.locator('.ingredient-quantity-dialog [type=submit]').click();
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).meals.find(x=>x.name==='Ingredient Recipe').items[0].grams),75);
await chain.locator('[data-saved-chain-amount]').first().click();
await p.locator('.ingredient-quantity-dialog [name=amount]').fill('50');
await p.locator('.ingredient-quantity-dialog [type=submit]').click();
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).meals.find(x=>x.name==='Ingredient Recipe').items[0].grams),50);
await chain.locator('[data-board=open-meal-chain]').click();
await p.locator('.meal-chain-dialog [data-chain-change]').first().waitFor();
await p.locator('.meal-chain-dialog [data-dismiss]').click();
ok(kind+' saved ingredient chain and quantity persistence');
// Use the actual Meals route across phone, tablet and desktop dimensions, not
// only a portrait screenshot. A draft must survive an orientation change.
const originalMealViewport=p.viewportSize();
assert.equal(await p.locator('.meal-board > .planner-pool:not(.meal-search-panel) h2').first().textContent(),'Favorites');
assert.equal(await p.locator('.meal-board > .planner-pool:not(.meal-search-panel) > .planner-pool-head small').count(),0);
assert.equal(await p.locator('.meal-board .planner-note').count(),0);

await p.locator('[data-recipe-start=manual]').click();await p.locator('#recipe-form [name=name]').fill('Orientation Draft');
for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1024,768],[1440,900]]){
 await p.setViewportSize({width,height});
 assert.equal(await p.locator('nav [data-page=food]').count(),0);
 assert.equal(await p.locator('.aurora-home .meal-board #search').isVisible(),true);
 assert.equal(await p.locator('html').getAttribute('data-page'),'today');
 const layout=await p.locator('.meal-board').evaluate(el=>{const a=el.querySelector('.meal-search-panel').getBoundingClientRect(),b=el.querySelector('.planner-pool:not(.meal-search-panel)').getBoundingClientRect();return {left:a.right<=b.left+1,sameTop:Math.abs(a.top-b.top)<2,above:a.bottom<=b.top+1,equalWidth:Math.abs(a.width-b.width)<=1,equalHeight:Math.abs(a.height-b.height)<=1}});assert.ok(layout.equalWidth&&layout.equalHeight&&(width>=650?layout.left&&layout.sameTop:layout.above),JSON.stringify({width,height,layout}));
 const alignment=await p.locator('.meal-board').evaluate(el=>{const rect=s=>el.querySelector(s).getBoundingClientRect(),cy=r=>r.top+r.height/2,cx=r=>r.left+r.width/2,a=rect('.meal-search-panel .planner-emblem'),b=rect('.planner-pool:not(.meal-search-panel) .planner-emblem'),u=rect('.food-unit-toggle'),plus=rect('.saved-add'),svg=rect('.saved-add svg'),search=rect('.compact-food-search'),rail=rect('.planner-pool:not(.meal-search-panel) .workout-pool-controls'),tabs=rect('.meal-pool-tabs'),view=rect('.workout-view-pill');return {header:Math.abs(cy(a)-cy(b)),unit:Math.abs(cy(u)-cy(plus)),icon:Math.max(Math.abs(cx(svg)-cx(plus)),Math.abs(cy(svg)-cy(plus))),row:Math.abs(cy(search)-cy(rail)),tab:Math.abs(cy(tabs)-cy(rail)),view:Math.abs(cy(view)-cy(rail)),height:Math.abs(search.height-rail.height),unitWidth:u.width};});
 assert.ok(alignment.icon<=1&&alignment.tab<=1&&alignment.view<=1&&alignment.height<=1&&alignment.unitWidth<120,JSON.stringify({width,alignment}));
 if(width>=650)assert.ok(alignment.header<=1&&alignment.unit<=1&&alignment.row<=1,JSON.stringify({width,alignment}));

 assert.equal(await p.locator('#recipe-form [name=name]').inputValue(),'Orientation Draft');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Meals overflow at '+width+'×'+height);
 await p.locator('#recipe-form [name=kcal]').fill('120');
 assert.equal(await p.locator('#recipe-form [name=kcal]').inputValue(),'120');
}
await p.locator('[data-recipe-cancel]').click();
for(const [width,height] of [[390,844],[844,390],[768,1024],[1024,768],[1440,900]]){
 await p.setViewportSize({width,height});
 await p.locator('.meal-board [data-board=tab][data-value=Favorites]').click();
 assert.equal(await p.locator('.meal-board #food-favorites').isVisible(),true);
 await p.locator('.meal-board [data-board=tab][data-value=Recipes]').click();
 await p.locator('.meal-board [data-board=pick]').filter({hasText:'Ingredient Recipe'}).waitFor();
 assert.equal(await p.locator('[data-recipe-start=manual]').isVisible(),true);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
}
// Equal panel dimensions must survive every Saved tab and card view.
for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1440,900]]){
 await p.setViewportSize({width,height});
 for(const tab of ['All','Favorites','Recipes','Routine']){
   await p.locator('.meal-board [data-board=tab][data-value='+tab+']').click();
   for(const mode of ['scroller','grid','list']){
     await p.locator('.meal-board [data-board=view][data-value='+mode+']').click();
     const sizes=await p.locator('.meal-board').evaluate(el=>{const a=el.querySelector('.meal-search-panel').getBoundingClientRect(),b=el.querySelector('.planner-pool:not(.meal-search-panel)').getBoundingClientRect(),content=el.querySelector('.meal-saved-content');return {w:Math.abs(a.width-b.width),h:Math.abs(a.height-b.height),scroll:getComputedStyle(content).overflowY,hidden:getComputedStyle(content).scrollbarWidth==='none'||getComputedStyle(content,'::-webkit-scrollbar').display==='none'}});
     assert.ok(sizes.w<=1&&sizes.h<=1&&sizes.scroll==='auto'&&sizes.hidden,JSON.stringify({width,height,tab,mode,sizes}));
   }
 }
}
await p.locator('.meal-board [data-board=tab][data-value=Recipes]').click();
await p.locator('.meal-board [data-board=view][data-value=scroller]').click();
await p.setViewportSize(originalMealViewport);
ok(kind+' equal Search and Saved geometry across tabs, views and orientations');
// Compact search controls: real pointer holds, file chooser, camera permission,
// settings persistence and cancellation. Keep the native picker user-activated.
const scan=p.locator('#scan'),opt=p.locator('#food-search-options-toggle');
assert.equal(await p.locator('.meal-search-panel .planner-head .food-unit-toggle').count(),1);
assert.equal(await p.locator('.meal-search-panel .photo-scan').count(),0);
assert.equal(await p.locator('#scan-image').isVisible(),false);
assert.equal(await p.locator('#scanarea video').count(),0);
assert.equal(await scan.getAttribute('data-scan-mode'),'camera');
await scan.click();assert.equal(await scan.getAttribute('data-scan-mode'),'upload');
await scan.click();assert.equal(await scan.getAttribute('data-scan-mode'),'camera');
const optionsBefore=await opt.getAttribute('aria-expanded');await opt.click();assert.notEqual(await opt.getAttribute('aria-expanded'),optionsBefore);await opt.click();assert.equal(await opt.getAttribute('aria-expanded'),optionsBefore);
await scan.click();const chooserPromise=p.waitForEvent('filechooser');await scan.hover();await p.mouse.down();await p.waitForTimeout(310);await p.mouse.up();const chooser=await chooserPromise;assert.ok(chooser);assert.equal(await scan.getAttribute('data-scan-mode'),'upload');
await scan.click();assert.equal(await scan.getAttribute('data-scan-mode'),'camera');
await p.evaluate(()=>{window.__barcodeCameraCalls=0;Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{window.__barcodeCameraCalls++;throw Error('Test camera permission denied')}}})});
await scan.hover();await p.mouse.down();await p.waitForFunction(()=>window.__barcodeCameraCalls===1);await p.mouse.up();assert.equal(await p.evaluate(()=>window.__barcodeCameraCalls),1);assert.equal(await scan.getAttribute('data-scan-mode'),'camera');
await p.locator('.meal-board > .planner-head [data-board=settings]').click();await p.locator('dialog [name=barcodeHoldSeconds]').fill('0.5');await p.locator('dialog button[type=submit]').click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).boardPrefs.barcodeHoldMs),500);
await scan.hover();await p.mouse.down();await p.waitForTimeout(300);await p.mouse.up();assert.equal(await scan.getAttribute('data-scan-mode'),'upload');
await scan.click();await p.locator('.meal-board > .planner-head [data-board=settings]').click();await p.locator('dialog [name=barcodeHoldSeconds]').fill('0.25');await p.locator('dialog button[type=submit]').click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).boardPrefs.barcodeHoldMs),250);
ok(kind+' compact Search and configurable barcode tap/hold');
for(const legacy of ['food','meals']){await p.evaluate(hash=>location.hash=hash,legacy);await p.waitForFunction(()=>location.hash==='#today'&&document.documentElement.dataset.page==='today');assert.equal(await p.locator('.aurora-home .meal-board #search').count(),1)}ok(kind+' Home-only Meals, legacy routes and orientation parity');


assert.equal(await p.getByRole('button',{name:'Fitness',exact:true}).count(),0);await p.locator('nav [data-page=today]').click();await p.locator('#fitness-discovery').waitFor();assert.equal(await p.locator('.aurora-home #fitness-workouts .workout-board > .fitness-search-window #fitness-discovery').count(),1);await p.locator('.fit-anatomy-controls .fit-global-toolbar .fit-facet-trigger').first().waitFor();assert.deepEqual(await p.locator('.fit-anatomy-controls .fit-global-toolbar .fit-facet-trigger').evaluateAll(es=>es.map(e=>e.dataset.value)),['equipment','position','advanced']);assert.deepEqual(await p.locator('.fit-top-actions > button').evaluateAll(es=>es.map(e=>e.dataset.fit)),['clear','info']);assert.equal(await p.locator('.fit-map-panel.fit-split').count(),1);await p.locator('[data-fit=layout-toggle]').click();assert.equal(await p.locator('#fitness-discovery[data-fitness-expanded]').count(),1);assert.equal(await p.locator('[data-fit=model-toggle],[data-fit=workouts],[data-fit=search-tab]').count(),0);assert.equal(await p.locator('[data-fit=movement-reset]').count(),0);await p.locator('.fit-top-actions [data-fit=info]').click();const exerciseGuide=p.locator('dialog.fit-guide');await exerciseGuide.locator('[data-guide-saved]').click();await exerciseGuide.waitFor({state:'detached'});await p.locator('.fit-top-actions [data-fit=info]').click();assert.equal(await exerciseGuide.locator('[data-guide-saved]').textContent(),'Show All Exercises');await exerciseGuide.locator('[data-guide-close]').last().click();await exerciseGuide.waitFor({state:'detached'});await p.locator('.fit-top-actions [data-fit=clear]').click();await p.locator('.fit-top-actions [data-fit=info]').click();assert.equal(await exerciseGuide.locator('[data-guide-saved]').textContent(),'Show Saved Exercises Only');await exerciseGuide.locator('[data-guide-close]').last().click();await exerciseGuide.waitFor({state:'detached'});await p.locator('[data-fit=layout-toggle]').click();assert.equal(await p.locator('#fitness-discovery[data-fitness-expanded]').count(),0);assert.equal(await p.locator('#moveform,#plan,.training-hero').count(),0);assert.ok(await p.locator('.planner-page .workout-board').count());await p.locator('#fitness-workouts').scrollIntoViewIfNeeded();assert.equal(await p.getByRole('heading',{name:'Activity history'}).count(),0);assert.equal(await p.getByRole('heading',{name:'Programs',exact:true}).count(),0);assert.equal(await p.locator('#fitness-workouts > :not(.planner-page)').count(),0);await p.locator('#header-quick').click();assert.equal(await p.locator('[data-quick-action=move]').count(),0);await p.getByRole('button',{name:'Close quick log'}).click();for(const legacy of ['move','workouts','fitness']){await p.evaluate(h=>location.hash=h,legacy);await p.waitForFunction(()=>location.hash==='#today'&&document.documentElement.dataset.page==='today');assert.equal(await p.locator('.aurora-home #fitness-discovery').count(),1)}ok(kind+' Home-only workouts, preserved discovery and legacy route redirects');
await p.getByRole('button',{name:'Progress',exact:true}).click();await p.locator('#weight [name=kg]').fill('70');await p.locator('#weight button').click();await p.getByText('70 kg',{exact:true}).waitFor();ok(kind+' progress measurement');await p.locator('#wellness [name=sleep]').fill('7.5');await p.locator('#wellness [name=steps]').fill('4200');await p.locator('#wellness button').click();await p.getByText('7.5 h · 4,200 steps',{exact:true}).waitFor();ok(kind+' wellness logging');
await p.reload();await p.getByText('70 kg',{exact:true}).waitFor();assert.equal(await p.locator('html').getAttribute('data-app-ready'),'true');assert.equal(await p.locator('html').getAttribute('data-theme'),'ocean');ok(kind+' local persistence');
// The daily reset affects only the selected date's food journal, not the
// templates, slots, activity, water or previous dates. Test visible settings.
await p.locator('nav [data-page=today]').click();
await p.locator('.hero-tab-counter').waitFor();
assert.match(await p.locator('.hero-tab-counter').textContent(),/^-?\d+\.\d$/);
assert.equal(await p.locator('[data-reset-daily-tabs]').count(),1);
await p.getByRole('button',{name:'Open profile and preferences'}).click();
await p.locator('.account-tabs [data-account-tab=settings]').click();
const counterSettings=p.locator('#tab-counter-preferences');
assert.equal(await counterSettings.locator('[name=tabMode]').inputValue(),'decimal');
assert.equal(await counterSettings.locator('[name=showDailyReset]').isChecked(),true);
await counterSettings.locator('[name=tabMode]').selectOption('whole');await counterSettings.locator('[name=showDailyReset]').uncheck();await counterSettings.locator('button[type=submit]').click();
await p.getByRole('button',{name:'Close account'}).click();
assert.match(await p.locator('.hero-tab-counter').textContent(),/^-?\d+$/);assert.equal(await p.locator('[data-reset-daily-tabs]').count(),0);
await p.reload();await p.locator('.hero-tab-counter').waitFor();assert.equal(await p.locator('[data-reset-daily-tabs]').count(),0);assert.match(await p.locator('.hero-tab-counter').textContent(),/^-?\d+$/);
await p.getByRole('button',{name:'Open profile and preferences'}).click();await p.locator('.account-tabs [data-account-tab=settings]').click();
await counterSettings.locator('[name=tabMode]').selectOption('decimal');await counterSettings.locator('[name=showDailyReset]').check();await counterSettings.locator('button[type=submit]').click();await p.getByRole('button',{name:'Close account'}).click();
const reset=p.locator('[data-reset-daily-tabs]');assert.equal(await reset.isEnabled(),true);
const beforeReset=await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')));
p.once('dialog',d=>d.dismiss());await reset.click();assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).foods),beforeReset.foods);
p.once('dialog',d=>d.accept());await reset.click();
assert.equal(await p.locator('.hero-tab-counter').textContent(),'20.0');assert.equal(await reset.isDisabled(),true);
const afterReset=await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')));
assert.equal(afterReset.foods.length,0);for(const key of ['meals','boardSlots','moves','water','weights','wellness','target'])assert.deepEqual(afterReset[key],beforeReset[key],key);
await p.getByRole('button',{name:'Progress',exact:true}).click();
ok(kind+' daily TAB tenths, preference persistence, cancelled and confirmed reset');
assert.deepEqual(errors,[]);ok(kind+' no runtime errors');
if(kind==='Chromium'){await p.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return r?.active?.state==='activated'&&!!navigator.serviceWorker.controller},{},{timeout:20000}).catch(async e=>{const state=await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {installing:r?.installing?.state,waiting:r?.waiting?.state,active:r?.active?.state,controller:navigator.serviceWorker.controller?.state}});throw Error('Offline shell failed to activate: '+JSON.stringify(state),{cause:e})});await ctx.setOffline(true);await p.reload();await p.getByText('70 kg',{exact:true}).waitFor();ok(kind+' offline reload');await ctx.setOffline(false)}
await ctx.close();

if(kind==='Chromium'){
 const authCtx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});try{
 const a=await authCtx.newPage(),errors=[];a.on('pageerror',e=>errors.push(e.message));
 const nonce='a'.repeat(32),verifier='b'.repeat(43);
 // Intercept only the real identity client's HTTP boundary in this isolated
 // browser context. This avoids network/CORS dependencies without bypassing
 // token exchange, account verification, journal synchronization or rendering.
 await a.addInitScript(({nonce,verifier})=>{
  const nativeFetch=window.fetch.bind(window),project='https://tbrqqjrzknhdnwcpkqro.supabase.co';let cloud=JSON.parse(sessionStorage.getItem('fixture.cloud')||'null'),rev=Number(sessionStorage.getItem('fixture.rev')||0);
  window.__authFixture=JSON.parse(sessionStorage.getItem('fixture.trace')||'null')||{exchanged:0,requests:[],failure:null};
  if(location.search.includes('metabolic_oauth')&&!location.search.includes('error='))localStorage.setItem('metabolic.oauth.verifier.v2',JSON.stringify({nonce,verifier,started:Date.now()}));
  window.fetch=async(input,init={})=>{
   const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.origin!==project)return nativeFetch(input,init);
   const body=init.body?JSON.parse(init.body):null;let data,status=200;window.__authFixture.requests.push(u.pathname+(u.searchParams.get('grant_type')?'?grant_type='+u.searchParams.get('grant_type'):''));
   if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='pkce'){
    if(body?.auth_code!=='fixture-code'||body?.code_verifier!==verifier){window.__authFixture.failure='PKCE mismatch';return new Response('{}',{status:400})}
    window.__authFixture.exchanged++;data={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}
   }else if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='refresh_token'){if(body?.refresh_token!=='fixture-refresh')return new Response('{}',{status:401});data={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}}
   else if(u.pathname==='/auth/v1/user')data={id:'fixture-user',email:'fixture@example.invalid',is_anonymous:false};
   else if(u.pathname==='/rest/v1/rpc/metabolic_read'){await new Promise(resolve=>setTimeout(resolve,500));data={revision:rev,journal:cloud}}
   else if(u.pathname==='/rest/v1/rpc/metabolic_write'){if(body.expected_revision!==rev)data={saved:false};else {cloud=body.payload;data={saved:true,revision:++rev};sessionStorage.setItem('fixture.cloud',JSON.stringify(cloud));sessionStorage.setItem('fixture.rev',String(rev))}}
   else{status=400;data={error_code:'unexpected_fixture_request'}}
   sessionStorage.setItem('fixture.trace',JSON.stringify(window.__authFixture));return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}})
  };
 },{nonce,verifier});
 await a.goto(base+'/?metabolic_oauth='+nonce+'&code=fixture-code',{waitUntil:'domcontentloaded'});try{await a.getByRole('heading',{name:'Welcome from Somniel'}).waitFor({timeout:15000})}catch(e){console.error('Callback diagnostic',await a.evaluate(()=>({status:document.documentElement.dataset.syncStatus,fixture:window.__authFixture,heading:document.querySelector('main h1')?.textContent,mainVisible:!!document.querySelector('main')?.getClientRects().length,ready:document.readyState,path:location.pathname,hasTitle:!!document.getElementById('app-page-title'),hasTheme:!!document.querySelector('meta[name=theme-color]')})));throw e}
 assert.equal(await a.evaluate(()=>window.__authFixture.exchanged),1);assert.equal(await a.evaluate(()=>window.__authFixture.requests.includes('/auth/v1/token?grant_type=refresh_token')),false,'successful callback must not immediately rotate the new refresh token');assert.equal(await a.locator('meta[name=theme-color]').count(),1);assert.equal(await a.locator('#metabolic-setup').count(),1);assert.equal(await a.locator('html').getAttribute('data-app-ready'),'true');await a.waitForFunction(()=>document.documentElement.dataset.syncStatus==='Synced');assert.equal(await a.locator('header.horizon-header').count(),1);assert.equal(await a.locator('main#main').count(),1);assert.equal(await a.locator('meta[name=metabolic-ui]').getAttribute('content'),'aurora-r7');assert.equal(await a.locator('#metabolic-setup').count(),1);assert.equal(await a.evaluate(()=>location.search),'');assert.equal(await a.evaluate(()=>localStorage.getItem('metabolic.oauth.verifier.v2')),null);assert.deepEqual(errors,[]);ok('Chromium authenticated callback renders first-login questionnaire, even in replacement tab fixture');
 await a.goto(base+'/?metabolic_oauth='+nonce+'&error=oauth_failed');await a.locator('#auth-recovery').waitFor();assert.equal(await a.locator('.aurora-hero').count(),1);assert.equal(await a.locator('meta[name=theme-color]').count(),1);assert.equal(await a.locator('header.horizon-header').count(),1);await a.getByRole('button',{name:'Open Account',exact:true}).click();await a.locator('.account-status[data-sync-label]').waitFor();assert.equal(await a.locator('html[data-sync-label]').count(),0);await a.getByRole('button',{name:'Close account'}).click();ok('Chromium rejected callback keeps dashboard visible and shows recovery');
 }finally{await authCtx.close()}
}

// Reproduce the reported compact card, plus a two-line muscle label and a
// stacked workout, using real persisted data and the real app renderer.
const cardCtx=await browser.newContext({viewport:{width:360,height:740},reducedMotion:'reduce'});
try{
 const cp=await cardCtx.newPage();
 await cp.addInitScript(()=>{
  const x={id:'layout-hammer',name:'Alternate Hammer Curl',category:'strength',equipment:'dumbbell',level:'beginner',mechanic:'isolation',primaryMuscles:['biceps'],secondaryMuscles:['forearms','shoulders']};
  const y={...x,id:'layout-long',name:'Long Primary Fixture',primaryMuscles:['middle back','traps'],secondaryMuscles:['lower back']};
  const d=new Date(),date=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  localStorage.setItem('metabolic-v1',JSON.stringify({uiRevision:7,exercisePool:[x,y],boardSlots:[{id:'layout-deck',kind:'workout',date,label:'Workout 1',plannedExercises:[{name:x.name,exerciseId:x.id,exercise:x,minutes:10,intensity:'moderate'},{name:y.name,exerciseId:y.id,exercise:y,minutes:10,intensity:'moderate'}]}],boardPrefs:{workoutView:'scroller'}}));
 });
 await cp.goto(base);await cp.locator('html[data-app-ready=true]').waitFor({state:'attached'});
 const board=cp.locator('.workout-board').first();
 const geometry=async card=>{
  await card.scrollIntoViewIfNeeded();
  const g=await card.evaluate(el=>{
   const panel=el.querySelector('.exercise-tcg-muscle'),footer=el.querySelector(':scope > .tcg-footer'),action=footer.querySelector('button'),art=el.querySelector('.exercise-tcg-art');
   const rect=n=>n.getBoundingClientRect(),c=rect(el),p=rect(panel),f=rect(footer),a=rect(action);
   const columns=[...panel.querySelectorAll('.tcg-muscle-column')].map(col=>{const label=col.querySelector('.tcg-micro-label'),value=col.querySelector('b');const text=[label,value].map(n=>{const range=document.createRange();range.selectNodeContents(n);return [...range.getClientRects()].map(r=>r.toJSON())});return {label:label.textContent,value:value.textContent,bounds:rect(col).toJSON(),text};});
   return {value:columns[0].value,columns,position:getComputedStyle(action).position,width:c.width,height:c.height,primary:p.toJSON(),footer:f.toJSON(),action:a.toJSON(),card:c.toJSON(),art:rect(art).toJSON()};
  });
  const inside=(outer,inner)=>inner.left>=outer.left-.6&&inner.right<=outer.right+.6&&inner.top>=outer.top-.6&&inner.bottom<=outer.bottom+.6;
  assert.equal(g.columns.length,2);assert.deepEqual(g.columns.map(c=>c.label),['Primary','Secondary']);
  assert.ok(g.columns.every(c=>inside(g.primary,c.bounds)&&c.text.every(rs=>rs.length&&rs.every(t=>inside(c.bounds,t)))),JSON.stringify(g));
  assert.ok(Math.abs(g.columns[0].bounds.top-g.columns[1].bounds.top)<1&&Math.abs(g.columns[0].bounds.right-g.columns[1].bounds.left)<1,JSON.stringify(g));
  assert.ok(g.primary.bottom<=g.footer.top+.6&&inside(g.footer,g.action)&&inside(g.card,g.footer)&&g.position==='static',JSON.stringify(g));
  return g;
 };
 for(const mode of ['scroller','grid','list']){
  await board.locator('[data-board=view][data-kind=workout][data-value='+mode+']').click();
  const hammer=board.locator('[data-exercise-card=layout-hammer]'),long=board.locator('[data-exercise-card=layout-long]');
  await hammer.waitFor();const g=await geometry(hammer);assert.equal(g.value,'Biceps');assert.equal(g.columns[1].value,'Forearms');const l=await geometry(long);assert.equal(l.value,'Middle Back +1');assert.equal(l.columns[1].value,'Lower Back');
  if(mode!=='list'){assert.ok(Math.abs(g.width-94.5)<1,JSON.stringify(g));assert.ok(Math.abs(g.height-150)<1,JSON.stringify(g));assert.ok(g.primary.height<33,JSON.stringify(g));assert.ok(l.primary.height>g.primary.height,JSON.stringify(l));assert.ok(Math.abs((g.art.height-l.art.height)-(l.primary.height-g.primary.height))<1,JSON.stringify({g,l}));}
 }
 await board.locator('.workout-face-card').waitFor();assert.ok(await board.locator('.workout-face-card .deck-highlight').count()>0);await board.locator('[data-board=deck-face][data-id=layout-deck]').click();await geometry(board.locator('[data-deck-card=layout-deck]'));
 ok(kind+' compact Primary and Secondary columns fit; all recovered height goes to artwork; separate star/return footer across pool layouts and deck');
}finally{await cardCtx.close()}

// Exercise the source-label renderer with the reported flat USDA description
// and explicit metadata for every other favorite type. No external provider
// or existing journal data is needed.
const sourceCtx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
try{
 const fp=await sourceCtx.newPage();
 const fixture={items:[{id:'source-mac',name:'Big Mac (McDonalds)',source:'USDA FNDDS 2021-2023',market:'united-states',basisUnit:'g',nutrients:{kcal:250},portions:[{label:'1 Burger',amount:214,unit:'g',kind:'source'}]},{id:'source-rice',name:'Distributor, Shop B, Cafe A, Brand C, Rice (Indonesia) (Cooked)',source:'Fixture Database',market:'indonesia',otherSource:'Distributor',stores:['Shop B'],restaurant:'Cafe A',brand:'Brand C',basisUnit:'g',nutrients:{kcal:130},portions:[]}],taxonomy:[]};
 fixture.items.push(...Array.from({length:18},(_,i)=>({id:'scroll-fixture-'+i,name:'Scroll Sample '+String(i+1).padStart(2,'0'),source:'Fixture Database',market:'united-states',basisUnit:'g',nutrients:{kcal:100+i},portions:[]})));
 await fp.route('**/catalog.json',r=>r.fulfill({json:fixture}));
 await fp.goto(base);await fp.locator('html[data-app-ready=true]').waitFor();await fp.locator('.aurora-home .meal-board #search').waitFor();await fp.locator('.meal-board [data-board=tab][data-value=Favorites]').click();if(await fp.locator('#food-search-options-toggle').getAttribute('aria-expanded')==='false')await fp.locator('#food-search-options-toggle').click();await fp.locator('#search [name=source]').selectOption('usda');await fp.locator('#search [name=q]').fill('Big Mac');
 const row=fp.locator('#results .food-compact-result').first();await row.locator('.food-result-title b').waitFor();assert.equal(await row.locator('.food-result-title b').textContent(),'Big Mac');assert.deepEqual(await row.locator('.food-result-chips button').allTextContents(),['United States',"McDonald's"]);
 const mac=row.getByRole('button',{name:"Restaurant: McDonald's",exact:true});await mac.click();assert.equal(await mac.getAttribute('aria-pressed'),'true');assert.equal(await fp.locator('#food-favorites [data-favorite-group=restaurant] [data-food-favorite-open]').textContent(),"McDonald'sUnited States");await mac.click();assert.equal(await mac.getAttribute('aria-pressed'),'false');
 await fp.locator('#search [name=q]').fill('rice');await fp.waitForFunction(()=>document.querySelector('#results .food-result-title b')?.textContent==='Rice (Cooked)');assert.deepEqual(await row.locator('.food-result-chips button').allTextContents(),['Indonesia','Distributor','Shop B','Cafe A','Brand C']);
 for(const type of ['Market: Indonesia','Other Source: Distributor','Store: Shop B','Restaurant: Cafe A','Brand: Brand C']){const chip=row.getByRole('button',{name:type,exact:true});await chip.click();assert.equal(await chip.getAttribute('aria-pressed'),'true');await chip.click();assert.equal(await chip.getAttribute('aria-pressed'),'false')}
 ok(kind+' clean food title and all five directly favoritable source labels');
 // Measure actual geometry before and after a long result list, including
 // options and source chips; result contents must not resize Meals.
 await fp.locator('#search [name=q]').fill('');
 for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1280,900]]){
   await fp.setViewportSize({width,height});
   await fp.locator('#search [name=q]').fill('');
   // A viewport resize in WebKit can complete before text reflow and grid
   // geometry have settled. Require a stable empty state before typing.
   await fp.waitForFunction(()=>document.querySelectorAll('#results .food-compact-result').length===0);
   await fp.evaluate(()=>document.fonts.ready.then(()=>true));
   const measure=()=>fp.locator('.meal-board').evaluate(async el=>{
     const read=()=>{const size=e=>{const r=e.getBoundingClientRect();return [r.width,r.height]};return {board:size(el)[1],search:size(el.querySelector('.meal-search-panel'))[1],width:size(el)[0],children:Array.from(el.children,size)}};
     let prior=read(),stable=0;
     for(let frame=0;frame<90;frame++){
       await new Promise(resolve=>requestAnimationFrame(resolve));
       const current=read();
       if(JSON.stringify(prior)===JSON.stringify(current)){if(++stable>=4)return current}else stable=0;
       prior=current;
     }
     throw Error('Meals layout never settled: '+JSON.stringify(prior));
   });
   const before=await measure();
   await fp.locator('#search [name=q]').fill('Scroll Sample');
   await fp.waitForFunction(()=>document.querySelectorAll('#results .food-compact-result').length>=10);
   const after=await measure();assert.ok(Math.abs(before.board-after.board)<=1&&Math.abs(before.search-after.search)<=1&&Math.abs(before.width-after.width)<=1&&before.children.every((size,i)=>size.every((value,j)=>Math.abs(value-after.children[i][j])<=1)),JSON.stringify({width,before,after}));
   const geom=await fp.locator('#results').evaluate(el=>{const r=el.querySelector('.food-compact-result'),a=r.querySelector('[data-food-quantity]').getBoundingClientRect(),b=r.querySelector('[data-result]').getBoundingClientRect();return {scroll:el.scrollHeight>el.clientHeight,hidden:getComputedStyle(el).scrollbarWidth==='none'||getComputedStyle(el,'::-webkit-scrollbar').display==='none',row:r.getBoundingClientRect().height,quantity:a.width,add:b.width,tracks:getComputedStyle(r).gridTemplateRows.split(' ').length}});
   assert.ok(geom.scroll&&geom.hidden&&geom.tracks===3&&geom.row<=65&&geom.quantity<=27&&geom.add<=24,JSON.stringify({width,geom}));
   await fp.locator('#results').evaluate(el=>el.scrollTop=el.scrollHeight);
   assert.ok(await fp.locator('#results').evaluate(el=>el.scrollTop>0));
   await fp.locator('#search [name=q]').fill('');await fp.waitForFunction(()=>document.querySelectorAll('#results .food-compact-result').length===0);
   const cleared=await measure();assert.ok(Math.abs(cleared.board-before.board)<=1&&Math.abs(cleared.search-before.search)<=1,JSON.stringify({width,before,cleared}));
 }
 ok(kind+' fixed Meals height, hidden internal scrolling and three-row compact food results');

}finally{await sourceCtx.close()}
const desktop=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});const dp=await desktop.newPage();await dp.goto(base);await dp.locator('html[data-app-ready=true]').waitFor({state:'attached'});
const previewMode=await dp.locator('meta[name=metabolic-preview]').getAttribute('content');
if(previewMode==='disabled'){assert.equal(await dp.locator('#dev-preview-toggle,.dev-preview-stage').count(),0);ok(kind+' production developer preview is disabled');
// Test the optional developer feature independently of the production flag.
await desktop.route(url=>url.origin===base&&url.pathname==='/',async route=>{if(!route.request().isNavigationRequest())return route.continue();const response=await route.fetch();const body=await response.text();await route.fulfill({response,body:body.replace('name="metabolic-preview" content="disabled"','name="metabolic-preview" content="enabled"')})});await dp.reload();await dp.locator('html[data-app-ready=true]').waitFor({state:'attached'});}
else assert.equal(previewMode,'enabled');
await dp.getByRole('button',{name:'Mobile view'}).click();assert.equal(await dp.locator('body>main').evaluate(el=>el.inert&&getComputedStyle(el).visibility==='hidden'),true);const fr=dp.frameLocator('.dev-preview-stage iframe');await fr.getByRole('heading',{name:'Make today count.'}).waitFor();await fr.locator('html[data-app-ready=true]').waitFor({state:'attached'});assert.equal(await fr.locator('html').evaluate(el=>el.ownerDocument.defaultView.innerWidth),390);assert.equal(await fr.locator('#dev-preview-toggle').count(),0);assert.equal(await fr.locator('html').evaluate(el=>getComputedStyle(el).scrollbarWidth==='none'||getComputedStyle(el,'::-webkit-scrollbar').display==='none'),true);await fr.getByRole('button',{name:'Quick log'}).click();await fr.getByRole('heading',{name:'What are you tracking?'}).waitFor();await fr.getByRole('button',{name:'Close quick log'}).click();await fr.locator('[data-water-open]').click();await fr.locator('.water-dialog [name="quick-mode"][value="entry"]').check();await fr.locator('.water-dialog [data-unit]').selectOption('mL');await fr.locator('.water-dialog [data-amount]').fill('250');await fr.locator('.water-dialog [data-plus]').click();await fr.locator('[data-water-open]').getByText(/^250\s*\/\s*[\d,]+$/).waitFor();await dp.reload();await dp.getByRole('button',{name:'Desktop view'}).waitFor();await fr.locator('[data-water-open]').getByText(/^250\s*\/\s*[\d,]+$/).waitFor();await dp.setViewportSize({width:800,height:900});await dp.getByRole('button',{name:'Desktop view'}).waitFor();assert.equal(await dp.locator('.dev-preview-stage iframe').count(),1);await dp.setViewportSize({width:1280,height:900});await Promise.all([dp.waitForEvent('load'),dp.getByRole('button',{name:'Desktop view'}).click()]);await dp.getByRole('button',{name:'Mobile view'}).waitFor();await dp.locator('[data-water-open]').getByText(/^250\s*\/\s*[\d,]+$/).waitFor();ok(kind+' real mobile preview and return');await desktop.close();
}finally{await browser.close()}}
console.log('Total browser checks: '+pass);
}finally{server.kill()}
