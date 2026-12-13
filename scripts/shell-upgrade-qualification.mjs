import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {cp,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import http from 'node:http';
import {versionShell} from './version-shell.mjs';
const dir=await mkdtemp(join(tmpdir(),'metabolic-upgrade-'));
let browser,server;
try{
 await cp('public',dir,{recursive:true});
 const {version,assets}=await versionShell(dir,'a'.repeat(40));
 let upgraded=false;const legacyWorker="self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(e.request.url.endsWith('/app.mjs')||e.request.url.endsWith('/style.css'))e.respondWith(new Response('/* obsolete cached asset */',{headers:{'Content-Type':e.request.url.endsWith('.css')?'text/css':'text/javascript'}}))});";
 const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json','.webmanifest':'application/manifest+json'};
 server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;res.setHeader('Cache-Control','no-store');if(!upgraded&&p==='/'){res.setHeader('Content-Type','text/html');res.end('<h1>Legacy</h1><script>navigator.serviceWorker.register("/sw.js")</script>');return}if(!upgraded&&p==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end(legacyWorker);return}const name=p==='/'?'index.html':p.slice(1);res.setHeader('Content-Type',types[extname(name)]||'application/octet-stream');res.end(await readFile(join(dir,name)))}catch{res.statusCode=404;res.end('not found')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),p=await context.newPage();
 await p.goto(url);await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.evaluate(async()=>{localStorage.setItem('metabolic-v1',JSON.stringify({target:2100,uiRevision:7,theme:'calm'}));const c=await caches.open('metabolic-shell-v9:'+encodeURIComponent(location.origin+'/')+':old');await c.put(location.origin+'/index.html',new Response('<h1>Legacy</h1>'))});
 upgraded=true;await p.reload();await p.locator('html[data-app-ready=true]').waitFor();assert.equal(await p.locator('.aurora-home').count(),1);assert.equal(await p.locator('.brand-light').count(),0);assert.equal(await p.locator('html').getAttribute('data-theme'),'calm');assert.ok(await p.locator('.planner-calendar').count());assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
 assert.ok(await p.evaluate(name=>performance.getEntriesByType('resource').some(x=>x.name.endsWith('/'+name)),assets['app.mjs']));
 // ready can refer to the legacy worker, and cache cleanup alone does
 // not establish control. Probe the actual controlling worker, wait for
 // its activation to finish, then verify the new shell is cached.
 await p.waitForFunction(async expected=>{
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
 },version,{timeout:30000});
 await p.waitForFunction(async()=>!(await caches.keys()).some(k=>k.startsWith('metabolic-shell-v9:')),{},{timeout:30000});
 const cached=await p.evaluate(async({version,assets})=>{
  const name='metabolic-aurora-shell-v10:'+encodeURIComponent(location.origin+'/')+':'+version;
  if(!(await caches.keys()).includes(name))return false;
  const cache=await caches.open(name);
  return (await Promise.all(['index.html',assets['app.mjs'],assets['style.css']].map(path=>cache.match(new URL(path,location.origin+'/').href)))).every(response=>response?.ok);
 },{version,assets});
 assert.equal(cached,true,'controlling release must have its complete navigation and entry assets cached');
 await context.setOffline(true);await p.reload();await p.locator('html[data-app-ready=true]').waitFor();assert.equal(await p.locator('.aurora-home').count(),1);assert.equal(await p.locator('.brand-light').count(),0);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('metabolic-v1')).target),2100);
 console.log('PASS mobile upgrade from stale worker and legacy cache, including offline reload and preserved journal');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})}
