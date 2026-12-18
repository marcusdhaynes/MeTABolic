import test from 'node:test';
import assert from 'node:assert/strict';
import {SomnielIdentity,hostedProviders,TELEGRAM_PROVIDER} from '../public/somniel-identity.mjs';
import {JournalSync} from '../public/journal-sync.mjs';

test('only the hosted adapter uses canonical custom-provider readiness; other sign-in options are preserved',async()=>{
 const identity={providers:async()=>({google:true,'custom:telegram':true})};
 const allow=async()=>({PROVISIONED_CUSTOM_PROVIDERS:[TELEGRAM_PROVIDER,'custom:other']});
 assert.deepEqual(await hostedProviders(identity,{hosted:true,loadReadiness:allow}),{google:true,'custom:telegram':true});
 assert.deepEqual(await hostedProviders(identity,{hosted:false,loadReadiness:()=>assert.fail('do not fetch readiness in unsupported hosts')}),{});
 assert.deepEqual(await hostedProviders(identity,{hosted:true,loadReadiness:async()=>{throw Error('not deployed');}}),{google:true,'custom:telegram':false});
 assert.equal((await hostedProviders(identity,{hosted:true,loadReadiness:async()=>({PROVISIONED_CUSTOM_PROVIDERS:[]})}))[TELEGRAM_PROVIDER],false);
});

const accountId='975ec54b-0000-4122-bfee-ec1ef1a43aba';
const otherId='975ec54b-0000-4122-bfee-ec1ef1a43abc';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const defaults={theme:'calm',uiRevision:7,shape:'circle',foods:[]};
for(const direction of ['existing-email-first','telegram-first-without-email'])test(direction+': the existing journal theme follows the verified UUID across fresh sessions',async()=>{
 const rows=new Map(),tokens=new Map();
 const first=direction==='existing-email-first'?'email':'telegram';
 const second=first==='email'?'telegram':'email';
 const identities=[{provider:first==='telegram'?TELEGRAM_PROVIDER:first}];
 // Provider linking/auth responses are runtime fixtures. JournalSync and the
 // client used by the app are real. Credentials and live data are never used.
 const fetcher=async (href,options)=>{
  const url=new URL(href);const body=JSON.parse(options.body||'{}');
  let data;
  if(url.pathname.endsWith('/token')){
   const provider=body.auth_code??first,id=provider==='different'?otherId:accountId;
   tokens.set(provider,id);data={access_token:provider,refresh_token:'refresh-'+provider,expires_in:3600};
  }else{
   const id=tokens.get(options.headers.Authorization.slice(7));assert.ok(id);
   const row=rows.get(id)??{revision:0,journal:null};
   if(url.pathname.endsWith('/user'))data={id,...(id===accountId?{identities}:{})};
   else if(url.pathname.endsWith('/metabolic_read'))data=row;
   else if(url.pathname.endsWith('/metabolic_write')){
    assert.equal(body.expected_revision,row.revision);
    data={saved:true};rows.set(id,{revision:row.revision+1,journal:body.payload});
   }else assert.fail(url.pathname);
  }
  return {ok:true,status:200,json:async()=>structuredClone(data)};
 };
 const active=[];
 const open=async code=>{
  const storage=mem(),auth=new SomnielIdentity(fetcher,Date.now,storage,{rpcNames:['metabolic_read','metabolic_write']});
  await auth.exchangeCode(code,'a'.repeat(43));
  const user=await auth.getUser();
  let state=structuredClone(defaults);
  const client=new JournalSync(auth,user.id,()=>state,value=>{state=value},()=>{},storage);active.push(client);
  await client.start(await auth.rpc('metabolic_read'),{},structuredClone(defaults),false);
  return {client,user,state:()=>state};
 };
 try{
  const original=await open(first);
  assert.equal(original.user.id,accountId);
  if(first==='telegram')assert.ok(!original.user.email);
  original.state().theme='ocean';original.client.changed();await original.client.run();
  assert.equal(rows.get(accountId).journal.theme,'ocean');
  identities.push({provider:second==='telegram'?TELEGRAM_PROVIDER:second});
  const reopened=await open(second);assert.equal(reopened.user.id,accountId);
  assert.equal(reopened.state().theme,'ocean');
  const other=await open('different');assert.equal(other.user.id,otherId);
  assert.equal(other.state().theme,'calm');
 }finally{active.forEach(c=>c.close());}
});
