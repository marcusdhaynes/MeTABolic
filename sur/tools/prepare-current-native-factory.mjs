// Exact current factory for one same-signer native shell replacement. This
// verifies original anatomy AND current web source, never signs content.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/';
const [id,rawSha,source]=process.argv.slice(2);
if(!/^metabolic-[a-f0-9]{16}-100\d{4}$/.test(id||'')||!/^[a-f0-9]{64}$/.test(rawSha||'')||!/^[a-f0-9]{40}$/.test(source||''))throw Error('exact current signed source, manifest and release pins required');
const hash=b=>createHash('sha256').update(b).digest('hex');
async function exactResponse(url,{cache='default'}={}){
 for(let retry=0;retry<4;retry++){
  try{
   const r=await fetch(url,{redirect:'error',cache});
   if(r.ok||![429,500,502,503,504].includes(r.status)||retry===3)return r;
   await r.body?.cancel();
  }catch(e){if(retry===3)throw e;}
  await new Promise(resolve=>setTimeout(resolve,1000*2**retry));
 }
 throw Error('unreachable bounded exact fetch retry');
}
const response=await exactResponse(base+'stable.json',{cache:'no-store'}),raw=Buffer.from(await response.arrayBuffer());
if(!response.ok||raw.length>262144||hash(raw)!==rawSha)throw Error('current stable changed; no stale factory promotion');
const m=JSON.parse(raw);
if(!verify(m,{'metabolic-sur-2026-1':pin})||canonical(m)!==raw.toString()||m.appId!=='metabolic'||m.channel!=='stable'||m.releaseId!==id||m.buildNumber<1000385||m.schemaVersion!==2||m.blobBaseUrl!==base+'objects/'||m.entrypoint!=='index.html'||m.rollout?.percent!==100||m.minNativeVersion!=='1.0.0'||m.minSurVersion!=='0.1.0'||m.bridge?.min>1||m.bridge?.max<1||!Number.isSafeInteger(m.totalSizeBytes))throw Error('current signed manifest identity');
const root='sur/dist/bundle',seen=new Set(),files=new Map();
for(const f of m.files){
 if(!/^[a-zA-Z0-9_. -]+(?:\/[a-zA-Z0-9_. -]+)*$/.test(f.path)||f.path.split('/').some(c=>c.startsWith('.')||c.endsWith('.'))||seen.has(f.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(f.sha256)||['sw.js','bundled-release.json'].includes(f.path)||f.kind!=='interface'||!Number.isSafeInteger(f.sizeBytes)||f.sizeBytes<1)throw Error('unsafe file spec');
 seen.add(f.path.toLowerCase());
 const r=await exactResponse(m.blobBaseUrl+f.sha256),b=Buffer.from(await r.arrayBuffer());
 if(!r.ok||b.length!==f.sizeBytes||hash(b)!==f.sha256)throw Error('signed object hash '+f.path);
 files.set(f.path,b);const dest=path.join(root,'interface',f.path);await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,b);
}
if([...files.values()].reduce((a,b)=>a+b.length,0)!==m.totalSizeBytes)throw Error('total size');
const engine=[...files].find(([n])=>/^anatomy-engine-release-[a-f0-9]{16}\.mjs$/.test(n));
const ui=[...files].find(([n])=>/^fitness-ui-release-[a-f0-9]{16}\.mjs$/.test(n));
const index=files.get('index.html');
const webResponse=await exactResponse('https://marcusdhaynes.github.io/MeTABolic/index.html',{cache:'no-store'}),web=Buffer.from(await webResponse.arrayBuffer());
if(!engine||hash(engine[1])!=='25af76c87d9174f9846ea385d7afabf447710e1e3ff1cebedf554134da1e4748'||hash(files.get('anatomy-surface.glb'))!=='ce9859de013c2ee9713dbe3158275208b57be1b4ff31957eca87195b991c0ab1'||!files.has('anatomy-vocabulary.json')||!files.has('anatomy-licenses.txt')||!ui?.[1].toString().includes(engine[0])||!index?.toString().includes('name="metabolic-build" content="'+source+'"')||!webResponse.ok||!index.equals(web))throw Error('original anatomy or exact current live source missing');
if(hash(files.get('catalog.json'))!=='fde91a311677940bb94de670dcff4580c7aede7d255225dff8921dfbe3cec142')throw Error('current approved pinned catalog changed');
await writeFile(path.join(root,'bundled-release.json'),raw);
console.log('PASS exact CURRENT signed factory '+id+' '+seen.size+' files '+m.totalSizeBytes+' B; original 3D engine/GLB, exact current source and unchanged approved catalog');
