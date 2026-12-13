import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('complete Aurora shell activates atomically, preserves scoped offline data and removes only legacy caches',async()=>{
 const scope='https://example.test/MeTABolic/',old='metabolic-shell-v9:'+encodeURIComponent(scope)+':',current='metabolic-aurora-shell-v10:'+encodeURIComponent(scope)+':METABOLIC_BUILD_ID';
 const handlers={},deleted=[],events=[],data=new Map([[scope+'app.mjs','new app'],[scope+'index.html','Aurora index']]);let online=true,failInstall=false,reportedOnline=true;const networkRequests=[];
 const storage={
  async addAll(files){assert.ok(Array.from(files).every(x=>x.url.startsWith(scope)&&x.cache==='reload'));if(failInstall)throw Error('incomplete shell');events.push('complete shell')},
  async match(req){return data.get(typeof req==='string'?req:req.url)},
  async put(req,body){data.set(req.url,body)}
 };
 const other='metabolic-shell-v9:'+encodeURIComponent('https://example.test/Other/')+':old';
 vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{URL,Set,Request,Response,self:{registration:{scope},navigator:{get onLine(){return reportedOnline}},addEventListener(type,handler){handlers[type]=handler},async skipWaiting(){events.push('activate allowed')},clients:{async claim(){events.push('claimed')}}},caches:{async open(k){assert.equal(k,current);return storage},async keys(){return [old+'old',current,other,'another-app']},async delete(k){deleted.push(k)}},async fetch(req,opts){networkRequests.push(typeof req==='string'?req:req.url);assert.equal(opts.cache,'no-store');if(!online)throw Error('offline');return {ok:true,type:'basic',redirected:false,clone(){return 'fresh catalog'}}}});
 const lifecycle=type=>new Promise(resolve=>handlers[type]({waitUntil:resolve}));
 failInstall=true;await assert.rejects(lifecycle('install'));assert.deepEqual(events,[]);
 failInstall=false;await lifecycle('install');assert.deepEqual(events,['complete shell','activate allowed']);await lifecycle('activate');assert.deepEqual(events,['complete shell','activate allowed','claimed']);assert.deepEqual(deleted,[old+'old']);
 const get=(url,method='GET',mode='same-origin')=>{let result;handlers.fetch({request:{url,method,mode},respondWith(p){result=p}});return result};
 assert.equal(get(scope+'api/log'),undefined);assert.equal(get(scope+'app.mjs','POST'),undefined);assert.equal(get('https://example.test/Somniel/app.mjs'),undefined);
 assert.equal(await get(scope+'app.mjs'),'new app');const beforeNav=networkRequests.length;assert.equal(await get(scope,'GET','navigate'),'Aurora index');assert.equal(await get(scope+'index.html?preview=1','GET','navigate'),'Aurora index');assert.equal(networkRequests.length,beforeNav,'installed navigation must be independent of network even when online');
 assert.equal((await get(scope+'catalog.json')).ok,true);assert.equal(data.get(scope+'catalog.json'),'fresh catalog');
 online=false;assert.equal(await get(scope+'app.mjs'),'new app');assert.equal(await get(scope+'?mobile-preview=1','GET','navigate'),'Aurora index');assert.equal(await get(scope+'catalog.json'),'fresh catalog');assert.equal((await get(scope+'exercises.json')).status,503);
 const before=networkRequests.length;reportedOnline=false;assert.equal(await get(scope,'GET','navigate'),'Aurora index');assert.equal(await get(scope+'index.html','GET','navigate'),'Aurora index');assert.equal(networkRequests.length,before,'known offline navigation must not touch the network');
 data.delete(scope+'index.html');online=true;reportedOnline=true;assert.equal((await get(scope,'GET','navigate')).ok,true);assert.equal(networkRequests.at(-1),scope+'index.html','recover if browser evicts cached index');
});
