import test from 'node:test';import assert from 'node:assert/strict';
import {DesktopOAuthClient,isDesktopContainer} from '../public/somniel-desktop-oauth.mjs';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import vm from 'node:vm';
const N='A'.repeat(32),G='B'.repeat(32),V='C'.repeat(43),P='metabolic.desktop.oauth.v1';
const memory=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const desktop=(protocol='http:',hostname='sur.localhost',hash='')=>({protocol,hostname,pathname:'/index.html',port:'',username:'',password:'',search:'',hash});
test('only exact desktop top level and genuine capability handshake enables provider controls',async()=>{
 const w={__TAURI__:{core:{invoke:async(cmd,arg)=>{assert.equal(cmd,'desktop_oauth');assert.deepEqual(arg,{request:{action:'capability'}});return{kind:'capability',gate:G}}}}};w.top=w.self=w;
 for(const l of [desktop(),desktop('https:'),desktop('sur:','localhost','#settings')]){assert.equal(isDesktopContainer(w,l),true);assert.ok(await DesktopOAuthClient.connect(w,l,memory(),{}))}
 for(const l of [{...desktop(),hostname:'evil.invalid'},{...desktop(),pathname:'/other.html'},{...desktop(),port:'88'},{...desktop(),search:'?a=b'},{...desktop(),hash:'#other'},desktop('https:','localhost')]){assert.equal(await DesktopOAuthClient.connect(w,l,memory(),{}),null)}
 w.top={};assert.equal(await DesktopOAuthClient.connect(w,desktop(),memory(),{}),null);w.top=w.self;delete w.__TAURI__;assert.equal(await DesktopOAuthClient.connect(w,desktop(),memory(),{}),null);
});
test('nonce-bound native result consumed once, actual verifier not exposed in storage, remember checkbox respected',async()=>{
 const s=memory(),calls=[],codes=[],errors=[];let take=0,visible=false;const client=new DesktopOAuthClient(async(cmd,{request})=>{calls.push(request);if(request.action==='start')return{kind:'started',nonce:N};if(request.action==='take')return ++take===1?{kind:'pending'}:{kind:'callback',nonce:N,code:'fixture-code',verifier:V};return{kind:'cancelled'}},G,s,{onCode:(...x)=>codes.push(x),onError:e=>errors.push(e),visible:()=>visible,clock:()=>123456,schedule:()=>1,unschedule:()=>{}});
 await client.begin('google',true);assert.deepEqual(calls,[{action:'start',gate:G,provider:'google'}]);assert.equal(s.getItem(P).includes(V),false);assert.equal(s.getItem(P).includes('fixture-code'),false);visible=true;await client.poll(client.proof());assert.equal(codes.length,0);client.timer=undefined;await client.poll(client.proof());assert.deepEqual(codes,[['fixture-code',V,true]]);assert.equal(s.getItem(P),null);client.resume();assert.equal(calls.length,3);assert.deepEqual(errors,[]);await assert.rejects(()=>client.begin('https://evil.invalid',true));
});
test('wrong callback, malformed bridge, cancellation and expiry fail closed',async()=>{
 for(const reply of [{kind:'callback',nonce:G,code:'fake',verifier:V},{kind:'callback',nonce:N,code:'https://evil.invalid',verifier:V},{kind:'callback',nonce:N,code:'fake',verifier:'bad'},{kind:'callback',nonce:N,code:'fake',verifier:V,extra:1},{kind:'cancelled'},{kind:'expired'}]){const s=memory(),errors=[],codes=[];const c=new DesktopOAuthClient(async(_,{request})=>request.action==='start'?{kind:'started',nonce:N}:reply,G,s,{onCode:(...v)=>codes.push(v),onError:e=>errors.push(e),visible:()=>false,clock:()=>1000});await c.begin('custom:telegram',false);await c.poll(c.proof());assert.equal(codes.length,0);assert.equal(s.getItem(P),null);assert.equal(errors.length,1)}
});
test('fixed HTTPS callback exact CSP hash, loopback host/path/nonce and no arbitrary redirect',()=>{
 const doc=readFileSync(new URL('../public/desktop-oauth-callback.html',import.meta.url),'utf8'),code=doc.match(/<script>([\s\S]+?)<\/script>/)[1];const digest=createHash('sha256').update(code).digest('base64');assert.ok(doc.includes("sha256-"+digest));assert.ok(doc.includes('no-referrer'));assert.ok(readFileSync(new URL('../server.mjs',import.meta.url),'utf8').includes('sha256-'+digest));
 const run=(url,framed=false)=>{let replacement=null,clean=null,notice={textContent:''};const window={};window.self=window;window.top=framed?{}:window;vm.runInNewContext(code,{window,URL,location:{href:url,replace:v=>replacement=v},history:{replaceState:(_a,_b,v)=>clean=v},document:{getElementById:()=>notice}});return{replacement,clean,notice:notice.textContent}};
 const base='https://metabolic.somniel.com/desktop-oauth-callback.html?nonce='+N+'&port=54321';
 assert.deepEqual(run(base+'&code=synthetic-code'),{replacement:'http://127.0.0.1:54321/metabolic-oauth-callback/'+N+'?code=synthetic-code',clean:'/desktop-oauth-callback.html',notice:''});assert.equal(run(base+'&code=synthetic-code',true).replacement,null);assert.equal(run(base+'&error=access_denied').replacement,'http://127.0.0.1:54321/metabolic-oauth-callback/'+N+'?error=oauth_failed');
 for(const url of [base+'&code=c&code=d',base+'&code=x&redirect=https://evil.invalid',base+'&code=x&error=y',base.replace('54321','9')+'&code=x',base.replace('54321','65536')+'&code=x',base.replace('54321','00001')+'&code=x',base.replace(N,'bad')+'&code=x',base.replace('metabolic.somniel.com','evil.invalid')+'&code=x',base+'&code=https:%2f%2fevil.invalid',base+'#code=bad']){assert.equal(run(url).replacement,null,url)}
});

test('native code exchange is single-flight even after proof is consumed',async()=>{
 const s=memory(),calls=[];let finish,entered;const done=new Promise(r=>finish=r),inExchange=new Promise(r=>entered=r);
 const c=new DesktopOAuthClient(async(_,{request})=>{calls.push(request.action);return request.action==='start'?{kind:'started',nonce:N}:{kind:'callback',nonce:N,code:'fixture',verifier:V}},G,s,{onCode:async()=>{entered();await done},visible:()=>false});
 await c.begin('google',true);const poll=c.poll(c.proof());await inExchange;assert.equal(s.getItem(P),null);await assert.rejects(()=>c.begin('custom:telegram',true),/in progress/);assert.deepEqual(calls,['start','take']);finish();await poll;await c.begin('custom:telegram',true);assert.deepEqual(calls,['start','take','start']);
});
