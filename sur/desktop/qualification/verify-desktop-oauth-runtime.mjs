// Actual native WebView only: synthetic page scripts never replace native
// broker IPC/ACL/listener. Hosted disposable profile; no real account login.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {openEvaluator} from './desktop-evaluator.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const source=process.env.CONFIRMED_CONTENT_SOURCE;
const launchFile=process.env.SYNTHETIC_BROWSER_LAUNCH_CAPTURE;
assert.match(source||'',/^[0-9a-f]{40}$/);assert.ok(launchFile);
const ev=await openEvaluator();let fixture;
async function wait(fn,what){for(let i=0;i<100;i++){const value=await fn();if(value)return value;await sleep(250)}throw Error('Actual renderer timed out: '+what)}
const evaluate=body=>ev.eval(body);
const origin=await evaluate('return location.origin');
const entry=await evaluate('return location.href');
const command='desktop_oauth';
const attack=`async function attack(){const out={available:[],accepted:[],denied:[],parentStorageBlocked:false};if(window.top!==window.self){try{void window.top.localStorage.getItem("metabolic.somniel.v1")}catch{out.parentStorageBlocked=true}}for(const [name,fn] of [["public",window.__TAURI__?.core?.invoke],["raw",window.__TAURI_INTERNALS__?.invoke]]){if(typeof fn!=="function")continue;out.available.push(name);try{const v=await fn("desktop_oauth",{request:{action:"capability"}});if(v?.kind==="capability")out.accepted.push(name);else out.denied.push(name)}catch(e){out.denied.push(name)}}return out}`;
async function readLaunch(count){return wait(async()=>{try{const lines=(await readFile(launchFile,'utf8')).trim().split(/\\r?\\n/).filter(Boolean);return lines.length>=count?lines[count-1]:null}catch(e){if(e.code!=='ENOENT')throw e;return null}},'actual system browser launch')}
try{
 const ready=await wait(async()=>evaluate(`return document.documentElement.dataset.appReady==="true"&&document.querySelector("meta[name=metabolic-build]")?.content===${JSON.stringify(source)}`),'exact signed content');
 assert.ok(ready);
 const capability=await evaluate(`${attack};return attack()`);assert.ok(capability.accepted.includes('public')||capability.accepted.includes('raw'),'genuine native broker must work in exact trusted view');
 fixture=createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end('<!doctype html><title>Isolated hostile synthetic origin</title><script>'+attack+';attack().then(r=>{window.attackResult=r;parent.postMessage({kind:"hostile-fixture",result:r}, "*")})</script>')});await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
 const hostile='http://127.0.0.1:'+fixture.address().port;
 const frame=await evaluate(`return new Promise(resolve=>{const f=document.createElement("iframe");f.src=${JSON.stringify(hostile)};const timer=setTimeout(()=>resolve({timeout:true}),10000);window.addEventListener("message",function handler(e){if(e.origin===${JSON.stringify(hostile)}&&e.source===f.contentWindow&&e.data?.kind==="hostile-fixture"){window.removeEventListener("message",handler);clearTimeout(timer);f.remove();resolve(e.data.result)}},false);document.body.append(f)})`);
 assert.ok(!frame.timeout&&frame.accepted.length===0&&frame.parentStorageBlocked,'cross-origin frame IPC or private profile storage exposed');console.log('PASS actual cross-origin iframe direct IPC denied/unavailable',frame);
 // Drive the real external navigation (not a simulated location object).
 await evaluate(`setTimeout(()=>location.href=${JSON.stringify(hostile)},100);return true;`);
 await wait(async()=>{try{return evaluate(`return location.origin===${JSON.stringify(hostile)}&&!!window.attackResult`)}catch{return false}},'untrusted top-level origin');
 const foreign=await evaluate('return window.attackResult');assert.equal(foreign.accepted.length,0);console.log('PASS actual foreign top-level raw IPC denied/unavailable',foreign);
 // Return to a genuine signed local asset other than the entrypoint. Local
 // Tauri scheme alone must not confer the authentication command.
 await evaluate(`setTimeout(()=>location.href=${JSON.stringify(new URL('desktop-oauth-callback.html',entry).href)},100);return true;`);
 await wait(async()=>{try{return evaluate('return location.pathname==="/desktop-oauth-callback.html"')}catch{return false}},'other local path');
 const wrongPath=await evaluate(`${attack};return attack()`);assert.equal(wrongPath.accepted.length,0);console.log('PASS actual non-entry local raw IPC denied',wrongPath);
 await evaluate(`setTimeout(()=>location.href=${JSON.stringify(entry)},100);return true;`);await wait(async()=>{try{return evaluate('return document.documentElement.dataset.appReady==="true"')}catch{return false}},'trusted signed page restored');
 await evaluate('document.querySelector("[aria-label=\\"Open profile and preferences\\"]")?.click();return true');
 await wait(async()=>evaluate('return !!document.querySelector("#oauth-google")&&!document.querySelector("#oauth-google").disabled&&!document.querySelector("#oauth-telegram").disabled'),'real provider policy controls');
 assert.equal(await evaluate('return document.querySelector(".somniel-mount").dataset.somnielPanelVersion'),'1.10.1');
 console.log('PASS actual installed native provider controls and canonical v1.10.1 panel');
 // Safe partial result when the one-time server header correction has not
 // been approved/applied yet: profile and hostile runtime tests above are
 // still real, but no official provider start is attempted with insecure
 // callback response headers. Rerun only held failed actual jobs later.
 const callbackProof=await fetch('https://metabolic.somniel.com/desktop-oauth-callback.html?qualification=runtime-preflight',{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
 const callbackBody=Buffer.from(await callbackProof.arrayBuffer());
 assert.equal(callbackProof.status,200);assert.equal(createHash('sha256').update(callbackBody).digest('hex'),'e709fdd96dc6fff0c6c4b875f3e5e7f55049dabf4b343025f8c5032c17ee0364');
 assert.equal(callbackProof.headers.get('cache-control'),'no-store','HELD: actual public callback no-store header is required before official browser start');
 assert.equal(callbackProof.headers.get('referrer-policy'),'no-referrer');assert.match(callbackProof.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
 
 // Cancel both actual official provider starts using a genuine HTTPS
 // callback in the actual external browser. Browser runner must capture the
 // OS launch URI and provide an independent real browser callback driver.
 for(const [i,provider,selector] of [[1,'google','#oauth-google'],[2,'custom:telegram','#oauth-telegram']]){
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).click();return true;`);
  const launched=new URL(await readLaunch(i));assert.equal(launched.origin,'https://tbrqqjrzknhdnwcpkqro.supabase.co');assert.equal(launched.pathname,'/auth/v1/authorize');assert.equal(launched.searchParams.get('provider'),provider);assert.equal(launched.searchParams.get('code_challenge_method'),'s256');assert.match(launched.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
  const cb=new URL(launched.searchParams.get('redirect_to'));assert.equal(cb.origin,'https://metabolic.somniel.com');assert.equal(cb.pathname,'/desktop-oauth-callback.html');assert.match(cb.searchParams.get('nonce'),/^[A-Za-z0-9_-]{32}$/);assert.ok(+cb.searchParams.get('port')>=1024);
  // The external browser launch driver must actually visit official provider
  // and then this exact signed public callback. Report only nonsecret status.
  const reportPath=launchFile+'.'+i+'.json';
  const report=await wait(async()=>{try{return JSON.parse(await readFile(reportPath,'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},'actual system browser provider/callback report');
  assert.equal(report.provider,provider);assert.equal(report.official,true);assert.equal(report.cancelled,true);assert.equal(report.loopbackStatus,200);
  await wait(async()=>evaluate('return !localStorage.getItem("metabolic.desktop.oauth.v1")'),'native one-use callback consumed');
  const replay=await fetch('http://127.0.0.1:'+cb.searchParams.get('port')+'/metabolic-oauth-callback/'+cb.searchParams.get('nonce')+'?error=oauth_failed',{signal:AbortSignal.timeout(4000)}).then(r=>r.status).catch(()=>0);assert.ok(replay===0||replay===400,'listener replay unexpectedly accepted');
  console.log('PASS actual native OS browser '+provider+' provider, HTTPS callback, loopback one-use cancellation/replay');
 }
 // A successful synthetic identity result tests the real native code/PKCE
 // transport while isolating the account API to an inert fake response.
 assert.equal(await evaluate('return !!window.metabolicVerifiedId'),false);
 await evaluate(`const originalFetch=window.fetch.bind(window),project="https://tbrqqjrzknhdnwcpkqro.supabase.co"; window.__desktopSyntheticExchange={count:0,challenge:null};
 window.fetch=async(input,init={})=>{const u=new URL(typeof input==="string"?input:input.url,location.href);if(u.origin!==project||u.pathname==="/auth/v1/settings")return originalFetch(input,init);
 const trace=window.__desktopSyntheticExchange;let data;
 if(u.pathname==="/auth/v1/token"&&u.searchParams.get("grant_type")==="pkce"){const body=JSON.parse(init.body);if(body.auth_code!=="synthetic-desktop-code"||typeof body.code_verifier!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(body.code_verifier))return new Response("{}",{status:400});trace.count++;trace.verifier=body.code_verifier;data={access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600};}
 else if(u.pathname==="/auth/v1/user"){data={id:"fixture-user",email:"fixture@example.invalid",is_anonymous:false}}
 else if(u.pathname==="/rest/v1/rpc/metabolic_read")data={revision:0,journal:null};
 else if(u.pathname==="/rest/v1/rpc/metabolic_write")data={saved:true,revision:1};
 else if(u.pathname==="/auth/v1/logout"){trace.logout=(trace.logout||0)+1;data={}}
 else return new Response("{}",{status:400});
 return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json"}})};
 document.querySelector("#keepSignedIn").checked=true;document.querySelector("#oauth-google").click();return true;`);
 const third=new URL(await readLaunch(3));assert.equal(third.searchParams.get("provider"),"google");
 const report=await wait(async()=>{try{return JSON.parse(await readFile(launchFile+'.3.json','utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},'actual external browser synthetic-code callback');assert.equal(report.loopbackStatus,200);assert.equal(report.cancelled,false);
 await wait(async()=>evaluate('return window.metabolicVerifiedId==="fixture-user"'),'synthetic account verification');
 const exchange=await evaluate('const v=window.__desktopSyntheticExchange;const result={count:v.count,verifier:v.verifier,remember:localStorage.getItem("metabolic.somniel.v1"),pending:localStorage.getItem("metabolic.desktop.oauth.v1")};delete v.verifier;return result');
 assert.equal(exchange.count,1);assert.equal(createHash('sha256').update(exchange.verifier).digest('base64url'),third.searchParams.get('code_challenge'));assert.equal(exchange.remember,'fixture-refresh');assert.equal(exchange.pending,null);
 console.log('PASS native actual loopback synthetic one-use PKCE code/verifier against captured official S256 challenge + local remembered session (all account API responses isolated).');
 const postSignInFrame=await evaluate(`return new Promise(resolve=>{const f=document.createElement("iframe");f.src=${JSON.stringify(hostile)};const timer=setTimeout(()=>resolve({timeout:true}),10000);window.addEventListener("message",function handler(e){if(e.origin===${JSON.stringify(hostile)}&&e.source===f.contentWindow&&e.data?.kind==="hostile-fixture"){window.removeEventListener("message",handler);clearTimeout(timer);f.remove();resolve(e.data.result)}},false);document.body.append(f)})`);
 assert.ok(!postSignInFrame.timeout&&postSignInFrame.parentStorageBlocked&&postSignInFrame.accepted.length===0,'remembered session exposed to hostile origin');
 await evaluate('Array.from(document.querySelectorAll(".sl-account-actions button")).find(x=>x.textContent.trim()==="Sign Out")?.click();return true;');
 await wait(async()=>evaluate('return !localStorage.getItem("metabolic.somniel.v1")&&!window.metabolicVerifiedId&&!!document.querySelector("#oauth-telegram")&&!document.querySelector("#oauth-telegram").disabled'),'actual logout and remembered token removal');
 assert.equal(await evaluate('return window.__desktopSyntheticExchange.logout'),1);
 await evaluate('document.querySelector("#keepSignedIn").checked=false;document.querySelector("#oauth-telegram").click();return true;');
 const fourth=new URL(await readLaunch(4));assert.equal(fourth.searchParams.get("provider"),"custom:telegram");
 const fourthReport=await wait(async()=>{try{return JSON.parse(await readFile(launchFile+'.4.json','utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},'actual external Telegram/browser memory-only synthetic return');
 assert.equal(fourthReport.loopbackStatus,200);await wait(async()=>evaluate('return window.metabolicVerifiedId==="fixture-user"'),'memory-only verified session');
 const memory=await evaluate('const v=window.__desktopSyntheticExchange;const result={count:v.count,verifier:v.verifier,persisted:localStorage.getItem("metabolic.somniel.v1")};delete v.verifier;return result');
 assert.equal(memory.count,2);assert.equal(memory.persisted,null);assert.equal(createHash('sha256').update(memory.verifier).digest('base64url'),fourth.searchParams.get('code_challenge'));
 console.log('PASS real native remembered-account logout removes stored token; hostile origin cannot read it; unchecked Telegram sign-in verified in memory only, no refresh token on disk');


}finally{fixture?.close();ev.close()}
