import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {CATALOG_URL,CATALOG_PUBLIC_KEY} from '../public/catalog-config.mjs';
const headers={apikey:CATALOG_PUBLIC_KEY,Authorization:'Bearer '+CATALOG_PUBLIC_KEY,Origin:'https://marcusdhaynes.github.io'};
for(const [kind,q] of [['off','3017620422003']]){
 const u=new URL(CATALOG_URL);u.searchParams.set('kind',kind);u.searchParams.set('q',q);u.searchParams.set('fresh','1');
 // Upstream availability is external to the app. Retry transient responses,
 // without accepting cached fixtures or a failed lookup as qualification.
 const waits=[0,10_000,25_000,65_000,90_000];
 let last;
 for(let attempt=0;attempt<waits.length;attempt++){
  await delay(waits[attempt]);
  let r;
  try{r=await fetch(u,{headers,signal:AbortSignal.timeout(25_000)})}
  catch(error){last=error;console.warn('Live catalog transport attempt '+(attempt+1)+': '+error.message);continue}
  const d=await r.json().catch(()=>({}));
  if(r.ok){
   assert.equal(r.status,200);assert.equal(r.headers.get('x-catalog-cache'),'live','Live qualification must contact upstream');
   if(kind==='off'){
    assert.equal(String(d.product?.code),q,'Barcode result absent or mismatched');
    assert.ok(d.product?.nutriments&&Object.keys(d.product.nutriments).length,'Nutrition data absent');
   }else assert.ok(d.suggestions?.length,'Exercise result absent');
   last=null;console.log('Verified '+kind+' upstream lookup on attempt '+(attempt+1));break;
  }
  last=new Error(kind+' catalog HTTP '+r.status+' '+JSON.stringify(d).slice(0,200));
  if(![408,429,500,502,503,504].includes(r.status))throw last;
  console.warn('Transient live catalog failure, attempt '+(attempt+1)+'/'+waits.length+': '+last.message);
  const retryAfter=Number(r.headers.get('retry-after'));
  if(attempt+1<waits.length&&Number.isFinite(retryAfter)&&retryAfter>0)waits[attempt+1]=Math.max(waits[attempt+1],Math.min(120_000,retryAfter*1000));
 }
 if(last)throw last;
}
