import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {NativeOAuthClient,NATIVE_PENDING,nativeSupport,providerAvailability,AVAILABILITY_URL} from '../public/somniel-native-oauth.mjs';
import {SomnielIdentity} from '../public/somniel-identity.mjs';
const storage=()=>{let m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const known=['google','github','custom:telegram','custom:other'];
const configured={google:true,github:true,'custom:telegram':false,'custom:other':false};
test('dynamic provider availability, fail closed; provider status changes without APK',async()=>{
 const identity={providers:async()=>configured};
 let p={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']};
 const fetcher=async(url,opts)=>{assert.equal(url,AVAILABILITY_URL);assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');return {ok:true,json:async()=>p}};
 assert.deepEqual(await providerAvailability(identity,known,fetcher),{google:true,github:true,'custom:telegram':true,'custom:other':false});
 p={schemaVersion:1,disabled:['google','custom:telegram'],enabledCustom:['custom:telegram','custom:other']};
 assert.deepEqual(await providerAvailability(identity,known,fetcher),{google:false,github:true,'custom:telegram':false,'custom:other':true});
 for(const bad of [{schemaVersion:2,disabled:[],enabledCustom:[]},{schemaVersion:1,disabled:['evil'],enabledCustom:[]},{schemaVersion:1,disabled:[],enabledCustom:['github']},{schemaVersion:1,disabled:['github','github'],enabledCustom:[]},{schemaVersion:1,disabled:[],enabledCustom:[],extra:true}]){
  p=bad;await assert.rejects(()=>providerAvailability(identity,known,fetcher));
 }
 await assert.rejects(()=>providerAvailability(identity,known,async()=>({ok:false})));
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
 const client=new NativeOAuthClient(bridge,s,{clock:()=>now,onCode:(c,v)=>identity.exchangeCode(c,v),onError:e=>errors.push(e)});
 await client.begin('custom:future-provider');
 const proof=JSON.parse(s.getItem(NATIVE_PENDING)),start=sent.pop();
 assert.equal(start.provider,'custom:future-provider');assert.equal(start.action,'start');assert.equal(start.nonce,proof.nonce);
 assert.equal(start.challenge,createHash('sha256').update(proof.verifier).digest('base64url'));
 assert.equal(Object.hasOwn(start,'verifier'),false);assert.equal(JSON.stringify(start).includes(proof.verifier),false);
 // New WebView after process death sees persisted verifier, resumes only nonce.
 const fresh=new NativeOAuthClient(bridge,s,{clock:()=>now,onCode:(c,v)=>identity.exchangeCode(c,v),onError:e=>errors.push(e)});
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
