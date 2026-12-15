// Read-only verification of the actual public launch route after Pages publishes.
// Somniel deliberately uses a handoff page for MeTABolic; follow only the
// reviewed official URL, never accept an unrelated redirect or a stale shell.
import assert from 'node:assert/strict';
const official='https://marcusdhaynes.github.io/MeTABolic/';
const entry='https://somniel.com/metabolic/';
const expected=process.env.GITHUB_SHA;
assert.match(expected||'',/^[a-f0-9]{40}$/);
async function get(url){
 const u=new URL(url);u.searchParams.set('verify-release',expected+'-'+Date.now());
 const response=await fetch(u,{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000)});
 assert.ok(response.ok,'HTTP '+response.status+' at '+url);
 return {url:response.url,body:await response.text()};
}
let last;
for(let attempt=0;attempt<6;attempt++){
 try{
  const landing=await get(entry),url=new URL(landing.url);
  let shell=landing;
  if(url.hostname==='somniel.com'&&!landing.body.includes('name="metabolic-build"')){
   assert.ok(/data-somniel-project="metabolic"/.test(landing.body),'Somniel route is not a MeTABolic launch page');
   assert.ok(/href="https:\/\/marcusdhaynes\.github\.io\/MeTABolic\/"/.test(landing.body),'Somniel does not launch the reviewed Pages origin');
   shell=await get(official);
  }
  const shellUrl=new URL(shell.url);
  assert.ok(shellUrl.hostname==='somniel.com'||shellUrl.hostname==='marcusdhaynes.github.io','Unexpected application origin');
  assert.ok(shell.body.includes('name="metabolic-build" content="'+expected+'"'),'Public entry point does not deliver expected commit');
  const app=shell.body.match(/src="(app-release-[a-f0-9]{16}\.mjs)"/)?.[1];
  assert.ok(app,'Versioned application entry missing');
  const appSource=(await get(new URL(app,shell.url))).body;
  const planner=appSource.match(/planner-release-[a-f0-9]{16}\.mjs/)?.[0];
  assert.ok(planner,'Versioned planner import missing');
  assert.ok((await get(new URL(planner,shell.url))).body.includes('data-schedule-design="owner-blueprint-v3"'),'Public entry does not deliver redesigned planner');
  console.log('PASS verified public launch '+entry+' → '+shellUrl.origin+shellUrl.pathname+' at '+expected);
  process.exit(0);
 }catch(e){last=e;console.error('Public launch verification '+(attempt+1)+': '+e.message);if(attempt<5)await new Promise(r=>setTimeout(r,5000))}
}
throw last;
