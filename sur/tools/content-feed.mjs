// Staged, MeTABolic-only publisher. Pure staging/verification; does not deploy or call GitHub.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {buildManifest,verify,validate,sha256,sign,payload,PINNED_B64,KEY_ID} from '../shared/sur.mjs';
const APP='metabolic', BASE='https://marcusdhaynes.github.io/MeTABolic/sur/objects/';
const MAX_OBJECT=25*1024*1024,MAX_TOTAL=128*1024*1024,MAX_SITE=700*1024*1024;
const HEX=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
function insist(ok,msg){if(!ok)throw Error(msg)}
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function walk(root,rel=''){
 const list=[];for(const e of fs.readdirSync(path.join(root,rel),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  const file=rel?rel+'/'+e.name:e.name;const abs=path.join(root,file);
  insist(!e.isSymbolicLink(),'symlink rejected: '+file);
  if(e.isDirectory())list.push(...walk(root,file));else{insist(e.isFile(),'not regular: '+file);list.push(file)}
 }return list;
}
function writeImmutable(file,data){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 if(fs.existsSync(file)){insist(fs.readFileSync(file).equals(data),'immutable collision: '+path.basename(file));return}
 fs.writeFileSync(file,data,{flag:'wx'});
}
function pointer(file,data){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp';fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}
const skipped=p=>p==='sw.js'||p==='service-worker.js'||p==='server.cjs'||/\.map$/.test(p);
const forbidden=p=>/(^|\/)\.env|\.(pem|p12|keystore|key)$/i.test(p);
const secret=/(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|GEMINI_API_KEY\s*[:=]\s*["'][^"']+)/;
function srcFiles(root){
 const paths=walk(root);insist(!paths.some(p=>p.startsWith('sur/')),'reserved web sur namespace collision');
 insist(paths.includes('index.html'),'index.html missing');
 return paths.filter(p=>!skipped(p)).map(p=>{
  insist(!p.split('/').some(n=>n.startsWith('.')),'non-served hidden path in exact Pages archive: '+p);
  insist(!forbidden(p),'private artifact path: '+p);
  const abs=path.join(root,p),stat=fs.statSync(abs);insist(stat.nlink===1,'hardlink rejected: '+p);insist(stat.size<=MAX_OBJECT,'object exceeds 25MiB: '+p);
  const data=fs.readFileSync(abs);insist(!secret.test(data.toString('latin1')),'secret-shaped content: '+p);
  return{path:p,kind:'interface',data};
 });
}
function assertManifest(m,raw,trust,base,allowLoopback){
 insist(validate(m,{allowLoopback,rawBytes:raw.length}).ok,'manifest schema invalid');
 insist(verify(m,trust),'manifest signature invalid/untrusted');
 insist(m.appId===APP&&m.channel==='stable'&&m.blobBaseUrl===base&&m.entrypoint==='index.html','manifest wrong app/channel/base');
 insist(m.totalSizeBytes<=MAX_TOTAL&&m.files.every(f=>f.sizeBytes<=MAX_OBJECT),'manifest exceeds supported Android cap');
}
function assertObjects(m,root){
 for(const f of m.files){
  const p=path.join(root,'objects',f.sha256);insist(fs.existsSync(p),'missing immutable object '+f.sha256);
  const b=fs.readFileSync(p);insist(b.length===f.sizeBytes&&sha256(b)===f.sha256,'bad immutable object '+f.sha256)
 }
}
export function checkHistory(root,{trust={[KEY_ID]:PINNED_B64},base=BASE,allowLoopback=false,pending=false}={}){
 if(!fs.existsSync(root))return null;
 const files=walk(root);
 if(!files.length)return null;
 // History contains the public feed only. Operational pending record is separate from this tree.
 let stable=null;const releases=new Map();
 for(const f of files){
  if(f==='stable.json')continue;
  const data=fs.readFileSync(path.join(root,f));
  if(/^objects\/[a-f0-9]{64}$/.test(f)){insist(sha256(data)===f.slice(8),'historical object digest invalid');continue}
  insist(/^releases\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.json$/.test(f),'unexpected feed path '+f);
  const m=JSON.parse(data);assertManifest(m,data,trust,base,allowLoopback);insist(f==='releases/'+m.releaseId+'.json','archive ID mismatch');
  assertObjects(m,root);releases.set(m.releaseId,data);
 }
 if(fs.existsSync(path.join(root,'stable.json'))){
  const raw=fs.readFileSync(path.join(root,'stable.json'));stable=JSON.parse(raw);
  assertManifest(stable,raw,trust,base,allowLoopback);assertObjects(stable,root);
  insist(releases.get(stable.releaseId)?.equals(raw),'stable pointer not identical to immutable archive');
 }else insist(pending||releases.size===0,'missing stable pointer with archived releases');
 return stable;
}
// Full live stable pointer equality before any normal Pages replacement,
// including disabled content publishing; no history + 200 is a hold.
export async function verifyLivePointer({history,fetchPointer,trust={[KEY_ID]:PINNED_B64},base=BASE,allowLoopback=false}){
 const prior=checkHistory(history,{trust,base,allowLoopback});
 const response=await fetchPointer();
 if(!prior){insist(response.status===404,'live feed exists or is uncertain without protected history');return null}
 insist(response.status===200,'prior live feed unavailable');
 const raw=Buffer.from(await response.arrayBuffer());
 insist(raw.equals(fs.readFileSync(path.join(history,'stable.json'))),'live stable pointer differs from protected history');
 return prior;
}
export function verifyWebBytes(original,staged){
 const old=walk(original),next=walk(staged).filter(p=>!p.startsWith('sur/'));
 insist(JSON.stringify(old)===JSON.stringify(next),'non-SUR web paths differ');
 for(const f of old)insist(fs.readFileSync(path.join(original,f)).equals(fs.readFileSync(path.join(staged,f))),'non-SUR web bytes changed: '+f);
 return old.length;
}
function ensureEmpty(p){insist(!fs.existsSync(p),'output already exists');fs.mkdirSync(p,{recursive:true})}
export function overlay({web,history,out,trust={[KEY_ID]:PINNED_B64},base=BASE,allowLoopback=false}){
 insist(!walk(web).some(p=>p.startsWith('sur/')),'reserved web sur namespace collision');
 const prior=checkHistory(history,{trust,base,allowLoopback});ensureEmpty(out);fs.cpSync(web,out,{recursive:true});
 if(prior)fs.cpSync(history,path.join(out,'sur'),{recursive:true});
 verifyWebBytes(web,out);return prior;
}
export function planCandidate({web,history,sourceSha,liveSha,headSha,buildNumber,createdAt,pub=PINNED_B64,keyId=KEY_ID,base=BASE,allowLoopback=false}){
 // Caller must independently check the exact successful deployment, main HEAD and qualified artifact.
 insist(SHA.test(sourceSha)&&sourceSha===headSha&&sourceSha===liveSha,'stale or unverified deployed main');
 const html=fs.readFileSync(path.join(web,'index.html'),'utf8');
 insist(html.includes('name="metabolic-build" content="'+sourceSha+'"'),'qualified web commit marker mismatch');
 const trust={[keyId]:pub},prior=checkHistory(history,{trust,base,allowLoopback});
 const files=srcFiles(web);
 const m=buildManifest({appId:APP,files,version:'1.0.0',buildNumber,createdAt,blobBaseUrl:base,entrypoint:'index.html',health:{timeoutMs:8000,requiredChecks:['booted','first-render']}});
 insist(m.manifest.totalSizeBytes<=MAX_TOTAL,'bundle exceeds 128MiB Android cap');
 // Same exact content keeps the original signed bytes, ETag and build floor.
 if(prior&&JSON.stringify(m.manifest.files)===JSON.stringify(prior.files))return{changed:false,manifest:prior};
 insist(Number.isSafeInteger(buildNumber)&&buildNumber>=(1000000)&&(!prior||buildNumber>prior.buildNumber),'nonmonotonic content build floor');
 m.manifest.releaseId=m.manifest.releaseId+'-'+buildNumber;
 return{changed:true,manifest:m.manifest,objects:m.objects,trust,base,allowLoopback,web,history};
}
export function materializeCandidate(plan,signed,out){
 insist(plan.changed,'unchanged plan needs no signed artifact');
 const {manifest,objects,trust,base,allowLoopback,web,history}=plan;
 // The remote signer must sign exactly this descriptor, not replace any field.
 insist(payload(signed).equals(payload(manifest)),'signer returned different descriptor');
 const raw=Buffer.from(JSON.stringify(signed));
 assertManifest(signed,raw,trust,base,allowLoopback);
 overlay({web,history,out,trust,base,allowLoopback});
 const feed=path.join(out,'sur');
 for(const [hash,bytes] of objects)writeImmutable(path.join(feed,'objects',hash),bytes);
 writeImmutable(path.join(feed,'releases',signed.releaseId+'.json'),raw);
 pointer(path.join(feed,'stable.json'),raw);
 const stable=checkHistory(feed,{trust,base,allowLoopback});
 insist(stable.releaseId===signed.releaseId,'stable pointer verification failed');
 verifyWebBytes(web,out);
 const size=walk(out).reduce((n,f)=>n+fs.statSync(path.join(out,f)).size,0);
 insist(size<=MAX_SITE,'Pages safety cap exceeded; no publication');
 return{changed:true,manifest:signed,sha256:sha256(raw),newObjects:[...objects.keys()].filter(h=>!fs.existsSync(path.join(history,'objects',h))).length};
}
// Disposable test-only convenience; never called by the production CLI.
export function makeCandidate(options){
 const {key,pub=PINNED_B64,keyId=KEY_ID,out}=options;
 insist(key,'original content key not provisioned');
 const derived=crypto.createPublicKey(key).export({format:'der',type:'spki'}).toString('base64');
 const expected=typeof pub==='string'?pub:pub.export({format:'der',type:'spki'}).toString('base64');
 insist(derived===expected,'signer does not match original pinned public key');
 const plan=planCandidate(options);
 return plan.changed?materializeCandidate(plan,sign(plan.manifest,key,keyId),out):plan;
}
async function obtainOriginalSignature(manifest){
 // Provisioned central signer validates repo/workflow identity and artifact
 // itself; no raw shared-root key is present in this app repository.
 const origin=new URL(process.env.SUR_SIGNER_ORIGIN||'');
 insist(origin.protocol==='https:'&&!origin.username&&!origin.password&&origin.pathname==='/'&&!origin.search&&!origin.hash,'protected signer origin invalid');
 const oidc=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL||'');oidc.searchParams.set('audience','somniel-sur-content-signer');
 const auth=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 insist(auth,'GitHub Actions OIDC unavailable');
 const id=await fetch(oidc,{redirect:'error',headers:{Authorization:'Bearer '+auth},signal:AbortSignal.timeout(30000)});
 insist(id.ok,'OIDC request failed');const jwt=(await id.json()).value;insist(typeof jwt==='string'&&jwt.split('.').length===3,'invalid OIDC response');
 const data={repository:process.env.GITHUB_REPOSITORY,appId:APP,sourceSha:process.env.SOURCE_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,artifactId:process.env.QUALIFIED_ARTIFACT_ID,artifactDigest:process.env.QUALIFIED_ARTIFACT_DIGEST,manifest};
 insist(data.repository==='marcusdhaynes/MeTABolic'&&SHA.test(data.sourceSha)&&/^\d+$/.test(data.runId)&&/^\d+$/.test(data.artifactId)&&/^sha256:[a-f0-9]{64}$/.test(data.artifactDigest),'qualified artifact provenance invalid');
 const response=await fetch(new URL('/v1/sign-content',origin),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(120000)});
 insist(response.ok,'protected signer refused request: HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());insist(bytes.length<=256*1024,'signer response too large');
 return JSON.parse(bytes);
}
if(import.meta.url===new URL(process.argv[1],'file:').href){
 const [mode,web,history,out]=process.argv.slice(2);
 insist(['overlay','prepare','verify'].includes(mode),'mode overlay|prepare|verify');
 if(mode==='overlay'){overlay({web,history,out});console.log('previous signed feed carried unchanged');}
 else if(mode==='verify'){verifyWebBytes(web,out);const m=checkHistory(path.join(out,'sur'));insist(m,'candidate feed missing');console.log('verified exact web bytes and pinned manifest '+m.releaseId)}
 else{
  const plan=planCandidate({web,history,sourceSha:process.env.SOURCE_SHA,headSha:process.env.HEAD_SHA,liveSha:process.env.LIVE_SHA,buildNumber:Number(process.env.CONTENT_BUILD),createdAt:process.env.CREATED_AT});
  const result=plan.changed?materializeCandidate(plan,await obtainOriginalSignature(plan.manifest),out):plan;
  const line=result.changed?'changed':'unchanged';console.log(line+' '+result.manifest.releaseId);
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'changed='+String(result.changed)+'\nrelease_id='+result.manifest.releaseId+'\n');
 }
}
