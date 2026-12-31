// Read-only exact pinned factory input and live target manifest preflight.
// This never downloads target objects or seeds native state/cache.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const [nextId,nextSha,nextSource]=process.argv.slice(2);
if(!/^metabolic-[a-f0-9]{16}-100\d{4}$/.test(nextId)||!/^[a-f0-9]{64}$/.test(nextSha)||!/^[a-f0-9]{40}$/.test(nextSource))throw Error('exact target pins required; no implicit latest target');
const sha=b=>createHash('sha256').update(b).digest('hex');
const trust={'metabolic-sur-2026-1':pin},base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/';
const priorSource='bcd7426f2baccd4191696a5419422c31f300acbe';
const oldRaw=await readFile('sur/desktop-tauri/src-tauri/fixtures/genuine-predecessor-1000371.json');
if(sha(oldRaw)!=='183e678e94b1203e3b3c5e4a607c6f1f8a4077b5d3de61945bcf1638a94c100d')throw Error('prior raw manifest hash');
const m=JSON.parse(oldRaw);
const resp=await fetch(base+'stable.json',{redirect:'error',cache:'no-store'});
if(!resp.ok)throw Error('live stable HTTP '+resp.status);
const nextRaw=Buffer.from(await resp.arrayBuffer());
if(nextRaw.length>262144||sha(nextRaw)!==nextSha)throw Error('live target is not exact explicitly pinned release');
const next=JSON.parse(nextRaw);
function validate(x,raw){
 if(!verify(x,trust)||x.appId!=='metabolic'||x.blobBaseUrl!==base+'objects/'||x.channel!=='stable'||x.schemaVersion!==2||x.rollout?.percent!==100||x.minNativeVersion!=='1.0.0'||x.minSurVersion!=='0.1.0')throw Error('manifest trust/policy');
 if(Buffer.from(canonical(x)).compare(raw)!==0)throw Error('noncanonical raw manifest');
 const seen=new Set();
 for(const f of x.files){
  if(!/^[a-zA-Z0-9_. -]+(?:\/[a-zA-Z0-9_. -]+)*$/.test(f.path)||f.path.split('/').some(c=>c.startsWith('.')||c.endsWith('.'))||seen.has(f.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(f.sha256)||['sw.js','bundled-release.json'].includes(f.path)||f.kind!=='interface'||!Number.isSafeInteger(f.sizeBytes)||f.sizeBytes<1||f.sizeBytes>25*1024*1024)throw Error('unsafe manifest object');
  seen.add(f.path.toLowerCase());
 }
 if(x.files.reduce((a,f)=>a+f.sizeBytes,0)!==x.totalSizeBytes||x.totalSizeBytes>128*1024*1024)throw Error('manifest total size');
}
validate(m,oldRaw);validate(next,nextRaw);
if(m.releaseId!=='metabolic-dd340c0aa33838af-1000371'||m.buildNumber!==1000371||next.releaseId!==nextId||next.buildNumber<=m.buildNumber)throw Error('release identity');
if(m.files.find(f=>f.path==='catalog.json')?.sha256!=='ee93e96a2dbd25815692abb96ad9c431deb11f1656e9d727b7e167a1b8351166')throw Error('canonical predecessor catalog');
const known=new Set(m.files.map(f=>f.sha256));
const missing=[...new Map(next.files.filter(f=>!known.has(f.sha256)).map(f=>[f.sha256,f])).values()];
const delta=missing.reduce((a,f)=>a+f.sizeBytes,0);
if(delta<=2*1024*1024)throw Error('test requires genuine large signed delta exceeding the old policy: '+delta);
const root='sur/dist/proof-bundle';
for(const f of m.files){
 const r=await fetch(m.blobBaseUrl+f.sha256,{redirect:'error'});
 if(!r.ok)throw Error('factory object HTTP '+r.status+' '+f.path);
 const b=Buffer.from(await r.arrayBuffer());
 if(b.length!==f.sizeBytes||sha(b)!==f.sha256)throw Error('factory object hash '+f.path);
 if(f.path==='index.html'&&!b.toString('utf8').includes('name="metabolic-build" content="'+priorSource+'"'))throw Error('previous source marker');
 const dest=path.join(root,'interface',f.path);await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,b);
}
await writeFile(path.join(root,'bundled-release.json'),oldRaw);
await writeFile('sur/dist/genuine-delta-evidence.json',JSON.stringify({priorId:m.releaseId,priorBuild:m.buildNumber,priorSource,priorRawSha:sha(oldRaw),targetId:nextId,targetBuild:next.buildNumber,targetSha:nextSha,targetSource:nextSource,missing,delta,priorFiles:m.files,files:next.files}));
console.log('PASS exact pinned genuine predecessor factory only; target signed manifest verified, '+missing.length+' unique missing objects '+delta+' B (exceeds old 2 MiB policy); zero target objects fetched/seeding');
