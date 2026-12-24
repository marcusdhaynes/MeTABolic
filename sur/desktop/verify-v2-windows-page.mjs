const [mode]=process.argv.slice(2);
const targets=await (await fetch('http://127.0.0.1:19222/json/list')).json();
const target=targets.find(t=>t.url==='http://sur.localhost/index.html'&&t.type==='page');
if(!target)throw Error('wrong local app origin');
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no});
async function evaluate(expression){return new Promise((ok,no)=>{const id=Math.floor(Math.random()*1e8);const t=setTimeout(()=>no(Error('DevTools timeout')),10000);
  ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id===id){clearTimeout(t);if(m.error||m.result?.exceptionDetails)no(Error('page evaluation failed'));else ok(m.result.result.value);}};
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));
});}
try {
 const r=await evaluate('({path:location.href,ready:document.documentElement.dataset.appReady,layout:document.querySelector("#main")?.getBoundingClientRect().height,visible:document.visibilityState})');
 if(r.path!=='http://sur.localhost/index.html'||r.ready!=='true'||r.layout<=0||r.visible!=='visible')throw Error('real layout not ready '+JSON.stringify(r));
 if(mode==='seed')await evaluate('localStorage.setItem("__metabolic_v2_ci_marker","synthetic-unchanged")');
 else if(await evaluate('localStorage.getItem("__metabolic_v2_ci_marker")')!=='synthetic-unchanged')throw Error('same-origin profile state not retained');
 console.log('real page ready and profile check',mode,r);
}finally{ws.close();}
