import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {NativeOAuthClient,NATIVE_PENDING,nativeSupport,providerAvailability,AVAILABILITY_URL,nativeSessionStorage} from '../public/somniel-native-oauth.mjs';
import {SomnielIdentity} from '../public/somniel-identity.mjs';
const storage=()=>{let m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const known=['google','github','custom:telegram','custom:other'];
const configured={google:true,github:true,'custom:telegram':false,'custom:other':false};
test('dynamic provider availability, fail closed; provider status changes without APK',async()=>{
 const identity={providers:async()=>configured};
 let p={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']};
 const fetcher=async(url,opts)=>{const u=new URL(url);assert.equal(u.origin+u.pathname,AVAILABILITY_URL);assert.match(u.searchParams.get('check'),/^\d+$/);assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');return {ok:true,text:async()=>JSON.stringify(p)}};
 assert.deepEqual(await providerAvailability(identity,known,fetcher),{google:true,github:true,'custom:telegram':true,'custom:other':false});
 p={schemaVersion:1,disabled:['google','custom:telegram','future_builtin'],enabledCustom:['custom:telegram','custom:other','custom:future-new']};
 assert.deepEqual(await providerAvailability(identity,known,fetcher),{google:false,github:true,'custom:telegram':false,'custom:other':true});
 for(const bad of [{schemaVersion:2,disabled:[],enabledCustom:[]},{schemaVersion:1,disabled:['https://evil'],enabledCustom:[]},{schemaVersion:1,disabled:[],enabledCustom:['github']},{schemaVersion:1,disabled:['github','github'],enabledCustom:[]},{schemaVersion:1,disabled:[],enabledCustom:[],extra:true}]){
  p=bad;await assert.rejects(()=>providerAvailability(identity,known,fetcher));
 }
 await assert.rejects(()=>providerAvailability(identity,known,async()=>({ok:false})));
 await assert.rejects(()=>providerAvailability(identity,known,async()=>({ok:true,text:async()=>'{"schemaVersion":1,"schemaVersion":1,"disabled":[],"enabledCustom":[]}'})));
 await assert.rejects(()=>providerAvailability(identity,known,async()=>({ok:true,url:'https://evil.invalid/policy',text:async()=>JSON.stringify({schemaVersion:1,disabled:[],enabledCustom:[]})})));
 await assert.rejects(()=>providerAvailability(identity,known,async()=>({ok:true,text:async()=>' '.repeat(8193)})));
 await assert.rejects(()=>providerAvailability({providers:async()=>{throw Error('offline')}},known,fetcher));
});
test('only actual trusted top-level native entry enables bridge',()=>{
 const w={SurOAuthMessage:{postMessage(){}}};w.top=w.self=w;
 const good={origin:'https://localhost',pathname:'/__somniel_sur_native__/r1/index.html'};
 assert.equal(nativeSupport(w,good),true);
 for(const x of [{...good,origin:'https://evil.com'},{...good,pathname:'/index.html'},{...good,pathname:'/__somniel_sur_native__/r1/other.html'}])assert.equal(nativeSupport(w,x),false);
 w.top={};assert.equal(nativeSupport(w,good),false);
});
test('actual native PKCE helper generates verifier, requests fixed bridge, one-use callback exchanges and restores session',async()=>{
 let now=1000000, sent=[], calls=[], errors=[];
 const s=storage(),bridge={postMessage:m=>sent.push(JSON.parse(m))};
 const fetcher=async(url,opts)=>{
  calls.push({url,body:JSON.parse(opts.body)});
  return {ok:true,json:async()=>({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600})};
 };
 const identity=new SomnielIdentity(fetcher,()=>now,s,{sessionKey:'synthetic.session'});
 const client=new NativeOAuthClient(bridge,s,{clock:()=>now,onCode:(c,v,remember)=>{identity.storage=nativeSessionStorage(s,remember);return identity.exchangeCode(c,v)},onError:e=>errors.push(e)});
 await client.begin('custom:future-provider',true);
 const proof=JSON.parse(s.getItem(NATIVE_PENDING)),start=sent.pop();
 assert.equal(start.provider,'custom:future-provider');assert.equal(start.action,'start');assert.equal(start.nonce,proof.nonce);
 assert.equal(start.challenge,createHash('sha256').update(proof.verifier).digest('base64url'));
 assert.equal(Object.hasOwn(start,'verifier'),false);assert.equal(JSON.stringify(start).includes(proof.verifier),false);
 // New WebView after process death sees persisted verifier, resumes only nonce.
 const fresh=new NativeOAuthClient(bridge,s,{clock:()=>now,onCode:(c,v,remember)=>{identity.storage=nativeSessionStorage(s,remember);return identity.exchangeCode(c,v)},onError:e=>errors.push(e)});
 fresh.resume();assert.deepEqual(sent.pop(),{action:'take',nonce:proof.nonce});
 await fresh.receive(JSON.stringify({kind:'callback',nonce:'A'.repeat(32),code:'fake'}));assert.equal(calls.length,0);
 await fresh.receive(JSON.stringify({kind:'callback',nonce:proof.nonce,code:'fake',unexpected:true}));assert.equal(calls.length,0);
 await fresh.receive(JSON.stringify({kind:'callback',nonce:proof.nonce,code:'synthetic-one-use'}));
 assert.equal(calls.length,1);assert.match(calls[0].url,/grant_type=pkce$/);assert.deepEqual(calls[0].body,{auth_code:'synthetic-one-use',code_verifier:proof.verifier});
 assert.equal(s.getItem(NATIVE_PENDING),null);assert.equal(s.getItem('synthetic.session'),'synthetic-refresh');
 await fresh.receive(JSON.stringify({kind:'callback',nonce:proof.nonce,code:'synthetic-one-use'}));assert.equal(calls.length,1);
 const restored=new SomnielIdentity(fetcher,()=>now,s,{sessionKey:'synthetic.session'});assert.equal(await restored.restore(),true);assert.match(calls[1].url,/grant_type=refresh_token$/);
 await assert.rejects(()=>client.begin('https://evil.com'));
 await client.begin('google');const stale=client.proof();now+=600001;client.resume();assert.equal(s.getItem(NATIVE_PENDING),null);
 await client.receive(JSON.stringify({kind:'callback',nonce:stale.nonce,code:'wrong'}));assert.equal(calls.length,2);
 assert.deepEqual(errors,[]);
});

test('unchecked native social sign-in uses memory only, checked remains persistent; explicit boolean survives pending proof',async()=>{
 const s=storage(),bridge={postMessage(){}},fetcher=async()=>({ok:true,json:async()=>({access_token:'a',refresh_token:'r',expires_in:3600})});
 const identity=new SomnielIdentity(fetcher,()=>1000,s,{sessionKey:'synthetic.session'});
 const c=new NativeOAuthClient(bridge,s,{clock:()=>1000,onCode:async(code,verifier,remember)=>{assert.equal(remember,false);identity.storage=nativeSessionStorage(s,remember);await identity.exchangeCode(code,verifier)}});
 await c.begin('google');const p=c.proof();assert.equal(p.remember,false);
 await c.receive(JSON.stringify({kind:'callback',nonce:p.nonce,code:'synthetic-code'}));
 assert.equal(identity.signedIn,true);assert.equal(s.getItem('synthetic.session'),null);
 assert.equal(await new SomnielIdentity(fetcher,()=>1000,s,{sessionKey:'synthetic.session'}).restore(),false);
});

test('rapid double tap never creates a second native provider start or replaces current proof',async()=>{
 const s=storage(),sent=[],bridge={postMessage:m=>sent.push(JSON.parse(m))};let now=10000;
 const c=new NativeOAuthClient(bridge,s,{clock:()=>now,onCode:async()=>{}});
 const results=await Promise.allSettled([c.begin('google',true),c.begin('custom:telegram')]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(sent.length,1);const original=c.proof();
 await assert.rejects(()=>c.begin('custom:telegram'));assert.deepEqual(c.proof(),original);
 now+=1501;await c.begin('custom:telegram');assert.equal(sent.length,2);assert.notEqual(c.proof().nonce,original.nonce);
});

test('bundled identity rejects malformed raw provider metadata before custom policy can enable anything',async()=>{
 for(const data of [{},{external:null},{external:[]},{external:{google:'true'}},{external:{'custom:telegram':1}}]){
  const id=new SomnielIdentity(async()=>({ok:true,json:async()=>data}));
  await assert.rejects(()=>id.providers());
 }
 const valid=new SomnielIdentity(async()=>({ok:true,json:async()=>({external:{google:true,github:false}})}));
 const m=await valid.providers();assert.equal(m.google,true);assert.equal(m.github,false);assert.equal(m['custom:telegram'],false);
});

test('verified account connection clears a stale cancellation recovery only on successful sign-in',async()=>{
 const {readFile}=await import('node:fs/promises'),vm=await import('node:vm');
 const source=await readFile(new URL('../public/somniel.mjs',import.meta.url),'utf8');
 // Execute the actual orchestration function in an isolated DOM/session fixture.
 const start=source.indexOf('async function verified(){'),end=source.indexOf('\nasync function show(',start);
 assert.ok(start>=0&&end>start,'verified function must exist');
 const body=source.slice(start,end);
 const message={textContent:'Previous sign-in was cancelled'},banner={hidden:false,querySelector:selector=>selector==='p'?message:null};
 const principal={id:'synthetic-user'},root={isConnected:true};let rejectConnection=true,shows=0,connections=0;
 const sandbox={identity:{getUser:async()=>principal},window:{metabolicConnect:async(i,next)=>{connections++;assert.equal(next,principal);if(rejectConnection)throw Error('connection failed')}},document:{getElementById:id=>id==='auth-recovery'?banner:null},user:null,authError:message.textContent,root,show:async r=>{assert.equal(r,root);shows++}};
 vm.createContext(sandbox);vm.runInContext(body,sandbox);
 await assert.rejects(()=>sandbox.verified(),/connection failed/);
 assert.equal(banner.hidden,false);assert.equal(message.textContent,'Previous sign-in was cancelled');assert.equal(sandbox.user,null);assert.equal(shows,0);
 rejectConnection=false;await sandbox.verified();
 assert.equal(sandbox.user,principal);assert.equal(banner.hidden,true);assert.equal(message.textContent,'');assert.equal(sandbox.authError,'');assert.equal(connections,2);assert.equal(shows,1);
});
