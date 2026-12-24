// Hosted disposable test cache only; never used by production app.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const hashes=b=>createHash('sha256').update(b).digest('hex');
const fixtures='sur/desktop-tauri/src-tauri/fixtures';
const old=JSON.parse(await readFile(fixtures+'/production-previous.json','utf8'));
// Exact live public feed, checked immediately before native runtime test.
// No fixture key, endpoint override, or production state modification.
const response=await fetch('https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json',{redirect:'error',cache:'no-store'});
if(!response.ok)throw Error('live feed unavailable');
const raw=Buffer.from(await response.arrayBuffer());
if(raw.length>256*1024)throw Error('live manifest too large');
const curr=JSON.parse(raw.toString('utf8'));
if(canonical(curr)!==raw.toString('utf8')||curr.schemaVersion!==2||curr.channel!=='stable'||curr.rollout.percent!==100||!/^metabolic-[a-f0-9]+-[0-9]+$/.test(curr.releaseId)||curr.buildNumber<=old.buildNumber||curr.totalSizeBytes>128*1024*1024)throw Error('live manifest policy');
const liveSha=hashes(raw);
const root=process.argv[2];
if(!root||!root.endsWith('sur-v2-desktop'))throw Error('expected isolated native cache path');
for(const m of [old,curr])if(!verify(m,{'metabolic-sur-2026-1':pin})||m.appId!=='metabolic'||m.blobBaseUrl!=='https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/')throw Error('fixture signature');
const prior=new Set(old.files.map(f=>f.sha256));const changed=[...new Map(curr.files.filter(f=>!prior.has(f.sha256)).map(f=>[f.sha256,f])).values()].sort((a,b)=>a.sizeBytes-b.sizeBytes);
const remaining=changed.find(f=>f.sizeBytes>0&&f.sizeBytes<=2*1024*1024);
if(!remaining)throw Error('no bounded live object');
await mkdir(path.join(root,'objects'),{recursive:true});
for(const f of changed){
 if(f===remaining)continue;
 if(!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('bad SHA');
 const r=await fetch(curr.blobBaseUrl+f.sha256,{redirect:'error'});
 if(!r.ok)throw Error('public object HTTP '+r.status);
 const data=Buffer.from(await r.arrayBuffer());
 if(data.length!==f.sizeBytes||hashes(data)!==f.sha256)throw Error('invalid cached object');
 await writeFile(path.join(root,'objects',f.sha256),data);
}
await writeFile(path.join(root,'ci-remaining-object.txt'),remaining.sha256);
await writeFile(path.join(root,'ci-expected-release.txt'),curr.releaseId);
await writeFile(path.join(root,'ci-expected-manifest-sha.txt'),liveSha);
console.log('Exact verified live snapshot '+curr.releaseId+' '+liveSha+'; changed body bytes '+changed.reduce((a,f)=>a+f.sizeBytes,0));
console.log('Verified pre-existing cache fixture: '+(changed.length-1)+' object(s); one missing real download: '+remaining.sha256+' ('+remaining.sizeBytes+' B); this is NOT a full cold-download proof.');
