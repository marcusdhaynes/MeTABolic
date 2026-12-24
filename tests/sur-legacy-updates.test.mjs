import test from 'node:test';
import assert from 'node:assert/strict';
const moduleUrl=new URL('../public/updates.mjs',import.meta.url);
let sequence=0;
const apk='https://github.com/marcusdhaynes/MeTABolic/releases/download/v0.1.360/MeTABolic-Android.apk';
const releases=[{tag_name:'v0.1.360',draft:false,prerelease:false,body:'Legacy full release',assets:[{name:'MeTABolic-Android.apk',browser_download_url:apk}]}];
const globals=['window','document','localStorage','fetch','MutationObserver'];
function environment({href,marker,native=false,tauri=false,stale=false,pending=false}){
 const old=new Map(globals.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const nodes=new Map(),observers=[],opens=[],requests=[];
 let gate;
 class Node{
  constructor(tag){this.tag=tag;this.id='';this.children=[];this.listeners={};this.style={};this.attrs={};this.textContent='';this.hidden=false;this.selectors={};}
  setAttribute(k,v){this.attrs[k]=v}
  appendChild(n){n.parent=this;this.children.push(n);if(n.id)nodes.set(n.id,n);return n}
  remove(){if(this.id)nodes.delete(this.id);if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
  addEventListener(type,fn){this.listeners[type]=fn}
  fire(type){return this.listeners[type]?.({stopPropagation(){}})}
  set innerHTML(str){this._html=str;for(const name of ['data-updates-status','data-updates-notes','data-updates-apply','data-updates-check'])this.selectors['['+name+']']=new Node('control');this.selectors['[data-updates-apply]'].hidden=true}
  querySelector(p){return this.selectors[p]}
 }
 const body=new Node('body'),main=new Node('main');main.id='main';main.textContent='Your account and personal plan';body.appendChild(main);
 if(stale){const bar=new Node('div');bar.id='somniel-update-ribbon';body.appendChild(bar);const sec=new Node('section');sec.id='somniel-updates';main.appendChild(sec);}
 const document={documentElement:{dataset:marker===undefined?{}:{surReleaseId:marker}},body,createElement:t=>new Node(t),getElementById:id=>nodes.get(id)||null};
 const capacitor={isNativePlatform:()=>native,Plugins:{HealthConnect:{sentinel:'preserve'}}};
 const window={location:new URL(href),Capacitor:capacitor,...(tauri?{__TAURI_INTERNALS__:{sentinel:true}}:{}),open:(...a)=>opens.push(a)};
 const storage=new Map();
 const f=async (...args)=>{requests.push(args);if(pending)await new Promise(r=>gate=r);return{ok:true,json:async()=>releases}};
 Object.defineProperties(globalThis,{window:{value:window,configurable:true,writable:true},document:{value:document,configurable:true,writable:true},localStorage:{value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},configurable:true,writable:true},fetch:{value:f,configurable:true,writable:true},MutationObserver:{value:class{constructor(fn){observers.push(fn)}observe(){ }},configurable:true,writable:true}});
 const restore=()=>{for(const [k,d]of old){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}};
 return{document,window,nodes,observers,opens,requests,capacitor,restore,release:()=>gate?.()};
}
const tick=()=>new Promise(setImmediate);
async function run(cfg,fn){
 const e=environment(cfg);
 try{const u=new URL(moduleUrl);u.searchParams.set('test',String(++sequence));const api=await import(u);await tick();await fn(api,e);await tick()}finally{e.restore()}
}
const route=id=>'https://localhost/__somniel_sur_native__/'+id+'/index.html';
for(const [label,href,marker,tauri]of [
 ['retail signed slot',route('metabolic-0123456789abcdef-1000123'),'metabolic-0123456789abcdef-1000123',false],
 ['bundled factory',route('metabolic-factory-200418'),'metabolic-factory-200418',false],
 ['previous signed rollback',route('metabolic-aaaaaaaaaaaaaaaa-1000100')+'?sur-tv=1#today','metabolic-aaaaaaaaaaaaaaaa-1000100',false],
 ['iOS private SUR protocol','sur://localhost/index.html',undefined,false],
 ['Tauri Windows SUR virtual origin','http://sur.localhost/index.html',undefined,true],
 ['Tauri HTTPS SUR virtual origin','https://sur.localhost/',undefined,true]
]){
 test(label+' disables all legacy fetch/mount/ribbon/apply paths, keeps health bridge',async()=>{
  await run({href,marker,native:true,tauri,stale:true},async(api,e)=>{
   assert.equal(api.isNativeContext(),true);assert.equal(api.isSurContainerContext(),true);assert.equal(api.legacyUpdatesEnabled(),false);
   assert.equal(await api.checkForUpdate(),null);assert.equal(await api.checkForUpdate(),null);
   assert.equal(e.requests.length,0);assert.equal(e.opens.length,0);assert.equal(e.observers.length,0);
   assert.equal(e.nodes.has('somniel-update-ribbon'),false);assert.equal(e.nodes.has('somniel-updates'),false);
   assert.equal(e.window.Capacitor,e.capacitor);assert.equal(e.window.Capacitor.Plugins.HealthConnect.sentinel,'preserve');
  });
 });
}
test('ordinary web stays inert even with marker or SUR-looking path',async()=>{
 for(const [href,marker]of [['https://marcusdhaynes.github.io/MeTABolic/','metabolic-test'],['https://example.invalid/__somniel_sur_native__/metabolic-test/index.html','metabolic-test'],['https://localhost/index.html',undefined],['http://sur.localhost/index.html',undefined]]){
  await run({href,marker,native:false},async(api,e)=>{assert.equal(api.isNativeContext(),false);assert.equal(api.legacyUpdatesEnabled(),false);assert.equal(await api.checkForUpdate(),null);assert.equal(e.requests.length,0);assert.equal(e.nodes.has('somniel-update-ribbon'),false)});
 }
});
test('ordinary older Capacitor and Electron legacy native channels retain original Check/Update UI',async()=>{
 for(const href of ['https://localhost/index.html','metabolic://app/index.html']){
  await run({href,native:href.startsWith('https:')},async(api,e)=>{
   assert.equal(api.isSurContainerContext(),false);assert.equal(api.legacyUpdatesEnabled(),true);
   assert.equal(e.requests.length,1);assert.ok(e.nodes.has('somniel-update-ribbon'));assert.ok(e.nodes.has('somniel-updates'));
   assert.equal(e.nodes.get('somniel-update-ribbon').textContent,'Update available · v0.1.360');
   await e.nodes.get('somniel-updates').querySelector('[data-updates-check]').fire('click');
   assert.equal(e.requests.length,2);
   e.nodes.get('somniel-updates').querySelector('[data-updates-apply]').fire('click');
   assert.deepEqual(e.opens,[[apk,'_blank','noopener']]);
  });
 }
});
test('native-looking route must match sane injected release ID and exact origin/entry',async()=>{
 for(const [href,marker]of [[route('expected'),'other'],[route('expected'),undefined],[route('bad..id'),'bad..id'],[route('ok').replace('index.html','other.html'),'ok'],['https://localhost:444/__somniel_sur_native__/ok/index.html','ok'],['https://localhost.evil.invalid/__somniel_sur_native__/ok/index.html','ok']]){
  await run({href,marker,native:true},async(api)=>assert.equal(api.isSurContainerContext(),false));
 }
});
test('stale legacy UI/manual apply cannot act after confirmed SUR transition',async()=>{
 await run({href:'https://localhost/index.html',native:true},async(api,e)=>{
  const bar=e.nodes.get('somniel-update-ribbon'),sec=e.nodes.get('somniel-updates');assert.ok(bar&&sec);
  e.window.location=new URL(route('verified'));e.document.documentElement.dataset.surReleaseId='verified';
  bar.fire('click');sec.querySelector('[data-updates-apply]').fire('click');
  assert.equal(e.opens.length,0);
  await sec.querySelector('[data-updates-check]').fire('click');assert.equal(e.requests.length,1);
  assert.equal(e.nodes.has('somniel-update-ribbon'),false);assert.equal(e.nodes.has('somniel-updates'),false);
  e.observers[0]();assert.equal(e.nodes.has('somniel-updates'),false);
 });
});
test('in-flight legacy response cannot mount or offer an APK after confirmed SUR activation',async()=>{
 await run({href:'https://localhost/index.html',native:true,pending:true},async(api,e)=>{
  assert.equal(e.requests.length,1);
  e.window.location=new URL(route('verified'));e.document.documentElement.dataset.surReleaseId='verified';
  e.release();await tick();await tick();
  assert.equal(e.requests.length,1);assert.equal(await api.checkForUpdate(),null);
  assert.equal(e.opens.length,0);assert.equal(e.nodes.has('somniel-update-ribbon'),false);assert.equal(e.nodes.has('somniel-updates'),false);
 });
});
