// Qualification-only runner adapter; no test protocol is shipped to users.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import path from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function openEvaluator(){
 if(process.platform==='win32'){
  const target=(await (await fetch('http://127.0.0.1:19222/json/list')).json()).find(t=>t.type==='page'&&t.url.includes('sur.localhost/index.html'));assert.ok(target);
  const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.error||m.result?.exceptionDetails)p.reject(Error('Synthetic page evaluation failed'));else p.resolve(m.result?.result?.value);};
  return{eval:body=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method:'Runtime.evaluate',params:{expression:'(async()=>{'+body+'})()',awaitPromise:true,returnByValue:true}}));setTimeout(()=>{if(pending.delete(key))reject(Error('Actual WebView2 probe timeout'))},20000)}),close:()=>ws.close()};
 }
 const root=process.env.METABOLIC_DISPOSABLE_WEBKIT_PROBE;assert.ok(root?.includes('runner'));
 const file=path.join(root,'command.js'),result=path.join(root,'result.json');
 return{eval:async body=>{await rm(result,{force:true});await writeFile(file+'.tmp',body,{mode:0o600});await rename(file+'.tmp',file);for(let attempt=0;attempt<200;attempt++){try{const r=JSON.parse(await readFile(result,'utf8'));if(r?.evaluationFailed||r?.invalidFixture||r?.unavailable)throw Error('Actual WebKitGTK fixture evaluation failed');return r}catch(e){if(e.code!=='ENOENT')throw e}await sleep(100)}throw Error('Actual WebKitGTK probe timed out')},close:()=>{}};
}
