// This is the disposable runner's OS HTTPS handler. The production app calls
// the real platform launch API; the handler records only the synthetic
// authorize URL in a private ephemeral test file and opens actual Chromium.
// No login, credentials, or personal account; no production dependency.
import assert from 'node:assert/strict';import {appendFile,readFile,writeFile} from 'node:fs/promises';import {chromium} from 'playwright';
const args=process.argv.slice(2);const file=args.length===2?args.shift():process.env.SYNTHETIC_BROWSER_LAUNCH_CAPTURE;assert.ok(file?.includes('runner')||file?.includes('\\_temp'));assert.equal(args.length,1);
const u=new URL(args[0]);assert.equal(u.origin,'https://tbrqqjrzknhdnwcpkqro.supabase.co');assert.equal(u.pathname,'/auth/v1/authorize');
const provider=u.searchParams.get('provider');assert.ok(['google','custom:telegram'].includes(provider));
const callback=new URL(u.searchParams.get('redirect_to'));assert.equal(callback.origin,'https://metabolic.somniel.com');assert.equal(callback.pathname,'/desktop-oauth-callback.html');
const port=callback.searchParams.get('port'),nonce=callback.searchParams.get('nonce');assert.match(port,/^\d{4,5}$/);assert.match(nonce,/^[A-Za-z0-9_-]{32}$/);assert.equal(u.searchParams.get('code_challenge_method'),'s256');
await appendFile(file,u.href+'\n',{mode:0o600});
const count=(await readFile(file,'utf8')).trim().split(/\r?\n/).length;
const browser=await chromium.launch();try{
 const c=await browser.newContext({serviceWorkers:'block'});const p=await c.newPage();
 let official=false,loopbackStatus=0,noReferrer=false,callbackHeaders=null;
 p.on('request',r=>{const q=new URL(r.url());if((provider==='google'&&q.hostname==='accounts.google.com')||(provider==='custom:telegram'&&q.hostname==='oauth.telegram.org'))official=true;if(q.hostname==='127.0.0.1'&&q.port===port)noReferrer=!r.headers().referer});
 p.on('response',r=>{const q=new URL(r.url());if(q.hostname==='metabolic.somniel.com'&&q.pathname==='/desktop-oauth-callback.html'&&r.status()===200)callbackHeaders=r.headers();if(q.hostname==='127.0.0.1'&&q.port===port&&q.pathname==='/metabolic-oauth-callback/'+nonce)loopbackStatus=r.status()});
 await p.goto(u.href,{waitUntil:'domcontentloaded',timeout:30000}).catch(()=>{});for(let i=0;i<80&&!official;i++)await new Promise(r=>setTimeout(r,250));assert.equal(official,true,'official provider authorization request not observed');
 // The first two attempts explicitly cancel; third simulates a short-lived
 // authorization code solely against an isolated renderer-side fixture.
 if(count<=2)callback.searchParams.set('error','access_denied');else callback.searchParams.set('code','synthetic-desktop-code');
 await p.goto(callback.href,{waitUntil:'domcontentloaded',timeout:30000}).catch(()=>{});for(let i=0;i<80&&loopbackStatus!==200;i++)await new Promise(r=>setTimeout(r,250));assert.equal(loopbackStatus,200);assert.equal(noReferrer,true);assert.ok(callbackHeaders,'Actual HTTPS callback response missing');assert.equal(callbackHeaders['cache-control'],'no-store');assert.equal(callbackHeaders['referrer-policy'],'no-referrer');assert.match(callbackHeaders['content-security-policy']||'',/frame-ancestors 'none'/);await p.waitForURL('http://127.0.0.1:'+port+'/metabolic-oauth-complete');
 await writeFile(file+'.'+count+'.json',JSON.stringify({provider,official,loopbackStatus,cancelled:count<=2,noReferrer}),{mode:0o600});
}finally{await browser.close()}
