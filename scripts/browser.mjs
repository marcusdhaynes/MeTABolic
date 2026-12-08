import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import {spawn} from 'node:child_process';
const port=18889, base='http://localhost:'+port;
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:'inherit'});
let pass=0;function ok(name){console.log('PASS '+name);pass++}
try{
for(let i=0;i<80;i++){try{const r=await fetch(base);if(r.ok)break}catch{}if(i===79)throw Error('server not started');await new Promise(r=>setTimeout(r,150))}
for(const [engine,kind] of [[chromium,'Chromium'],[firefox,'Firefox'],[webkit,'WebKit']]){
const browser=await engine.launch();try{
const ctx=await browser.newContext({viewport:{width:360,height:740},reducedMotion:'reduce'});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.getByRole('heading',{name:'Make today count.'}).waitFor();ok(kind+' app shell');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);ok(kind+' responsive width');
assert.equal(await p.locator('.week button').count(),7);const selectedDay=await p.locator('#date').inputValue();await p.getByRole('button',{name:'Previous week'}).click();assert.notEqual(await p.locator('#date').inputValue(),selectedDay);await p.locator('.datebar').getByRole('button',{name:'Today',exact:true}).click();assert.equal(await p.locator('#date').inputValue(),selectedDay);ok(kind+' calendar navigation');
const hitDock=()=>p.locator('nav button').evaluateAll(bs=>bs.every(b=>{const r=b.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit?.closest('button')===b}));assert.equal(await hitDock(),true,kind+' mobile dock must be above dashboard');await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight/2));assert.equal(await hitDock(),true,kind+' dock must remain clickable while scrolling');await p.evaluate(()=>window.scrollTo(0,0));ok(kind+' navigation hit testing');
assert.equal(await p.locator('meta[name=metabolic-ui]').getAttribute('content'),'forest-r3');assert.equal(await p.locator('.dashboard .hero').count(),1);assert.equal(await p.locator('.dashboard .metric').count(),4);assert.equal(await p.locator('html').evaluate(el=>getComputedStyle(el).getPropertyValue('--accent').trim()),'#c8f75a');ok(kind+' redesigned dashboard and palette');


await p.locator('nav [data-page=settings]').click();await p.locator('#target input').fill('2000');await p.locator('#target button').click();await p.getByRole('button',{name:'ocean',exact:true}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),'ocean');ok(kind+' goal and theme');
for(const theme of ['light','plum','forest','system','ocean']){await p.getByRole('button',{name:theme,exact:true}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),theme);assert.equal(await p.getByRole('button',{name:theme,exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}ok(kind+' complete theme switching');

await p.getByRole('button',{name:'Food',exact:true}).click();await p.locator('#manual [name=name]').fill('Test rice');await p.locator('#manual [name=kcal]').fill('200');await p.locator('#manual [name=grams]').fill('50');await p.locator('#manual [name=protein]').fill('5');await p.locator('#manual button').click();await p.getByText('Test rice',{exact:true}).waitFor();await p.locator('nav [data-page=today]').click();await p.getByText('100 kcal logged',{exact:true}).waitFor();assert.equal(await p.locator('.ring strong').textContent(),'19');ok(kind+' food and TAB calculation');await p.getByRole('button',{name:'Edit Test rice',exact:true}).click();await p.locator('dialog [name=grams]').fill('60');await p.getByRole('button',{name:'Save changes'}).click();await p.getByText('120 kcal logged',{exact:true}).waitFor();ok(kind+' food portion editing');
await p.getByRole('button',{name:'Food',exact:true}).click();await p.locator('#savemeal [name=name]').fill('Breakfast template');await p.locator('#savemeal button').click();await p.getByText('Breakfast template',{exact:true}).waitFor();await p.locator('[data-repeat-meal]').click();assert.equal(await p.getByText('Test rice',{exact:true}).count(),2);ok(kind+' meal reuse');
await p.locator('#search [name=source]').selectOption('local');await p.locator('#search [name=q]').fill('rice');await p.locator('#search button[type=submit],#search button.primary').first().click();await p.locator('#results [data-result]').waitFor();ok(kind+' local catalog');
await p.getByRole('button',{name:'Move',exact:true}).click();await p.locator('#moveform [name=name]').fill('Walk');await p.locator('#moveform [name=minutes]').fill('20');await p.locator('#moveform button').click();await p.getByText('Walk',{exact:true}).waitFor();ok(kind+' activity diary');await p.locator('#plan [name=name]').fill('Strength');await p.locator('#plan [name=exercise]').fill('Squat');await p.locator('#plan button').click();await p.locator('[data-plan]').click();assert.equal(await p.locator('#moveform [name=name]').inputValue(),'Squat');ok(kind+' workout template');
await p.getByRole('button',{name:'Progress',exact:true}).click();await p.locator('#weight [name=kg]').fill('70');await p.locator('#weight button').click();await p.getByText('70 kg',{exact:true}).waitFor();ok(kind+' progress measurement');await p.locator('#wellness [name=sleep]').fill('7.5');await p.locator('#wellness [name=steps]').fill('4200');await p.locator('#wellness button').click();await p.getByText('7.5 h · 4,200 steps',{exact:true}).waitFor();ok(kind+' wellness logging');
await p.reload();await p.getByText('70 kg',{exact:true}).waitFor();assert.equal(await p.locator('html').getAttribute('data-theme'),'ocean');ok(kind+' local persistence');
assert.deepEqual(errors,[]);ok(kind+' no runtime errors');
if(kind==='Chromium'){await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);await ctx.setOffline(true);await p.reload();await p.getByText('70 kg',{exact:true}).waitFor();ok(kind+' offline reload');await ctx.setOffline(false)}
await ctx.close();
}finally{await browser.close()}}
console.log('Total browser checks: '+pass);
}finally{server.kill()}
