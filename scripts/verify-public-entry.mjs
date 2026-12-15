// Verify the documented apex-to-www handoff, and the exact published release.
// Keep the origin allowlist narrow; never accept an arbitrary redirected host.
import assert from 'node:assert/strict';
const official='https://marcusdhaynes.github.io/MeTABolic/';
const entry='https://somniel.com/metabolic/';
const wwwEntry='https://www.somniel.com/metabolic/';
const entries=[entry,wwwEntry];
const portalOrigins=new Set(['https://somniel.com','https://www.somniel.com']);
const isPortal=url=>portalOrigins.has(url.origin)&&/^\/metabolic\/?$/.test(url.pathname);
const isOfficial=url=>url.origin===new URL(official).origin&&/^\/MeTABolic\/(?:index\.html)?$/.test(url.pathname);
async function verify(get,expected,start=entry){
 assert.ok(entries.includes(start),'Unreviewed public entry');
 const landing=await get(start),url=new URL(landing.url);
 assert.ok(isPortal(url)||isOfficial(url),'Unexpected public launch destination: '+url.origin+url.pathname);
 let shell=landing;
 if(isPortal(url)&&!landing.body.includes('name="metabolic-build"')){
  assert.ok(landing.body.includes('data-somniel-project="metabolic"'),'Somniel route is not a MeTABolic launch page: '+url.origin+url.pathname);
  assert.ok(landing.body.includes('data-project-mode="handoff"'),'Unexpected Somniel project mode');
  assert.ok(landing.body.includes('href="'+official+'"'),'Somniel does not launch the reviewed Pages origin');
  shell=await get(official);
 }
 const shellUrl=new URL(shell.url);
 assert.ok(isPortal(shellUrl)||isOfficial(shellUrl),'Unexpected application origin: '+shellUrl.origin+shellUrl.pathname);
 assert.ok(shell.body.includes('name="metabolic-build" content="'+expected+'"'),'Public entry point does not deliver expected commit');
 const app=shell.body.match(/src="(app-release-[a-f0-9]{16}\.mjs)"/)?.[1];
 assert.ok(app,'Versioned application entry missing');
 const appSource=(await get(new URL(app,shell.url))).body;
 const planner=appSource.match(/planner-release-[a-f0-9]{16}\.mjs/)?.[0];
 assert.ok(planner,'Versioned planner import missing');
 assert.ok((await get(new URL(planner,shell.url))).body.includes('data-schedule-design="owner-blueprint-v3"'),'Public entry does not deliver redesigned planner');
 return shellUrl;
}
// Offline deterministic regression cases for the documented production route.
async function selfTest(){
 const sha='a'.repeat(40),id='b'.repeat(16),handoff='<main data-somniel-project="metabolic" data-project-mode="handoff"><a href="'+official+'">Open</a></main>',html='<meta name="metabolic-build" content="'+sha+'"><script src="app-release-'+id+'.mjs"></script>';
 const fixture=(landingUrl,body=handoff,shell=html,start=entry)=>async input=>{
  const u=new URL(input);
  if(u.href===start)return {url:landingUrl,body};
  if(u.href===official)return {url:official,body:shell};
  if(u.pathname.endsWith('/app-release-'+id+'.mjs'))return {url:u.href,body:'import "./planner-release-'+id+'.mjs"'};
  if(u.pathname.endsWith('/planner-release-'+id+'.mjs'))return {url:u.href,body:'data-schedule-design="owner-blueprint-v3"'};
  throw Error('Unexpected fixture request '+u.href);
 };
 for(const url of [entry,'https://www.somniel.com/metabolic/'])assert.equal((await verify(fixture(url),sha)).href,official);
 assert.equal((await verify(fixture(official,html),sha)).href,official);
 await assert.rejects(verify(fixture('https://unreviewed.example/metabolic/'),sha),/Unexpected public launch destination/);
 await assert.rejects(verify(fixture('https://www.somniel.com/login'),sha),/Unexpected public launch destination/);
 await assert.rejects(verify(fixture('https://www.somniel.com/metabolic/',handoff.replace(official,'https://example.com/')),sha),/reviewed Pages origin/);
 await assert.rejects(verify(fixture('https://www.somniel.com/metabolic/',handoff,html.replace(sha,'c'.repeat(40))),sha),/expected commit/);
 assert.equal((await verify(fixture(wwwEntry,handoff,html,wwwEntry),sha,wwwEntry)).href,official);
 await assert.rejects(verify(async()=>{throw Error('connection timeout')},sha,wwwEntry),/connection timeout/);
 await assert.rejects(verify(fixture(wwwEntry),sha,'https://unreviewed.example/'),/Unreviewed public entry/);
 console.log('PASS 10 public-entry regression cases including independent www and transport failure');
}
if(process.argv.includes('--self-test'))await selfTest();
else{
 const expected=process.env.GITHUB_SHA;
 const start=process.env.PUBLIC_ENTRY_URL||entry;
 assert.ok(entries.includes(start),'Unreviewed public entry');
 assert.match(expected||'',/^[a-f0-9]{40}$/);
 async function get(url){
  const u=new URL(url);u.searchParams.set('verify-release',expected+'-'+Date.now());
  // Report the exact failing request and transport error, not just "fetch failed".
  let response;
  try{response=await fetch(u,{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)})}
  catch(e){throw new Error('HTTPS request '+u.origin+u.pathname+': '+(e.cause?.code||e.name)+' '+(e.cause?.message||e.message),{cause:e})}
  assert.ok(response.ok,'HTTP '+response.status+' at '+u.origin+u.pathname);
  // Never accept silently redirected module assets.
  if(/\.(mjs|css)$/.test(u.pathname))assert.equal(new URL(response.url).origin+new URL(response.url).pathname,u.origin+u.pathname,'Unexpected release asset redirect');
  return {url:response.url,body:await response.text()};
 }
 let last;
 for(let attempt=0;attempt<6;attempt++){
  try{
   const shell=await verify(get,expected,start);
   console.log('PASS verified public launch '+start+' → '+shell.origin+shell.pathname+' at '+expected);
   last=null;break;
  }catch(e){last=e;console.error('Public launch verification '+(attempt+1)+': '+e.message);if(attempt<5)await new Promise(r=>setTimeout(r,5000))}
 }
 if(last)throw last;
}
