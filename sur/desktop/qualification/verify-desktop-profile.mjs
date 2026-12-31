// Same-path real installed renderer profile and signed source proof. No user data.
import assert from 'node:assert/strict';import {openEvaluator} from './desktop-evaluator.mjs';
const [mode,source]=process.argv.slice(2);assert.ok(['seed','retain','guest'].includes(mode));assert.match(source,/^[0-9a-f]{40}$/);const ev=await openEvaluator();
try{
 let status;for(let i=0;i<100;i++){try{status=await ev.eval('return {ready:document.documentElement.dataset.appReady,source:document.querySelector("meta[name=metabolic-build]")?.content,path:location.pathname,layout:document.querySelector("#main")?.getBoundingClientRect().height,visible:document.visibilityState}');if(status.ready==='true'&&status.source===source&&status.path==='/index.html'&&status.layout>0)break}catch{}await new Promise(r=>setTimeout(r,250))}
 assert.equal(status?.source,source);assert.equal(status?.ready,'true');assert.ok(status.layout>0);assert.equal(status.path,'/index.html');
 if(mode==='seed'){
  await ev.eval('let p=JSON.parse(localStorage.getItem("metabolic-v1")||"{}");p.target=2100;p.theme="calm";localStorage.setItem("metabolic-v1",JSON.stringify(p));localStorage.setItem("__metabolic_v2_ci_marker","synthetic-unchanged");return true;');
  assert.equal(await ev.eval('return new Promise((ok,no)=>{const req=indexedDB.open("metabolic-native-ci-synthetic",1);req.onupgradeneeded=()=>req.result.createObjectStore("entries");req.onerror=no;req.onsuccess=()=>{let db=req.result,t=db.transaction("entries","readwrite");t.objectStore("entries").put("synthetic-retained","receipt");t.oncomplete=()=>{db.close();ok(true)};t.onerror=no}})'),true);
 }else{
  const prefs=await ev.eval('return {marker:localStorage.getItem("__metabolic_v2_ci_marker"),target:JSON.parse(localStorage.getItem("metabolic-v1")||"{}").target,theme:JSON.parse(localStorage.getItem("metabolic-v1")||"{}").theme}');
  assert.deepEqual(prefs,{marker:'synthetic-unchanged',target:2100,theme:'calm'});
  assert.equal(await ev.eval('return new Promise((ok,no)=>{const req=indexedDB.open("metabolic-native-ci-synthetic",1);req.onupgradeneeded=()=>{req.transaction.abort();no(Error("missing profile DB"))};req.onerror=no;req.onsuccess=()=>{const db=req.result,t=db.transaction("entries");const get=t.objectStore("entries").get("receipt");get.onsuccess=()=>{db.close();ok(get.result)};get.onerror=no}})'),'synthetic-retained');
 }
 if(mode==='guest'){const session=await ev.eval('return {token:localStorage.getItem("metabolic.somniel.v1"),verified:!!window.metabolicVerifiedId}');assert.deepEqual(session,{token:null,verified:false});console.log('PASS unchecked session gone after normal native reopen; no persisted refresh token')}
 console.log('PASS actual packaged renderer '+mode+' + exact signed source + localStorage/IndexedDB profile');
}finally{ev.close()}
