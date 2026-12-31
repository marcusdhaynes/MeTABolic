import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import {webcrypto} from 'node:crypto';
const source=readFileSync(new URL('../public/somniel.mjs',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('async function beginOAuth('),source.indexOf('\nasync function modules()'));
function fixture({native=false,owner=true}={}){
 const calls=[],storage=new Map();const st={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)};
 const context={nativeClient:native?{begin:async(...args)=>calls.push(['native',...args])}:null,nativeRestoring:false,user:null,identity:{signedIn:false},hosted:!native,directHosted:false,
 encode:b=>Buffer.from(b).toString('base64url'),crypto:webcrypto,TextEncoder,Date,window:{top:{sessionStorage:st,location:{assign:v=>calls.push(['navigate',v])}}},localStorage:st,PENDING:'p',VERIFIER:'v',CALLBACK:'https://fixture.invalid/callback/',ownerAdapter:owner?{capture:v=>calls.push(['capture',v])}:null,
 api:{oauthURL:(...args)=>{calls.push(['oauth',...args]);return 'https://fixture.invalid/oauth'}}};
 vm.createContext(context);vm.runInContext(fn,context);return{begin:context.beginOAuth,calls,storage};
}
test('hosted MeTABolic opt-in binds the existing PKCE and provider; normal and native login stay unchanged',async()=>{
 const a=fixture();await a.begin('custom:telegram',false,true);
 assert.equal(a.calls[0][0],'capture');assert.equal(a.calls[0][1].requested,true);assert.equal(a.calls[0][1].provider,'custom:telegram');assert.equal(a.calls[0][1].challenge,a.calls[1][3]);assert.equal(a.calls[1][4].ownerConsent,true);assert.equal(JSON.parse(a.storage.get('v')).provider,'custom:telegram');
 const b=fixture();await b.begin('google',false,false);assert.equal(b.calls[0][1].requested,false);assert.equal(b.calls[1].length,4);
 const c=fixture({native:true});await c.begin('custom:telegram',true,false);assert.deepEqual(c.calls,[['native','custom:telegram',true]]);
 const d=fixture({owner:false});await d.begin('custom:telegram',false,false);assert.equal(d.calls[0][0],'oauth');assert.equal(d.calls[0].length,4);
});
test('owner return is optional, exact hosted app only, and normal PKCE token persistence precedes the consent launch',()=>{
 assert.match(source,/const OWNER_CALLBACK='https:\/\/marcusdhaynes\.github\.io\/MeTABolic\/'/);
 assert.match(source,/if\(pagesHosted&&!nativeContainer&&!ownerPrepared\)/);
 assert.ok(source.includes("ownerAdapter.completeOwnerReturn(returned);await verified()"));
 assert.ok(source.indexOf("await identity.exchangeCode(code,pending.verifier)")<source.indexOf("await ownerAdapter.afterPkce({provider:pending.provider"));
 assert.ok(source.includes("if(outcome.kind==='approval-pending'){returningToApp=true;return;}"));
});
