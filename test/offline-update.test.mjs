import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('complete Aurora shell activates atomically, preserves scoped offline data and removes only legacy caches',async()=>{
 const scope='https://example.test/MeTABolic/',old='metabolic-shell-v9:'+encodeURIComponent(scope)+':',current='metabolic-aurora-shell-v10:'+encodeURIComponent(scope)+':METABOLIC_BUILD_ID';
 const handlers={},deleted=[],events=[],data=new Map([[scope+'app.mjs',new Response('new app',{headers:{'Content-Type':'text/javascript'}})],[scope+'index.html',new Response('Aurora index',{headers:{'Content-Type':'text/html','X-Original-Header':'preserved'}})]]);let online=true,failInstall=false,reportedOnline=true;const networkRequests=[];
 const storage={
  async addAll(files){assert.ok(Array.from(files).every(x=>x.url.startsWith(scope)&&x.cache==='reload'));if(failInstall)throw Error('incomplete shell');events.push('complete shell')},
  async match(req){return data.get(typeof req==='string'?req:req.url)?.clone()},
  async put(req,body){data.set(req.url,body.clone())}
 };
 const other='metabolic-shell-v9:'+encodeURIComponent('https://example.test/Other/')+':old';
 vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{URL,Set,Request,Response,Headers,self:{registration:{scope},navigator:{get onLine(){return reportedOnline}},addEventListener(type,handler){handlers[type]=handler},async skipWaiting(){events.push('activate allowed')},clients:{async claim(){events.push('claimed')}}},caches:{async open(k){assert.equal(k,current);return storage},async keys(){return [old+'old',current,other,'another-app']},async delete(k){deleted.push(k)}},async fetch(req,opts){networkRequests.push(typeof req==='string'?req:req.url);assert.equal(opts.cache,'no-store');if(!online)throw Error('offline');const response=new Response('fresh catalog');Object.defineProperty(response,'type',{value:'basic'});return response}});
 const lifecycle=type=>new Promise(resolve=>handlers[type]({waitUntil:resolve}));
 failInstall=true;await assert.rejects(lifecycle('install'));assert.deepEqual(events,[]);
 failInstall=false;await lifecycle('install');assert.deepEqual(events,['complete shell','activate allowed']);await lifecycle('activate');assert.deepEqual(events,['complete shell','activate allowed','claimed']);assert.deepEqual(deleted,[old+'old']);
 const get=(url,method='GET',mode='same-origin')=>{let result;handlers.fetch({request:{url,method,mode},respondWith(p){result=p}});return result};
 assert.equal(get(scope+'api/log'),undefined);assert.equal(get(scope+'app.mjs','POST'),undefined);assert.equal(get('https://example.test/Somniel/app.mjs'),undefined);
 const body=async request=> (await request).text();
 const checkNavigation=async url=>{
  const response=await get(url,'GET','navigate');
  assert.equal(response.status,200);assert.equal(response.headers.get('X-MeTABolic-Shell'),'METABOLIC_BUILD_ID');
  assert.equal(response.headers.get('Content-Type'),'text/html');assert.equal(response.headers.get('X-Original-Header'),'preserved');
  assert.equal(await response.text(),'Aurora index');
 };
 assert.equal(await body(get(scope+'app.mjs')),'new app');const beforeNav=networkRequests.length;
 await checkNavigation(scope);await checkNavigation(scope+'index.html?preview=1');
 assert.equal(networkRequests.length,beforeNav,'installed navigation must be independent of network even when online');
 assert.equal(data.get(scope+'index.html').headers.get('X-MeTABolic-Shell'),null,'cached response must remain unmodified');
 assert.equal(data.get(scope+'index.html').bodyUsed,false,'navigation must not consume the stored cache response');
 assert.equal((await get(scope+'catalog.json')).ok,true);assert.equal(await data.get(scope+'catalog.json').clone().text(),'fresh catalog');
 online=false;assert.equal(await body(get(scope+'app.mjs')),'new app');await checkNavigation(scope+'?mobile-preview=1');assert.equal(await body(get(scope+'catalog.json')),'fresh catalog');assert.equal((await get(scope+'exercises.json')).status,503);
 const before=networkRequests.length;reportedOnline=false;await checkNavigation(scope);await checkNavigation(scope+'index.html');assert.equal(networkRequests.length,before,'known offline navigation must not touch the network');
 data.delete(scope+'index.html');online=true;reportedOnline=true;const recovered=await get(scope,'GET','navigate');assert.equal(recovered.ok,true);assert.equal(recovered.headers.get('X-MeTABolic-Shell'),null,'network fallback must not claim cached release identity');assert.equal(networkRequests.at(-1),scope+'index.html','recover if browser evicts cached index');
});
