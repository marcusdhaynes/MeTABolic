import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {generateKeyPairSync} from 'node:crypto';
import {createLiveGate,verifyContentV2Live} from './verify-content-v2-live.mjs';
import {sha256,buildManifest,sign} from '../shared/sur.mjs';
const source='a'.repeat(40),invocation='b'.repeat(32),pointer='sur-v2/stable.json';
const prior=Buffer.from('prior signed bytes'),next=Buffer.from('fresh signed bytes');
function fixture(mode,fetchImpl,nonce=invocation){
 let time=0;const sleeps=[];
 const gate=createLiveGate({mode,source,invocation:nonce,fetchImpl,now:()=>time,sleep:async ms=>{sleeps.push(ms);time+=ms}});
 return {gate,sleeps,clock:()=>time,setTime:t=>{time=t}};
}
test('before and after same source cannot reuse CDN cache keys; same-mode distinct invocation also isolated',async()=>{
 const cache=new Map(),urls=[];let served=prior;
 const fetcher=async(url,opts)=>{
  urls.push(url);const u=new URL(url);
  assert.equal(u.origin,'https://marcusdhaynes.github.io');assert.equal(u.pathname,'/MeTABolic/sur-v2/stable.json');
  assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');assert.equal(opts.cache,'no-store');assert.equal(opts.headers['Cache-Control'],'no-cache');
  if(!cache.has(url))cache.set(url,served);return new Response(cache.get(url));
 };
 await fixture('before',fetcher).gate(pointer,sha256(prior),prior.length);
 served=next;
 await fixture('after',fetcher).gate(pointer,sha256(next),next.length);
 await fixture('before',fetcher,'c'.repeat(32)).gate(pointer,sha256(next),next.length);
 assert.equal(new Set(urls).size,3);
 assert.equal(new URL(urls[0]).searchParams.get('sur-verify'),source+'-before-'+invocation+'-0');
 assert.equal(new URL(urls[1]).searchParams.get('sur-verify'),source+'-after-'+invocation+'-0');
});
test('postdeploy transient prior pointer retries until exact signed bytes; unique keys and bounded spacing',async()=>{
 const urls=[];const f=fixture('after',async url=>{urls.push(url);return new Response(urls.length<=3?prior:next)});
 await f.gate(pointer,sha256(next),next.length);
 assert.equal(urls.length,4);assert.equal(new Set(urls).size,4);assert.deepEqual(f.sleeps,[5000,5000,5000]);
 assert.equal(f.clock(),15000);
});
test('permanent stale/missing/wrong postdeploy pointer never accepted, 24 attempts and bounded propagation',async()=>{
 for(const kind of ['stale','missing','wrong']){
  let count=0;const f=fixture('after',async()=>{count++;return kind==='missing'?new Response('missing',{status:404}):new Response(kind==='stale'?prior:Buffer.from('wrong bytes'))});
  await assert.rejects(()=>f.gate(pointer,sha256(next),next.length),/live content digest mismatch|HTTP 404|size exceeds expected/);
  assert.equal(count,24);assert.equal(f.sleeps.length,23);assert.equal(f.clock(),115000);
 }
});
test('deadline prevents further requests/sleeps; ordinary assets preserve eight-attempt bound',async()=>{
 let count=0;let f=fixture('after',async()=>{count++;f.setTime(180001);throw Error('timed out')});
 await assert.rejects(()=>f.gate(pointer,sha256(next),next.length),/timed out/);assert.equal(count,1);assert.deepEqual(f.sleeps,[]);
 count=0;f=fixture('after',async()=>{count++;return new Response(prior)});
 await assert.rejects(()=>f.gate('index.html',sha256(next),next.length),/live content digest mismatch|size exceeds expected/);
 assert.equal(count,8);assert.deepEqual(f.sleeps,Array(7).fill(3000));
});
test('bootstrap allows only exact legacy absence, never after mode or nonbootstrap 404; unexpected live feed held',async()=>{
 for(const mode of ['before','history-only']){
  let count=0;const f=fixture(mode,async()=>{count++;return new Response('missing',{status:404})});
  await f.gate(pointer,null,null,{absent:true});assert.equal(count,1);
  await assert.rejects(()=>f.gate(pointer,sha256(next),next.length),/HTTP 404/);assert.equal(count,9);
 }
 let count=0;const after=fixture('after',async()=>{count++;return new Response('missing',{status:404})});
 await assert.rejects(()=>after.gate(pointer,null,null,{absent:true}),/invalid expected live bytes/);assert.equal(count,0);
 const unexpected=fixture('before',async()=>new Response(next));await assert.rejects(()=>unexpected.gate(pointer,null,null,{absent:true}),/unexpected live feed/);
});
test('bounded size, fixed origin, redirect denial and manifest cap reject before or during read',async()=>{
 let count=0;const f=fixture('before',async()=>{count++;return new Response(Buffer.alloc(next.length+1))});
 await assert.rejects(()=>f.gate(pointer,sha256(next),next.length),/size exceeds expected/);assert.equal(count,8);
 await assert.rejects(()=>f.gate(pointer,sha256(next),256*1024+1),/invalid expected live bytes/);assert.equal(count,8);
 await assert.rejects(()=>f.gate('../escape',sha256(next),next.length),/invalid live asset path/);
 await assert.rejects(()=>f.gate('https://foreign.invalid/x',sha256(next),next.length),/invalid live asset path/);
 const redirect=fixture('before',async()=>({status:200,redirected:true,url:'https://foreign.invalid/',body:new Response(next).body}));
 await assert.rejects(()=>redirect.gate(pointer,sha256(next),next.length),/unexpected live redirect/);
});
test('actual verifier preserves bootstrap/history-only and rejects missing after candidate',async()=>{
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'metabolic-live-cache-'));
 try{
  const web=path.join(root,'web'),feed=path.join(root,'absent');fs.mkdirSync(web);
  const html=Buffer.from('<meta name="metabolic-build" content="'+source+'"><script src="app-release-abc.mjs"></script>');
  const js=Buffer.from('console.log("synthetic");');fs.writeFileSync(path.join(web,'index.html'),html);fs.writeFileSync(path.join(web,'app-release-abc.mjs'),js);
  const urls=[];const fetchImpl=async url=>{urls.push(url);const p=new URL(url).pathname;return p.endsWith('/index.html')?new Response(html):p.endsWith('/app-release-abc.mjs')?new Response(js):new Response('missing',{status:404})};
  const args={web,feed,source,fetchImpl,sleep:async()=>{},invocation};
  assert.match(await verifyContentV2Live({...args,mode:'before'}),/No live feed; exact normal web verified/);
  assert.match(await verifyContentV2Live({...args,mode:'history-only'}),/No live feed and no prior stable history/);
  const n=urls.length;await assert.rejects(()=>verifyContentV2Live({...args,mode:'after'}),/candidate feed missing/);assert.equal(urls.length,n);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('actual after verifier validates synthetic signed manifest, retries prior CDN response, verifies every referenced object',async()=>{
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'metabolic-live-signed-')),old=process.env.METABOLIC_SUR_V2_PUBLIC_KEY_B64;
 try{
  const web=path.join(root,'web'),feed=path.join(root,'feed');fs.mkdirSync(web);fs.mkdirSync(path.join(feed,'objects'),{recursive:true});fs.mkdirSync(path.join(feed,'releases'));
  const html=Buffer.from('<meta name="metabolic-build" content="'+source+'"><script src="app-release-abc.mjs"></script>'),js=Buffer.from('console.log("synthetic");');
  fs.writeFileSync(path.join(web,'index.html'),html);fs.writeFileSync(path.join(web,'app-release-abc.mjs'),js);
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pin=key.publicKey.export({format:'der',type:'spki'}).toString('base64');
  process.env.METABOLIC_SUR_V2_PUBLIC_KEY_B64=pin;
  const built=buildManifest({appId:'metabolic',releaseId:'metabolic-fixture-1',files:[{path:'index.html',data:html},{path:'app-release-abc.mjs',data:js}],version:'1.0.0',buildNumber:1,createdAt:'2026-12-24T00:00:00Z',blobBaseUrl:'https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/',entrypoint:'index.html',health:{timeoutMs:8000,requiredChecks:['booted','first-render']}});
  const stable=Buffer.from(JSON.stringify(sign(built.manifest,key.privateKey,'metabolic-sur-2026-1')));
  fs.writeFileSync(path.join(feed,'stable.json'),stable);fs.writeFileSync(path.join(feed,'releases','metabolic-fixture-1.json'),stable);
  for(const [h,b] of built.objects)fs.writeFileSync(path.join(feed,'objects',h),b);
  let calls=0;const seen=new Set(),fetchImpl=async url=>{
   const p=new URL(url).pathname.slice('/MeTABolic/'.length);
   if(p==='index.html')return new Response(html);if(p==='app-release-abc.mjs')return new Response(js);
   if(p===pointer)return new Response(++calls<=2?prior:stable);
   const h=p.split('/').at(-1);if(built.objects.has(h)){seen.add(h);return new Response(built.objects.get(h))}return new Response('missing',{status:404});
  };
  assert.match(await verifyContentV2Live({mode:'after',web,feed,source,fetchImpl,sleep:async()=>{},invocation}),/2 immutable live objects verified/);
  assert.equal(calls,3);assert.equal(seen.size,2);
 }finally{if(old===undefined)delete process.env.METABOLIC_SUR_V2_PUBLIC_KEY_B64;else process.env.METABOLIC_SUR_V2_PUBLIC_KEY_B64=old;fs.rmSync(root,{recursive:true,force:true})}
});
