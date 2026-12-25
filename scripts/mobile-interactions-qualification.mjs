import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const origin='http://127.0.0.1:18894';
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'18894'},stdio:'inherit'});
let browser;
try {
 for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===79)throw Error('Server unavailable');await new Promise(r=>setTimeout(r,150))}
 browser=await chromium.launch(process.env.METABOLIC_TEST_CHROMIUM?{executablePath:process.env.METABOLIC_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader']}:undefined);
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
 const p=await context.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/exercises.json',r=>r.fulfill({json:{source:'Fixture',items:[{id:'a',name:'Barbell Row',equipment:'barbell',category:'strength',level:'beginner',force:'pull',mechanic:'compound',primaryMuscles:['middle back'],secondaryMuscles:['biceps','lower back']}]}}));
 await p.goto(origin+'/#today');await p.locator('html[data-app-ready=true]').waitFor({state:'attached'});
 const cdp=await context.newCDPSession(p);
 const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 async function tap(locator){await locator.tap()}
 const centered=()=>p.evaluate(()=>{const mid=document.documentElement.clientWidth/2;const rect=s=>{const e=document.querySelector(s),range=document.createRange();range.selectNodeContents(e);const r=range.getBoundingClientRect();return {delta:Math.abs((r.left+r.right)/2-mid),left:r.left,right:r.right}};return {title:rect('#app-page-title'),subtitle:rect('.aurora-brand small'),reset:!!document.querySelector('.counter-daily-reset'),width:document.documentElement.clientWidth}});
 for(const width of [320,360,390,430,768,1024]){await p.setViewportSize({width,height:844});const g=await centered();assert.ok(g.title.delta<=1&&g.subtitle.delta<=1,JSON.stringify(g));assert.ok(g.reset)}
 await p.setViewportSize({width:390,height:844});
 await tap(p.getByRole('button',{name:'Open profile and preferences'}));await p.locator('.account-tabs [data-account-tab=settings]').click();await p.locator('#tab-counter-preferences [name=showDailyReset]').uncheck();await p.locator('#tab-counter-preferences button[type=submit]').click();await p.getByRole('button',{name:'Close account'}).click();
 for(const width of [320,390,430]){await p.setViewportSize({width,height:844});const g=await centered();assert.ok(!g.reset&&g.title.delta<=1&&g.subtitle.delta<=1,JSON.stringify(g))}
 await p.setViewportSize({width:390,height:844});console.log('PASS: actual header and subtitle text centered, reset on and off');
 await tap(p.getByRole('button',{name:'Set up your plan'}));await p.locator('#metabolic-setup [name=age]').waitFor();
 await p.locator('[name=sex]').selectOption('male');await p.locator('[name=age]').fill('30');await p.locator('[name=height]').fill('180');await p.locator('[name=weight]').fill('80');await p.locator('#metabolic-setup button[type=submit]').click();
 await p.locator('[name=routine]').selectOption('light');await p.locator('[name=exerciseMinutes]').fill('30');await p.locator('#metabolic-setup button[type=submit]').click();
 assert.ok(Number(await p.locator('[name=target]').inputValue())>0);await p.locator('#metabolic-setup button[type=submit]').click();await p.getByRole('button',{name:'Choose tracker shape'}).waitFor();await tap(p.getByRole('button',{name:'Choose tracker shape'}));await p.locator('.fruit-grid [data-shape=apple]').click();await p.locator('[data-shape-done]').click();
 assert.equal(await p.locator('.aurora-hero').getAttribute('data-shape'),'apple');console.log('PASS: direct TABs setup and tracker shape retained after setup');
 const drop=p.locator('.planner-week-builder [data-board=schedule-drop]').first();
 for(const type of ['Workout','Light','Rest']){
  const token=p.locator('.schedule-pool [data-id='+type+']');await token.scrollIntoViewIfNeeded();const a=await token.boundingBox(),b=await drop.boundingBox(),x=a.x+a.width*.5,y=a.y+a.height*.5,tx=b.x+b.width/2,ty=b.y+b.height/2;
  await send('touchStart',x,y);await send('touchMove',x,y-10);await send('touchMove',tx,ty);const ghost=await p.locator('.schedule-drag-preview').boundingBox();assert.ok(ghost&&Math.abs(ghost.x+ghost.width/2-tx)<=1&&Math.abs(ghost.y+ghost.height/2-ty)<=1,JSON.stringify({type,ghost,tx,ty}));await send('touchEnd');assert.equal(await drop.getAttribute('data-schedule-type'),type);
 }
 console.log('PASS: Workout, Light and Rest touch drag preview centered to 1 CSS pixel and all drops accepted');
 const favorites=p.locator('.meal-board .meal-pool-tabs [data-value=Favorites]');await favorites.click();
 async function swipeBlank(selector){
  const port=p.locator(selector);await port.evaluate(el=>el.scrollIntoView({block:'center'}));await p.waitForTimeout(100);
  const position=await port.evaluate(el=>{const r=el.getBoundingClientRect(),bad='button,a,input,select,textarea,summary,label,[data-drag-kind],[data-fit],[data-board],.planner-mini,.food-search-result,.food-compact-result';for(let y=Math.max(120,r.top+2);y<Math.min(innerHeight-150,r.bottom-2);y+=4){for(let x=r.left+2;x<r.right-2;x+=4){const e=document.elementFromPoint(x,y);if(e&&el.contains(e)&&!e.closest(bad))return {x,y,scroll:scrollY,down:scrollY<document.scrollingElement.scrollHeight-innerHeight-80}}}return null});
  assert.ok(position,'No usable noninteractive area in '+selector);const {x,y,scroll,down}=position,dy=down?-90:90;await send('touchStart',x,y);for(let i=1;i<=9;i++){await send('touchMove',x,y+dy*i/9);await p.waitForTimeout(17)}await send('touchEnd');await p.waitForTimeout(150);assert.ok(Math.abs(await p.evaluate(()=>scrollY)-scroll)>25,'Page did not scroll from '+selector+' '+JSON.stringify(position));
 }
 await swipeBlank('.meal-board .meal-saved-content');await swipeBlank('#fitness-workouts .workout-board>.planner-pool');console.log('PASS: page scroll by actual touch from blank Favorites and Workout Pool');
 const root=p.locator('#fitness-discovery'),toggle=root.locator('[data-fit=layout-toggle]');await toggle.scrollIntoViewIfNeeded();
 const transition=await root.evaluate(async e=>{
  const map=e.querySelector('#fitness-map'),before=e.getBoundingClientRect(),button=e.querySelector('[data-fit=layout-toggle]');
  const measure=async()=>{const widths=[];for(let i=0;i<80&&e.classList.contains('fit-layout-animating');i++){await new Promise(requestAnimationFrame);widths.push(e.getBoundingClientRect().height)}return widths};
  button.click();const grow=await measure();const expanded=e.getBoundingClientRect();button.click();const shrink=await measure();const after=e.getBoundingClientRect();
  // Reverse in-flight twice and verify clean final geometry and identity.
  button.click();await new Promise(requestAnimationFrame);button.click();await measure();
  return {before:before.height,expanded:expanded.height,after:after.height,grow,shrink,sameMap:map===e.querySelector('#fitness-map'),clean:!e.classList.contains('fit-layout-animating')&&!e.hasAttribute('data-fitness-expanded')};
 });
 assert.ok(transition.expanded>transition.before&&Math.abs(transition.after-transition.before)<=1&&transition.sameMap&&transition.clean,JSON.stringify(transition));
 assert.ok(transition.grow.some(v=>v>transition.before+2&&v<transition.expanded-2)&&transition.shrink.some(v=>v<transition.expanded-2&&v>transition.before+2),JSON.stringify(transition));console.log('PASS: interpolated anatomy expansion/collapse, rapid reversal, same map node',JSON.stringify(transition));
 await p.emulateMedia({reducedMotion:'reduce'});await toggle.evaluate(e=>e.click());assert.equal(await root.evaluate(e=>e.getAnimations().length),0);await toggle.evaluate(e=>e.click());assert.equal(await root.evaluate(e=>e.getAnimations().length),0);assert.deepEqual(errors,[]);console.log('PASS: reduced motion and no runtime errors');
 await context.close();
}finally{await browser?.close();server.kill()}
