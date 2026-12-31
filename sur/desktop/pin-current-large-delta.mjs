// Independently identify one exact current signed public target. Never seed
// target object files or app data. The existing proof script verifies its
// canonical signature, previous factory and exact target pins again.
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {verify,canonical} from '../shared/sur.mjs';
const [platform]=process.argv.slice(2);
if(!['windows','linux'].includes(platform))throw Error('unknown target platform');
const base='https://marcusdhaynes.github.io/MeTABolic/';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const sha=b=>createHash('sha256').update(b).digest('hex');
let raw,m,source;
for(let attempt=0;attempt<16;attempt++){
 const res=await fetch(base+'sur-v2/stable.json',{redirect:'error',cache:'no-store'});
 if(!res.ok)throw Error('live manifest HTTP '+res.status);
 raw=Buffer.from(await res.arrayBuffer());if(raw.length>262144)throw Error('manifest too large');
 m=JSON.parse(raw);if(!verify(m,{'metabolic-sur-2026-1':pin})||canonical(m)!==raw.toString()||m.appId!=='metabolic'||m.channel!=='stable')throw Error('manifest trust');
 const entry=m.files.find(f=>f.path==='index.html');if(!entry)throw Error('missing index');
 const page=await fetch(base+'index.html',{redirect:'error',cache:'no-store'});if(!page.ok)throw Error('live page HTTP '+page.status);
 const index=Buffer.from(await page.arrayBuffer());
 if(index.length===entry.sizeBytes&&sha(index)===entry.sha256){
  source=index.toString().match(/name="metabolic-build" content="([a-f0-9]{40})"/)?.[1];if(!source)throw Error('missing verified source marker');break;
 }
 console.log('Normal web and signed stable publication temporarily differ; waiting for exact live parity');
 await new Promise(r=>setTimeout(r,15000));
}
if(!source)throw Error('production/source mismatch after bounded publication wait');
const script=platform==='linux'?'prepare-genuine-linux-v2-delta.mjs':'prepare-genuine-v2-delta.mjs';
const run=spawnSync(process.execPath,['sur/desktop/'+script,m.releaseId,sha(raw),source],{stdio:'inherit'});if(run.status!==0)process.exit(run.status??1);
