const [mode,source]=process.argv.slice(2);
if(!['seed','retain'].includes(mode)||!/^[a-f0-9]{40}$/.test(source))throw Error('expected exact page source');
const targets=await (await fetch('http://127.0.0.1:19222/json/list')).json();
const target=targets.find(t=>t.url==='http://sur.localhost/index.html'&&t.type==='page');
if(!target)throw Error('wrong local app origin');
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no});
async function evaluate(expression){return new Promise((ok,no)=>{const id=Math.floor(Math.random()*1e8);const t=setTimeout(()=>no(Error('DevTools timeout')),12000);
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id===id){clearTimeout(t);if(m.error||m.result?.exceptionDetails)no(Error('page evaluation failed '+JSON.stringify(m.result?.exceptionDetails)));else ok(m.result.result.value);}};
 ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
});}
try{
 const r=await evaluate('({path:location.href,ready:document.documentElement.dataset.appReady,layout:document.querySelector("#main")?.getBoundingClientRect().height,visible:document.visibilityState,source:document.querySelector("meta[name=metabolic-build]")?.content,theme:document.documentElement.dataset.theme,legacyPrompt:!!document.getElementById("somniel-update-ribbon")||!!document.getElementById("somniel-updates")})');
 if(r.path!=='http://sur.localhost/index.html'||r.ready!=='true'||r.layout<=0||r.visible!=='visible'||r.source!==source||r.legacyPrompt)throw Error('real layout / source not ready '+JSON.stringify(r));
 if(mode==='seed'){
  await evaluate('(()=>{let p=JSON.parse(localStorage.getItem("metabolic-v1")||"{}");p.target=2100;p.theme="calm";localStorage.setItem("metabolic-v1",JSON.stringify(p));localStorage.setItem("__metabolic_v2_ci_marker","synthetic-unchanged")})()');
  await evaluate(`new Promise((ok,no)=>{const req=indexedDB.open("metabolic-native-ci-synthetic",1);req.onupgradeneeded=()=>req.result.createObjectStore("entries");req.onerror=no;req.onsuccess=()=>{const db=req.result,t=db.transaction("entries","readwrite");t.objectStore("entries").put("synthetic-retained","receipt");t.oncomplete=()=>{db.close();ok(true)};t.onerror=no}})`);
 }else{
  const prefs=await evaluate('({marker:localStorage.getItem("__metabolic_v2_ci_marker"),target:JSON.parse(localStorage.getItem("metabolic-v1")||"{}").target,theme:JSON.parse(localStorage.getItem("metabolic-v1")||"{}").theme})');
  if(prefs.marker!=='synthetic-unchanged'||prefs.target!==2100||prefs.theme!=='calm'||r.theme!=='calm')throw Error('synthetic real profile preference not retained '+JSON.stringify(prefs));
  const idb=await evaluate(`new Promise((ok,no)=>{const req=indexedDB.open("metabolic-native-ci-synthetic",1);req.onupgradeneeded=()=>{req.transaction.abort();no(Error("missing profile DB"))};req.onerror=no;req.onsuccess=()=>{const db=req.result,t=db.transaction("entries");const get=t.objectStore("entries").get("receipt");get.onsuccess=()=>{db.close();ok(get.result)};get.onerror=no}})`);
  if(idb!=='synthetic-retained')throw Error('same-origin IndexedDB data not retained');
 }
 console.log('PASS actual WebView2 render exact source and profile',mode,r);
}finally{ws.close();}
