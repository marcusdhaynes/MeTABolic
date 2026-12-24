import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const sha=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(await readFile('sur/desktop-tauri/src-tauri/fixtures/production-previous.json','utf8'));
if(!verify(m,{'metabolic-sur-2026-1':pin})|| m.releaseId!=='metabolic-3be76056e7480b8d-1000347'||m.appId!=='metabolic'||m.blobBaseUrl!=='https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/')throw Error('fixture signature');
const root='sur/dist/proof-bundle', seen=new Set();
for(const f of m.files){
 if(!/^[a-zA-Z0-9_. -]+(?:\/[a-zA-Z0-9_. -]+)*$/.test(f.path)||f.path.split('/').some(c=>c.startsWith('.')||c.endsWith('.'))||seen.has(f.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(f.sha256)||f.path==='sw.js'||f.kind!=='interface')throw Error('fixture path');
 seen.add(f.path.toLowerCase());
 const r=await fetch(m.blobBaseUrl+f.sha256,{redirect:'error'});
 if(!r.ok)throw Error('object HTTP '+r.status+' '+f.path);
 const b=Buffer.from(await r.arrayBuffer());if(b.length!==f.sizeBytes||sha(b)!==f.sha256)throw Error('object hash '+f.path);
 const dest=path.join(root,'interface',f.path);await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,b);
}
await writeFile(path.join(root,'bundled-release.json'),JSON.stringify(m));
console.log('verified prior signed content',m.releaseId,seen.size,m.totalSizeBytes);
