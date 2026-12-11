import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const [pkg, title] = process.argv.slice(2);
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', timeout: 15000 }).trim();
const end = Date.now() + 120000;
while (Date.now() < end) {
  try {
    const pid = adb('shell','pidof',pkg).split(' ')[0];
    if (!/^\d+$/.test(pid)) throw new Error('App process missing');
    const sockets = adb('shell','cat','/proc/net/unix');
    const socket = sockets.match(new RegExp('@(webview_devtools_remote_' + pid + ')\\s*$','m'))?.[1];
    if (!socket) throw new Error('WebView debugging socket missing');
    const port = adb('forward','tcp:0','localabstract:'+socket);
    try {
      const origin = 'http://127.0.0.1:' + port;
      const pages = await (await fetch(origin+'/json/list', {signal:AbortSignal.timeout(3500)})).json();
      const page = pages.find(p=>p.type==='page' && /^https:\/\/localhost(?:\/|$)/.test(p.url));
      if (!page) throw new Error('Bundled app main page absent');
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      const result = await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('WebView response timeout')), 5000);
        ws.onerror = reject;
        ws.onopen = () => ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{
          expression:'JSON.stringify({title:document.title,ready:document.readyState,text:document.body?.innerText||""})',returnByValue:true}}));
        ws.onmessage = e=>{ const m=JSON.parse(e.data); if(m.id===1){clearTimeout(timer);ws.close();resolve(JSON.parse(m.result.result.value));} };
      });
      if (result.ready!=='complete' || !result.title.toLowerCase().includes(title.toLowerCase()) || result.text.trim().length<100 ||
          /web page not available|ERR_CONNECTION|application error/i.test(result.text))
        throw new Error('Expected local app screen did not render');
      console.log('Installed and rendered offline:',pkg,result.title,'body text length',result.text.trim().length);
      process.exitCode=0;
      break;
    } finally {
      adb('forward','--remove','tcp:'+port);
    }
  } catch (e) {
    if (Date.now()+3000>=end) throw e;
    await delay(3000);
  }
}
