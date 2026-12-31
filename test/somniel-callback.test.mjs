import test from 'node:test';import assert from 'node:assert/strict';import {oauthURL,PROJECT} from '../public/somniel-identity.mjs';import {readFileSync} from 'node:fs';
test('MeTABolic uses canonical Somniel callback for OAuth and email confirmation',()=>{const source=readFileSync(new URL('../public/somniel.mjs',import.meta.url),'utf8');const callback='https://marcusdhaynes.github.io/Somniel/somniel-login/account/';assert.ok(source.includes("const CALLBACK='"+callback+"'"));assert.ok(source.includes('api.oauthURL(provider,callback,challenge)'));assert.ok(source.includes('redirectTo:CALLBACK'));assert.ok(source.includes('nonce!==pending.nonce'));const u=new URL(oauthURL('google',callback,'a'.repeat(43)));assert.equal(u.origin,PROJECT);assert.equal(u.searchParams.get('redirect_to'),callback);assert.equal(u.searchParams.get('code_challenge_method'),'s256');assert.ok(source.includes("target.searchParams.set('metabolic_oauth',nonce)"))});

test('exact real website entries use same-origin state-bearing direct callbacks, not the shared relay', async()=>{
 const {default:vm}=await import('node:vm');const {webcrypto}=await import('node:crypto');
 const src=readFileSync(new URL('../public/somniel.mjs',import.meta.url),'utf8');
 const eligibility=src.slice(src.indexOf('const pagesHosted='),src.indexOf('const encode='));
 const begin=src.slice(src.indexOf('async function beginOAuth('),src.indexOf('\nasync function modules()'));
 for(const [url,direct,hosted] of [
  ['https://metabolic.somniel.com/',true,true],
  ['https://metabolic.somniel.com/index.html',true,true],
  ['https://www.somniel.com/metabolic/',true,true],
  ['https://somniel.com/metabolic/index.html',true,true],
  ['https://marcusdhaynes.github.io/MeTABolic/',false,true],
  ['https://metabolic.somniel.com.evil.test/',false,false],
  ['https://other.somniel.com/metabolic/',false,false],
  ['https://www.somniel.com/other/',false,false],
  ['http://metabolic.somniel.com/',false,false]
 ]){
  const location=new URL(url),saved=new Map(),storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},calls=[];
  const ctx={URL,location,nativeClient:null,nativeRestoring:false,user:null,identity:{signedIn:false},encode:b=>Buffer.from(b).toString('base64url'),crypto:webcrypto,TextEncoder,Date,window:{top:{sessionStorage:storage,location:{assign:u=>calls.push(u)}}},localStorage:storage,PENDING:'p',VERIFIER:'v',CALLBACK:'https://marcusdhaynes.github.io/Somniel/somniel-login/account/',ownerAdapter:null,api:{oauthURL}};
  vm.createContext(ctx);vm.runInContext(eligibility+'; globalThis.decision={hosted,directHosted};'+begin,ctx);
  assert.equal(ctx.decision.hosted,hosted,url);assert.equal(ctx.decision.directHosted,direct,url);
  if(!hosted){await assert.rejects(()=>ctx.beginOAuth('google'),/hosted MeTABolic/);assert.equal(calls.length,0);continue}
  for(const provider of ['google','custom:telegram']){
   await ctx.beginOAuth(provider);const u=new URL(calls.pop()),target=new URL(u.searchParams.get('redirect_to')),p=JSON.parse(saved.get('v'));
   assert.equal(u.searchParams.get('provider'),provider);assert.equal(u.searchParams.get('code_challenge_method'),'s256');
   assert.equal(u.searchParams.get('code_challenge').length,43);assert.equal(p.verifier.length,43);
   if(direct){assert.equal(target.origin,location.origin);assert.equal(target.pathname,location.pathname);assert.equal(target.searchParams.get('metabolic_oauth'),p.nonce)}
   else assert.equal(target.href,ctx.CALLBACK);
  }
 }
});

test('same-document PKCE completion accepts matching proof only and does not rotate fresh token',async()=>{
 const {default:vm}=await import('node:vm');
 const src=readFileSync(new URL('../public/somniel.mjs',import.meta.url),'utf8');
 const begin=src.indexOf(" if(url.searchParams.has('metabolic_oauth')"),end=src.indexOf(" }else if(await identity.restore()",begin);
 const block=src.slice(begin,end)+' }';
 const nonce='n'.repeat(32),verifier='v'.repeat(43),proof=JSON.stringify({nonce,verifier,provider:'google',started:Date.now()});
 const run=async({correct=true,staleSession=false}={})=>{
  const url=new URL('https://metabolic.somniel.com/?metabolic_oauth='+nonce+'&code=fixture-code');
  const session=new Map([['v',staleSession?JSON.stringify({...JSON.parse(proof),nonce:'different'}):proof]]),local=new Map([['v',correct?proof:JSON.stringify({...JSON.parse(proof),nonce:'other'})]]);
  if(!correct)session.set('v',JSON.stringify({...JSON.parse(proof),nonce:'unrelated'}));
  const storage=m=>({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
  const calls=[],ctx={url,sessionStorage:storage(session),localStorage:storage(local),PENDING:'p',VERIFIER:'v',Date,ownerAdapter:null,location:{replace:()=>{throw Error('Unexpected app reload')}},history:{replaceState:(_a,_b,path)=>calls.push(['clean',path])},identity:{exchangeCode:async(c,v)=>{calls.push(['exchange',c,v]);local.set('metabolic.somniel.v1','synthetic-refresh')}},verified:async()=>calls.push(['verified']),returningToApp:false};
  vm.createContext(ctx);vm.runInContext('async function complete(){'+block+'}',ctx);
  if(correct){await ctx.complete();assert.deepEqual(calls,[['exchange','fixture-code',verifier],['clean','/'],['verified']]);assert.equal(local.has('v'),false);assert.equal(session.has('v'),staleSession)}
  else{await assert.rejects(()=>ctx.complete(),/Sign-in could not be completed/);assert.deepEqual(calls,[['clean','/']]);assert.equal(local.has('v'),true);assert.equal(session.has('v'),true)}
 };
 await run();await run({staleSession:true});await run({correct:false});
});
