// Disposable qualification input only: pin actual new signed public content
// and original published native factory; never seed an app profile or object cache.
import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {verify,canonical} from '../shared/sur.mjs';
const base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/';
const trust={'metabolic-sur-2026-1':'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q=='},hash=b=>createHash('sha256').update(b).digest('hex');
const check=(truth,msg)=>{if(!truth)throw Error(msg)};
const p=JSON.parse(await readFile('sur/PUBLIC-CONTENT-ONLY-PIN.json','utf8'));
check(/^metabolic-[a-f0-9]{16}-100\d{4}$/.test(p.releaseId)&&/^[a-f0-9]{64}$/.test(p.manifestSha256)&&/^[a-f0-9]{40}$/.test(p.sourceSha)&&/^[a-f0-9]{64}$/.test(p.indexSha256)&&/^[a-f0-9]{64}$/.test(p.panelSha256)&&/^[a-f0-9]{64}$/.test(p.authSha256),'exact later signed input invalid');
async function body(url,limit){let last;for(let i=0;i<6;i++){try{const r=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error('actual public HTTP '+r.status)}const chunks=[];let n=0;for await(const b of r.body){n+=b.length;if(n>limit){const e=Error('preflight metadata overflow');e.permanent=true;throw e}chunks.push(b)}return Buffer.concat(chunks,n)}catch(e){if(e.permanent)throw e;last=e}if(i<5)await new Promise(r=>setTimeout(r,2000));}throw last}
const previous=await body(base+'releases/metabolic-8958004233172233-1000402.json',262144);
check(hash(previous)==='c92a6f9f12b691af362cfa606c9a234837c83364a3ab54138500bb096c8c395f','published native factory changed');
const prior=JSON.parse(previous);check(verify(prior,trust)&&canonical(prior)===previous.toString()&&prior.buildNumber===1000402,'old public signed factory identity');
const raw=await body(base+'stable.json?public-content-proof='+Date.now(),262144),m=JSON.parse(raw);
check(hash(raw)===p.manifestSha256&&verify(m,trust)&&canonical(m)===raw.toString()&&m.releaseId===p.releaseId&&m.buildNumber>prior.buildNumber&&m.rollout.percent===100,'new current exact manifest/signature mismatch');
const index=m.files.find(f=>f.path==='index.html');
check(index?.sha256===p.indexSha256,'target source index not exact');
const known=new Set(prior.files.map(f=>f.sha256));check(!known.has(index.sha256),'target index already in installed factory');
const news=[...new Map(m.files.filter(f=>!known.has(f.sha256)).map(f=>[f.sha256,f])).values()];
check(news.length>0,'empty actual cold delta');
const bytes=await body(m.blobBaseUrl+index.sha256,index.sizeBytes),live=await body('https://marcusdhaynes.github.io/MeTABolic/index.html?public-content-proof='+Date.now(),index.sizeBytes);
check(bytes.length===index.sizeBytes&&hash(bytes)===index.sha256&&bytes.equals(live)&&bytes.toString().includes('name="metabolic-build" content="'+p.sourceSha+'"'),'actual latest signed source differs from normal live');
const panels=m.files.filter(f=>/^somniel-panel-release-[a-f0-9]{16}\.mjs$/.test(f.path));const auths=m.files.filter(f=>/^somniel-release-[a-f0-9]{16}\.mjs$/.test(f.path));
check(panels.length===1&&auths.length===1&&panels[0].sha256===p.panelSha256&&auths[0].sha256===p.authSha256,'actual target signed current panel/auth identity');
for(const f of [panels[0],auths[0]]){
 const signed=await body(m.blobBaseUrl+f.sha256,f.sizeBytes),normal=await body('https://marcusdhaynes.github.io/MeTABolic/'+f.path+'?public-content-proof='+Date.now(),f.sizeBytes);
 check(signed.length===f.sizeBytes&&hash(signed)===f.sha256&&signed.equals(normal),'actual signed and ordinary web auth bytes differ');
 if(f===panels[0])check(signed.toString().includes("export const VERSION='1.10.1'")&&signed.toString().includes('root.dataset.somnielPanelVersion=VERSION'),'obsolete signed local panel in target');
 else check(signed.toString().includes(panels[0].path)&&signed.toString().includes('el.dataset.somnielPanelVersion=loginPanel.VERSION'),'target signed adapter does not reference exact current panel');
}
check(m.files.find(f=>f.path==='anatomy-surface.glb')?.sha256==='ce9859de013c2ee9713dbe3158275208b57be1b4ff31957eca87195b991c0ab1'&&m.files.find(f=>f.path==='catalog.json')?.sha256==='fde91a311677940bb94de670dcff4580c7aede7d255225dff8921dfbe3cec142','original anatomy/catalog changed unexpectedly');
console.log('PASS exact later public signed content-only target '+p.releaseId+', genuine absent '+news.length+' unique objects / '+news.reduce((n,f)=>n+f.sizeBytes,0)+' bytes; no device/cache content injected');
