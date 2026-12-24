import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import http from 'node:http';
import {versionShell} from './version-shell.mjs';
const dir=await mkdtemp(join(tmpdir(),'metabolic-upgrade-'));
let browser,server,secondDir,changedDir;let servedDir=dir;
try{
 await cp('public',dir,{recursive:true});
 const withAnatomy=process.argv.includes('--with-anatomy');
 const {version,cacheVersion,assets}=await versionShell(dir,'a'.repeat(40));
 if(withAnatomy)assert.ok(assets['anatomy-engine.mjs'],'must test the packaged original 3D engine');
 let upgraded=false,networkDown=false,blockedRequests=0,documentRequests=0;const legacyWorker="self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(e.request.url.endsWith('/app.mjs')||e.request.url.endsWith('/style.css'))e.respondWith(new Response('/* obsolete cached asset */',{headers:{'Content-Type':e.request.url.endsWith('.css')?'text/css':'text/javascript'}}))});";
 const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
 server=http.createServer(async(req,res)=>{if(networkDown){blockedRequests++;req.socket.destroy();return}try{const p=new URL(req.url,'http://localhost').pathname;if(p==='/'||p==='/index.html')documentRequests++;res.setHeader('Cache-Control','no-store');if(p==='/__shell-qualification-probe'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><a id="navigate" href="/?shell-qualification=installed">Open installed app</a>');return}if(!upgraded&&p==='/'){res.setHeader('Content-Type','text/html');res.end('<h1>Legacy</h1><script>navigator.serviceWorker.register("/sw.js")</script>');return}if(!upgraded&&p==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end(legacyWorker);return}const name=p==='/'?'index.html':p.slice(1);res.setHeader('Content-Type',types[extname(name)]||'application/octet-stream');res.end(await readFile(join(servedDir,name)))}catch{res.statusCode=404;res.end('not found')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch(withAnatomy?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{});const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});let p=await context.newPage();
 await p.goto(url);await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.evaluate(async()=>{localStorage.setItem('metabolic-v1',JSON.stringify({target:2100,uiRevision:7,theme:'calm'}));const c=await caches.open('metabolic-shell-v9:'+encodeURIComponent(location.origin+'/')+':old');await c.put(location.origin+'/index.html',new Response('<h1>Legacy</h1>'))});
 upgraded=true;await p.reload();await p.locator('html[data-app-ready=true]').waitFor();assert.equal(await p.locator('.aurora-home').count(),1);assert.equal(await p.locator('.brand-light').count(),0);assert.equal(await p.locator('html').getAttribute('data-theme'),'calm');assert.ok(await p.locator('.planner-calendar').count());assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
 assert.ok(await p.evaluate(name=>performance.getEntriesByType('resource').some(x=>x.name.endsWith('/'+name)),assets['app.mjs']));
 // ready can refer to the legacy worker, and cache cleanup alone does
 // not establish control. Probe the actual controlling worker, wait for
 // its activation to finish, then verify the new shell is cached.
 const waitForInstalledController=(page,expected=cacheVersion)=>page.waitForFunction(async expected=>{
  const controller=navigator.serviceWorker.controller;
  if(!controller||controller.state!=='activated')return false;
  const channel=new MessageChannel();
  const actual=await new Promise(resolve=>{
   const timer=setTimeout(()=>resolve(null),250);
   channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data?.build)};
   try{controller.postMessage({type:'METABOLIC_SHELL_VERSION'},[channel.port2])}catch{clearTimeout(timer);resolve(null)}
  });
  channel.port1.close();
  return actual===expected&&controller===navigator.serviceWorker.controller;
 },expected,{timeout:30000});
 await waitForInstalledController(p);
 await p.waitForFunction(async()=>!(await caches.keys()).some(k=>k.startsWith('metabolic-shell-v9:')),{},{timeout:30000});
 const cached=await p.evaluate(async({cacheVersion,assets,withAnatomy})=>{
  const name='metabolic-aurora-shell-v10:'+encodeURIComponent(location.origin+'/')+':'+cacheVersion;
  if(!(await caches.keys()).includes(name))return false;
  const cache=await caches.open(name);
  return (await Promise.all(['index.html',assets['app.mjs'],assets['style.css'],'media/workout-picker-approved-18101459.png',...(withAnatomy?[assets['anatomy-engine.mjs'],'anatomy-surface.glb','anatomy-vocabulary.json','anatomy-licenses.txt']:[])].map(path=>cache.match(new URL(path,location.origin+'/').href)))).every(response=>response?.ok);
 },{cacheVersion,assets,withAnatomy});
 assert.equal(cached,true,'controlling release must have its complete navigation and entry assets cached');
 // The legacy page above proved real migration and controlling-worker
 // identity. A fresh DevTools-created tab may begin its first navigation
 // before the browser associates it with the installed registration.
 // Establish control on a same-origin, uncached non-app document first,
 // then exercise an ordinary user-initiated navigation from that client.
 // The probe has no release marker, no worker registration and no app code.
 // A real cold new tab is independently tested below with the origin down.
 const legacyPage=p;p=await context.newPage();
 await p.goto(url+'__shell-qualification-probe',{waitUntil:'load'});
 await waitForInstalledController(p);
 const beforeNavigation=documentRequests;
 const [online]=await Promise.all([p.waitForNavigation({waitUntil:'load'}),p.locator('#navigate').click()]);
 const requireCachedNavigation=async(response,label,expected=cacheVersion)=>{
  assert.ok(response,label+' must have a document response');
  const marker=await response.headerValue('x-metabolic-shell');
  assert.equal(marker,expected,label+' must be served by the actual installed release; browser attribution='+response.fromServiceWorker());
 };
 await requireCachedNavigation(online,'ordinary online navigation');
 assert.equal(documentRequests,beforeNavigation,'installed navigation must not fetch a document from the origin');
 console.log('PASS controlled ordinary online navigation served exclusively by installed release');
 await p.locator('html[data-app-ready=true]').waitFor();
 assert.equal(await p.locator('meta[name=metabolic-build]').getAttribute('content'),'a'.repeat(40));
 await p.waitForFunction(()=>document.documentElement.dataset.controllingRelease==='a'.repeat(40),{},{timeout:15000});
 await legacyPage.close();
 // Retain three real reloads under a physically unreachable origin. A
 // worker-issued cache marker is stricter than a browser attribution flag:
 // it is never emitted by the HTTP server or the legacy worker.
 const reload=async (page,expected=cacheVersion)=>{
  const [response]=await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.evaluate(()=>{location.reload()})]);
  await requireCachedNavigation(response,'offline reload',expected);
  return response;
 };
 // No requests can succeed at the server, including uncached probes.
 networkDown=true;server.closeIdleConnections?.();
 const unavailable=await p.evaluate(async()=>{try{await fetch('./uncached-network-probe',{cache:'no-store'});return false}catch{return true}});
 assert.equal(unavailable,true,'origin must be genuinely unreachable');assert.ok(blockedRequests>0,'origin must reject a real request');
 const checkOffline=async page=>{
  await page.locator('html[data-app-ready=true]').waitFor();
  assert.equal(await page.locator('.aurora-home').count(),1);assert.equal(await page.locator('.brand-light').count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
  assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller?.state),'activated');
  assert.equal(await page.locator('meta[name=metabolic-build]').getAttribute('content'),'a'.repeat(40));
  assert.equal(documentRequests,beforeNavigation,'no document may be supplied by the origin during outage');
 };
 for(let i=0;i<3;i++){
  await reload(p);
  await checkOffline(p);
 }
 const fresh=await context.newPage(),response=await fresh.goto(url);
 await requireCachedNavigation(response,'offline new tab');
 await checkOffline(fresh);
 const indexed=await fresh.goto(url+'index.html?mobile-preview=1');
 await requireCachedNavigation(indexed,'offline direct index with query');
 await checkOffline(fresh);
 const artwork=await fresh.evaluate(async()=>{
  const r=await fetch('./media/workout-picker-approved-18101459.png');if(!r.ok)throw Error('Approved artwork unavailable offline');
  const hash=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 });
 assert.equal(artwork,'18101459a70f11422db323cd63d8c3bb13ca57e791daa0000fd1cd09933e901b','Offline must use the exact original approved bitmap');
 if(withAnatomy){
  // The first visit to Fitness takes place with the origin unreachable:
  // a cached dashboard alone must not pass if it substitutes the SVG body.
  await fresh.evaluate(()=>{location.hash='today';document.getElementById('fitness-workouts')?.scrollIntoView()});
  const map=fresh.locator('#fitness-map');
  await fresh.waitForFunction(()=>['ready','unavailable'].includes(document.querySelector('#fitness-map')?.dataset.meshStatus),{},{timeout:90000});
  assert.equal(await map.getAttribute('data-mesh-status'),'ready',await map.getAttribute('data-mesh-error')||'Original detailed 3D model must load from installed release');
  const canvas=map.locator('canvas.anatomy-mesh-canvas');
  assert.equal(await canvas.count(),1);
  assert.equal(await canvas.getAttribute('data-active-profile'),'original');
  assert.equal(await canvas.getAttribute('data-outline'),'muscle-part-id');
  assert.equal(await canvas.getAttribute('data-figures'),'1');
  console.log('PASS original pinned 3D anatomy on first Fitness visit after offline upgrade (no simplified fallback)');
  // Independently force the engine import to fail in a fresh browser
  // without service workers. The packaged UI must not show the old two-body SVG.
  networkDown=false;
  const broken=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  try{
   await broken.route('**/anatomy-engine-release-*.mjs',r=>r.abort());
   const page=await broken.newPage();await page.goto(url+'#today');
   await page.waitForFunction(()=>document.querySelector('#fitness-map')?.dataset.meshStatus==='unavailable');
   const bad=page.locator('#fitness-map');
   assert.equal(await bad.locator('canvas').count(),0);
   assert.equal(await bad.locator('.fitness-anatomy').count(),0,'Do not mount the unapproved fallback in a packaged build');
   assert.equal(await bad.locator('.approved-anatomy-retry').isVisible(),true);
   await broken.unroute('**/anatomy-engine-release-*.mjs');
   await bad.getByRole('button',{name:'Retry',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#fitness-map')?.dataset.meshStatus==='ready');
   assert.equal(await bad.locator('canvas').getAttribute('data-active-profile'),'original');
   console.log('PASS forced anatomy load failure never displays fallback; retry restores approved original');
  }finally{await broken.close()}
 }
 await fresh.close();
 // Compare complete production-packaged inputs too, including the original
 // anatomy bundle when this qualification is invoked after its build.
 secondDir=await mkdtemp(join(tmpdir(),'metabolic-next-'));
  await cp('public',secondDir,{recursive:true});
  const next=await versionShell(secondDir,'b'.repeat(40));
  assert.equal(next.version,version,'source-only commit must reuse immutable asset namespace');
  assert.notEqual(next.cacheVersion,cacheVersion,'worker cache remains source-specific');
  assert.deepEqual(next.assets,assets);
  let reusedBytes=0;
  for(const file of Object.values(assets)){const prior=await readFile(join(dir,file)),successor=await readFile(join(secondDir,file));assert.deepEqual(successor,prior,file+' changed on source-only commit');reusedBytes+=prior.length;}
  assert.equal((await readFile(join(secondDir,'index.html'),'utf8')).replaceAll('b'.repeat(40),'a'.repeat(40)),await readFile(join(dir,'index.html'),'utf8'),'only exact release provenance marker changes in index');
  assert.equal((await readFile(join(secondDir,'sw.js'),'utf8')).replaceAll('b'.repeat(40),'a'.repeat(40)).replaceAll(next.cacheVersion,cacheVersion),await readFile(join(dir,'sw.js'),'utf8'),'only source and cache identity change in worker');
  console.log('PASS source-only commit reuses every versioned module/style byte',reusedBytes,'B while exact worker source cache identity changes');
 if(!withAnatomy){
  networkDown=false;
  // A real open tab on release A must advance to B without a user reload.
  // While a draft exists the new worker may claim control, but the page
  // must not refresh until the draft is removed.
  await p.evaluate(()=>{const form=document.createElement('form');form.id='upgrade-draft-fixture';const input=document.createElement('input');form.append(input);document.body.append(form);input.value='unsaved';input.dispatchEvent(new Event('input',{bubbles:true}));input.focus()});
  servedDir=secondDir;
  await p.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()});
  await p.waitForFunction(()=>document.documentElement.dataset.releaseState==='pending-idle-refresh',{},{timeout:30000});
  await p.waitForTimeout(5500);
  assert.equal(await p.locator('meta[name=metabolic-build]').getAttribute('content'),'a'.repeat(40));
  assert.equal(await p.locator('#upgrade-draft-fixture input').inputValue(),'unsaved');
  await p.evaluate(()=>document.getElementById('upgrade-draft-fixture').remove());
  await p.waitForFunction(()=>document.querySelector('meta[name=metabolic-build]')?.content==='b'.repeat(40)&&document.documentElement.dataset.appReady==='true',{},{timeout:30000});
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
  assert.equal(await p.locator('[data-schedule-design=owner-blueprint-v3]').count(),1);
  await p.waitForFunction(()=>document.documentElement.dataset.controllingRelease==='b'.repeat(40),{},{timeout:15000});
  await waitForInstalledController(p,next.cacheVersion);
  // Change actual shell input bytes. Old immutable module names must stay
  // loadable from the old worker cache even when the new worker controls the
  // still-open tab and the network is physically unreachable.
  changedDir=await mkdtemp(join(tmpdir(),'metabolic-changed-'));
  await cp('public',changedDir,{recursive:true});
  const sourceCore=join(changedDir,'core.mjs');
  await writeFile(sourceCore,(await readFile(sourceCore,'utf8'))+'\n// Changed shell content qualification fixture\n');
  const changed=await versionShell(changedDir,'c'.repeat(40));
  assert.notEqual(changed.version,next.version);
  assert.notEqual(changed.cacheVersion,next.cacheVersion);
  for(const name of Object.keys(next.assets))assert.notEqual(changed.assets[name],next.assets[name],name+' stale immutable name');
  const oldCore=await readFile(join(secondDir,next.assets['core.mjs']),'utf8');
  assert.notEqual(await readFile(join(changedDir,changed.assets['core.mjs']),'utf8'),oldCore);
  await p.evaluate(()=>{const f=document.createElement('form');f.id='changed-draft-fixture';const i=document.createElement('input');f.append(i);document.body.append(f);i.value='unsaved-B';i.dispatchEvent(new Event('input',{bubbles:true}));i.focus()});
  servedDir=changedDir;
  await p.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()});
  await waitForInstalledController(p,changed.cacheVersion);
  await p.waitForFunction(()=>document.documentElement.dataset.releaseState==='pending-idle-refresh',{},{timeout:30000});
  assert.equal(await p.locator('meta[name=metabolic-build]').getAttribute('content'),'b'.repeat(40));
  assert.equal(await p.locator('#changed-draft-fixture input').inputValue(),'unsaved-B');
  networkDown=true;server.closeIdleConnections?.();
  assert.equal(await p.evaluate(async()=>{try{await fetch('./uncached-changed-probe',{cache:'no-store'});return false}catch{return true}}),true);
  const preserved=await p.evaluate(async name=>{const r=await fetch('./'+name);if(!r.ok)throw Error('old exact module unavailable');return r.text()},next.assets['core.mjs']);
  assert.equal(preserved,oldCore,'new worker must serve exact old immutable module from prior cache offline');
  await p.evaluate(()=>document.getElementById('changed-draft-fixture').remove());
  await p.waitForFunction(()=>document.querySelector('meta[name=metabolic-build]')?.content==='c'.repeat(40)&&document.documentElement.dataset.appReady==='true',{},{timeout:30000});
  await waitForInstalledController(p,changed.cacheVersion);
  await reload(p,changed.cacheVersion);
  await p.locator('html[data-app-ready=true]').waitFor();
  assert.equal(await p.locator('meta[name=metabolic-build]').getAttribute('content'),'c'.repeat(40));
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
  console.log('PASS changed actual source invalidates namespace; old open tab exact old module available offline; new cache reload and journal retained');
  console.log('PASS active cached tab advances to next qualified release automatically; draft protected and journal preserved');
 }
 console.log('PASS mobile upgrade from stale worker and legacy cache, three actual network-outage reloads, offline new tab and preserved journal');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});if(secondDir)await rm(secondDir,{recursive:true,force:true});if(changedDir)await rm(changedDir,{recursive:true,force:true})}
