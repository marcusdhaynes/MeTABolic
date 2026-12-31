// Verify the documented apex-to-www handoff, and the exact published release.
// Keep the origin allowlist narrow; never accept an arbitrary redirected host.
import assert from 'node:assert/strict';
const official='https://marcusdhaynes.github.io/MeTABolic/';
const mirror='https://metabolic.somniel.com/';
const entry='https://somniel.com/metabolic/';
const wwwEntry='https://www.somniel.com/metabolic/';
const entries=[entry,wwwEntry],launchTargets=[official,mirror];
const portalOrigins=new Set(['https://somniel.com','https://www.somniel.com']);
const isPortal=url=>portalOrigins.has(url.origin)&&/^\/metabolic\/?$/.test(url.pathname);
const isPages=url=>url.origin===new URL(official).origin&&/^\/MeTABolic\/(?:index\.html)?$/.test(url.pathname);
const isMirror=url=>url.origin===new URL(mirror).origin&&/^\/(?:index\.html)?$/.test(url.pathname);
const isOfficial=url=>isPages(url)||isMirror(url);
const matchesTarget=(url,target)=>target===official?isPages(url):target===mirror&&isMirror(url);
function handoffTarget(body){
 assert.ok(body.includes('data-somniel-project="metabolic"'),'Somniel route is not a MeTABolic launch page');
 assert.ok(body.includes('data-project-mode="handoff"'),'Unexpected Somniel project mode');
 // Only these two fixed, authenticated app-owned destinations are reviewed.
 // Require an exact href and reject ambiguous or conflicting refresh targets.
 const targets=launchTargets.filter(target=>body.includes('href="'+target+'"'));
 assert.equal(targets.length,1,'Somniel does not launch one reviewed MeTABolic origin');
 const target=targets[0],refresh=[...body.matchAll(/<meta\b[^>]*http-equiv\s*=\s*(['"])refresh\1[^>]*>/gi)];
 assert.ok(refresh.length<=1,'Ambiguous Somniel refresh target');
 if(refresh.length){const value=refresh[0][0].match(/\bcontent\s*=\s*(['"])(.*?)\1/i)?.[2];assert.equal(value,'0;url='+target,'Unexpected Somniel refresh target')}
 return target;
}
async function verifyShell(get,shell,expected){
 const shellUrl=new URL(shell.url);
 assert.ok(isPortal(shellUrl)||isOfficial(shellUrl),'Unexpected application origin: '+shellUrl.origin+shellUrl.pathname);
 assert.ok(shell.body.includes('name="metabolic-build" content="'+expected+'"'),'Public entry point does not deliver expected commit');
 const app=shell.body.match(/src="(app-release-[a-f0-9]{16}\.mjs)"/)?.[1];
 const auth=shell.body.match(/src="(somniel-release-[a-f0-9]{16}\.mjs)"/)?.[1];
 assert.ok(app,'Versioned application entry missing');assert.ok(auth,'Versioned Somniel Login entry missing');
 const getExact=async path=>{
  const wanted=new URL(path,shell.url),r=await get(wanted),actual=new URL(r.url);
  assert.equal(actual.origin+actual.pathname,wanted.origin+wanted.pathname,'Unexpected release asset redirect');
  return r.body;
 };
 const appSource=await getExact(app),planner=appSource.match(/planner-release-[a-f0-9]{16}\.mjs/)?.[0];
 assert.ok(planner,'Versioned planner import missing');
 const plannerSource=await getExact(planner),authSource=await getExact(auth);
 assert.ok(plannerSource.includes('data-schedule-design="owner-blueprint-v3"'),'Public entry does not deliver redesigned planner');
 assert.ok(authSource.includes('const directHosted=')&&authSource.includes("target.searchParams.set('metabolic_oauth',nonce)"),'Public entry does not deliver repaired exact-origin login');
 return {shellUrl,bytes:[shell.body,appSource,plannerSource,authSource]};
}
async function verify(get,expected,start=entry){
 assert.ok(entries.includes(start),'Unreviewed public entry');
 const landing=await get(start),url=new URL(landing.url);
 assert.ok(isPortal(url)||isOfficial(url),'Unexpected public launch destination: '+url.origin+url.pathname);
 let shell=landing;
 if(isPortal(url)&&!landing.body.includes('name="metabolic-build"')){
  const target=handoffTarget(landing.body);
  shell=await get(target);
  assert.ok(matchesTarget(new URL(shell.url),target),'Somniel handoff did not reach its exact reviewed origin');
 }
 const launched=await verifyShell(get,shell,expected);
 // Always verify the authoritative Pages source, including when the real
 // public route redirects users to its reviewed exact custom-host mirror.
 // The mirror must serve the exact same shell and versioned app/planner/login
 // bytes; matching only a hostname or build label is insufficient.
 if(!isPages(launched.shellUrl)){
  const canonical=await get(official);
  assert.ok(isPages(new URL(canonical.url)),'Unexpected authoritative Pages origin');
  const pages=await verifyShell(get,canonical,expected);
  if(isMirror(launched.shellUrl))assert.deepEqual(launched.bytes,pages.bytes,'Reviewed mirror bytes differ from authoritative Pages');
 }
 return launched.shellUrl;
}
// Offline deterministic cases for both documented exact handoff targets.
async function selfTest(){
 const sha='a'.repeat(40),id='b'.repeat(16),handoff=target=>'<main data-somniel-project="metabolic" data-project-mode="handoff"><a href="'+target+'">Open</a></main>',refresh=target=>'<meta http-equiv="refresh" content="0;url='+target+'">',html='<meta name="metabolic-build" content="'+sha+'"><script src="app-release-'+id+'.mjs"></script><script src="somniel-release-'+id+'.mjs"></script>';
 const fixture=(landingUrl,body=handoff(official),options={},start=entry)=>async input=>{
  const u=new URL(input);
  if(u.href===start)return {url:landingUrl,body};
  if(u.href===official)return {url:official,body:options.pagesHtml||html};
  if(u.href===mirror)return {url:options.mirrorUrl||mirror,body:options.mirrorHtml||html};
  if(u.pathname.endsWith('/app-release-'+id+'.mjs'))return {url:u.href,body:'import "./planner-release-'+id+'.mjs"'};
  if(u.pathname.endsWith('/planner-release-'+id+'.mjs'))return {url:u.href,body:'data-schedule-design="owner-blueprint-v3"'};
  if(u.pathname.endsWith('/somniel-release-'+id+'.mjs'))return {url:options.assetRedirect&&u.origin===new URL(mirror).origin?'https://unreviewed.example/'+u.pathname.split('/').at(-1):u.href,body:"const directHosted=true; target.searchParams.set('metabolic_oauth',nonce);"+(options.mirrorAuthDiff&&u.origin===new URL(mirror).origin?'changed':'')};
  throw Error('Unexpected fixture request '+u.href);
 };
 for(const start of entries){
  assert.equal((await verify(fixture(start,handoff(official),{},start),sha,start)).href,official);
  assert.equal((await verify(fixture(start,refresh(mirror)+handoff(mirror),{},start),sha,start)).href,mirror);
 }
 assert.equal((await verify(fixture(official,html),sha)).href,official);
 assert.equal((await verify(fixture(mirror,html),sha)).href,mirror);
 await assert.rejects(verify(fixture('https://unreviewed.example/metabolic/'),sha),/Unexpected public launch destination/);
 await assert.rejects(verify(fixture('https://www.somniel.com/login'),sha),/Unexpected public launch destination/);
 await assert.rejects(verify(fixture(wwwEntry,handoff('https://example.com/')),sha),/one reviewed MeTABolic origin/);
 await assert.rejects(verify(fixture(wwwEntry,handoff('https://metabolic.somniel.com.evil.example/')),sha),/one reviewed MeTABolic origin/);
 await assert.rejects(verify(fixture(wwwEntry,handoff('https://metabolic.somniel.com/unreviewed/')),sha),/one reviewed MeTABolic origin/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(official)+handoff(mirror)),sha),/one reviewed MeTABolic origin/);
 await assert.rejects(verify(fixture(wwwEntry,refresh('https://evil.example/')+handoff(mirror)),sha),/Unexpected Somniel refresh target/);
 await assert.rejects(verify(fixture(wwwEntry,refresh(mirror)+refresh(official)+handoff(mirror)),sha),/Ambiguous Somniel refresh target/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(mirror),{mirrorUrl:'https://metabolic.somniel.com/other/'}),sha),/exact reviewed origin/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(mirror),{mirrorHtml:html.replace(sha,'c'.repeat(40))}),sha),/expected commit/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(mirror),{pagesHtml:html.replace(sha,'c'.repeat(40))}),sha),/expected commit/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(official),{pagesHtml:html.replace(sha,'c'.repeat(40))}),sha),/expected commit/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(mirror),{mirrorAuthDiff:true}),sha),/mirror bytes differ/);
 await assert.rejects(verify(fixture(wwwEntry,handoff(mirror),{assetRedirect:true}),sha),/Unexpected release asset redirect/);
 await assert.rejects(verify(async()=>{throw Error('connection timeout')},sha,wwwEntry),/connection timeout/);
 await assert.rejects(verify(fixture(wwwEntry),sha,'https://unreviewed.example/'),/Unreviewed public entry/);
 console.log('PASS 22 strict public-entry cases: exact GitHub Pages + direct mirror, actual auth bytes, wrong host/path/source/refresh/asset rejection');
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
