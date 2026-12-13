const SCOPE=new URL(self.registration.scope);
const OLD_PREFIX='metabolic-shell-v9:'+encodeURIComponent(SCOPE.href)+':';
const PREFIX='metabolic-aurora-shell-v10:'+encodeURIComponent(SCOPE.href)+':';
const BUILD='METABOLIC_BUILD_ID',CACHE=PREFIX+BUILD;
const resolve=path=>new URL(path,SCOPE).href;
const SHELL=['./index.html','./style.css','./metabolism.mjs','./aurora.mjs','./planner.mjs','./fitness-search.mjs','./fitness-taxonomy.mjs','./fitness-facets.mjs','./fitness-facets.css','./fitness-anatomy.mjs','./fitness-ui.mjs','./somniel.mjs','./journal-sync.mjs','./somniel-identity.mjs','./somniel-panel.mjs','./somniel-account-manager.mjs','./media/aurora.svg','./motion.mjs','./dev-preview.mjs','./app.mjs','./core.mjs','./catalog.mjs','./catalog-config.mjs','./scanner.mjs','./icon.svg','./brand.svg','./brand-dark.svg','./media/strength.jpg','./media/bodyweight.jpg','./media/cardio.jpg','./media/lower-body.jpg','./manifest.webmanifest'].map(resolve);
const shellAssets=new Set(SHELL),catalogAssets=new Set(['./catalog.json','./exercises.json','./zxing-browser.min.js','./anatomy-surface.glb','./anatomy-vocabulary.json','./anatomy-engine.mjs','./anatomy-licenses.txt'].map(resolve));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(SHELL.map(url=>new Request(url,{cache:'reload'})));
 // Activate only after the entire new shell has been cached successfully.
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Take control before deleting legacy caches. A deleted cache is not
 // proof that the page is controlled by this release.
 await self.clients.claim();
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith(OLD_PREFIX)).map(k=>caches.delete(k)));
 // Keep prior Aurora release caches for open tabs that still reference them.
})()));
// A page can verify which release is actually controlling it rather than
// guessing from navigator.serviceWorker.ready or a cache name.
self.addEventListener('message',event=>{
 if(event.data?.type==='METABOLIC_SHELL_VERSION'&&event.ports[0])
  event.ports[0].postMessage({build:BUILD});
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url),index=resolve('./index.html');
 if(req.method!=='GET')return;
 const nav=req.mode==='navigate'&&(url.origin+url.pathname===SCOPE.href||url.origin+url.pathname===index);
 const shell=shellAssets.has(req.url),catalog=catalogAssets.has(req.url);
 if(!nav&&!shell&&!catalog)return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  // The installed shell is an atomic release: its index and versioned
  // imports must always come from the same completed installation.
  // Do not depend on network status or a failing navigation fetch.
  // Browser service-worker update checks install the next release separately.
  const saved=await cache.match(nav?index:req);
  if((nav||shell)&&saved)return saved;
  try{
   const response=await fetch(nav?index:req,{cache:'no-store'});
   if(!response.ok)return saved||response;
   if(catalog&&response.type==='basic'&&!response.redirected)try{await cache.put(req,response.clone())}catch{}
   return response;
  }catch(error){
   if(saved)return saved;
   if(catalog)return new Response('Catalog unavailable offline',{status:503,headers:{'Content-Type':'text/plain'}});
   throw error
  }
 })());
});
