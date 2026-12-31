// Disposable instrumentation-only authentic signed historical slot. No user data.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const dir=process.argv[2];if(!dir)throw Error('fixture directory required');
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/',id='metabolic-2595e1d50cd4b9b9-1000379';
const hash=b=>createHash('sha256').update(b).digest('hex');
const r=await fetch(base+'releases/'+id+'.json',{redirect:'error'}),raw=Buffer.from(await r.arrayBuffer());
if(!r.ok||hash(raw)!=='988317af74ee59931f4b559c3aabb306847847397583caa050b32e1437bd3ac0')throw Error('old archive pin');
const m=JSON.parse(raw);if(!verify(m,{'metabolic-sur-2026-1':pin})||canonical(m)!==raw.toString()||m.releaseId!==id||m.appId!=='metabolic'||m.blobBaseUrl!==base+'objects/')throw Error('old archive signature');
await mkdir(path.join(dir,'prior','objects'),{recursive:true});await writeFile(path.join(dir,'prior','manifest.json'),raw);
for(const f of m.files){
 if(!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.sizeBytes)||f.sizeBytes<1)throw Error('old object shape');
 const res=await fetch(m.blobBaseUrl+f.sha256,{redirect:'error'}),b=Buffer.from(await res.arrayBuffer());
 if(!res.ok||b.length!==f.sizeBytes||hash(b)!==f.sha256)throw Error('old object hash');
 await writeFile(path.join(dir,'prior','objects',f.sha256),b);
}
console.log('PASS historical signed slot evidence for disposable exact installed predecessor only');
