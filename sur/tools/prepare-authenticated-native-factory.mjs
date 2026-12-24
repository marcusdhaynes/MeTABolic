// Prepare an exact authenticated public factory for the native APK. No private content signing.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verify,canonical} from '../shared/sur.mjs';
const pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/',id='metabolic-565bfc102809e99e-1000376',rawSha='26ed9bd9551b7edda0e83e23be23021a0f04bea1d7677f9e2cbb75fd777cb610',source='1dac8f72956843956ea64b76178ab972b80d4f36';
const hash=b=>createHash('sha256').update(b).digest('hex');
const response=await fetch(base+'releases/'+id+'.json',{redirect:'error'}),raw=Buffer.from(await response.arrayBuffer());
if(!response.ok||raw.length>262144||hash(raw)!==rawSha)throw Error('exact archive hash');
const m=JSON.parse(raw);
if(!verify(m,{'metabolic-sur-2026-1':pin})||canonical(m)!==raw.toString()||m.appId!=='metabolic'||m.releaseId!==id||m.buildNumber!==1000376||m.schemaVersion!==2||m.blobBaseUrl!==base+'objects/'||m.entrypoint!=='index.html'||m.files.length!==51||m.totalSizeBytes>128*1024*1024)throw Error('signature/manifest policy');
const root='sur/dist/bundle',seen=new Set(),files=new Map();
for(const f of m.files){
 if(!/^[a-zA-Z0-9_. -]+(?:\/[a-zA-Z0-9_. -]+)*$/.test(f.path)||f.path.split('/').some(c=>c.startsWith('.')||c.endsWith('.'))||seen.has(f.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(f.sha256)||['sw.js','bundled-release.json'].includes(f.path)||f.kind!=='interface'||!Number.isSafeInteger(f.sizeBytes)||f.sizeBytes<1||f.sizeBytes>25*1024*1024)throw Error('unsafe object');
 seen.add(f.path.toLowerCase());
 const r=await fetch(m.blobBaseUrl+f.sha256,{redirect:'error'}),b=Buffer.from(await r.arrayBuffer());
 if(!r.ok||b.length!==f.sizeBytes||hash(b)!==f.sha256)throw Error('object hash '+f.path);
 files.set(f.path,b);const dest=path.join(root,'interface',f.path);await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,b);
}
if([...files.values()].reduce((a,b)=>a+b.length,0)!==m.totalSizeBytes)throw Error('total size');
const engine=[...files].find(([n])=>/^anatomy-engine-release-[a-f0-9]{16}\.mjs$/.test(n));
const ui=[...files].find(([n])=>/^fitness-ui-release-[a-f0-9]{16}\.mjs$/.test(n));
if(!engine||hash(engine[1])!=='25af76c87d9174f9846ea385d7afabf447710e1e3ff1cebedf554134da1e4748'||hash(files.get('anatomy-surface.glb'))!=='ce9859de013c2ee9713dbe3158275208b57be1b4ff31957eca87195b991c0ab1'||!files.has('anatomy-vocabulary.json')||!files.has('anatomy-licenses.txt')||!ui?.[1].toString().includes(engine[0])||!files.get('index.html').toString().includes('name="metabolic-build" content="'+source+'"'))throw Error('original anatomy/coherent exact provenance missing');
await writeFile(path.join(root,'bundled-release.json'),raw);
console.log('PASS exact signed factory '+id+' '+seen.size+' files '+m.totalSizeBytes+' B; original 3D engine and GLB exact, versioned imports, genuine source marker, no fallback-only factory');
