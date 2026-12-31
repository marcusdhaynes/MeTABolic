// Staged, MeTABolic-only publisher. Pure staging/verification; does not deploy or call GitHub.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {checkHistory as checkLegacyHistory} from './content-feed.mjs';
import {exactFile,exactEqual,putImmutableFile,readMetadataFile,readMetadataResponse,inspectWebHtml,guardDirectories} from './exact-content-file.mjs';
import {buildManifest,verify,validate,sha256,sign,payload,PINNED_B64} from '../shared/sur.mjs';
const APP='metabolic', BASE='https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/',KEY_ID='metabolic-sur-2026-1';
const NAMESPACE='sur-v2',LEGACY='sur';
export function configuredPin(){const p=process.env.METABOLIC_SUR_V2_PUBLIC_KEY_B64||'';return p||null}
export function validateAppPin(pub){const p=typeof pub==='string'?pub:pub?.export({format:'der',type:'spki'}).toString('base64');insist(p&&p!==PINNED_B64,'missing or legacy app-specific content pin');const k=crypto.createPublicKey({key:Buffer.from(p,'base64'),format:'der',type:'spki'});insist(k.asymmetricKeyType==='ec'&&k.asymmetricKeyDetails?.namedCurve==='prime256v1'&&Buffer.from(p,'base64').length===91,'app content pin must be P-256 SPKI');return p}
const reserved=p=>p.startsWith(LEGACY+'/')||p.startsWith(NAMESPACE+'/');
// GitHub Pages published-site hard platform limit (not a content download policy).
const PUBLISHED_PAGES_LIMIT=1_000_000_000;
const GITHUB_HISTORY_GIT_BLOB_LIMIT=100*1024*1024;
const HEX=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
function insist(ok,msg){if(!ok)throw Error(msg)}
const load=p=>JSON.parse(readMetadataFile(p));
function walk(root,rel=''){
 const list=[];for(const e of fs.readdirSync(path.join(root,rel),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  const file=rel?rel+'/'+e.name:e.name;const abs=path.join(root,file);
  insist(!e.isSymbolicLink(),'symlink rejected: '+file);
  if(e.isDirectory())list.push(...walk(root,file));else{insist(e.isFile(),'not regular: '+file);list.push(file)}
 }return list;
}
function writeImmutable(file,data){
 fs.mkdirSync(path.dirname(file),{recursive:true});const guard=guardDirectories(path.dirname(file));
 if(fs.existsSync(file)){insist(readMetadataFile(file).equals(data),'immutable collision: '+path.basename(file));return}
 guard();fs.writeFileSync(file,data,{flag:'wx'});guard();
}
function pointer(file,data){fs.mkdirSync(path.dirname(file),{recursive:true});const guard=guardDirectories(path.dirname(file));guard();const owned=fs.mkdtempSync(path.join(path.dirname(file),'.pointer-')),tmp=path.join(owned,'pointer'),ownGuard=guardDirectories(owned);try{ownGuard();fs.writeFileSync(tmp,data,{flag:'wx'});guard();ownGuard();fs.renameSync(tmp,file);guard()}finally{ownGuard();fs.rmSync(owned,{recursive:true,force:true})}}
const skipped=p=>p==='sw.js'||p==='service-worker.js'||p==='server.cjs'||/\.map$/.test(p);
const forbidden=p=>/(^|\/)\.env|\.(pem|p12|keystore|key)$/i.test(p);
function srcFiles(root){
 const paths=walk(root);insist(!paths.some(reserved),'reserved web sur namespace collision');
 insist(paths.includes('index.html'),'index.html missing');
 return paths.filter(p=>!skipped(p)).map(p=>{
  insist(!p.split('/').some(n=>n.startsWith('.')),'non-served hidden path in exact Pages archive: '+p);
  insist(!forbidden(p),'private artifact path: '+p);
  const abs=path.join(root,p),descriptor=exactFile(abs,{scanSecrets:true});
  return{path:p,kind:'interface',...descriptor};
 });
}
function assertManifest(m,raw,trust,base,allowLoopback){
 insist(validate(m,{allowLoopback,rawBytes:raw.length}).ok,'manifest schema invalid');
 insist(verify(m,trust),'manifest signature invalid/untrusted');
 insist(m.appId===APP&&m.channel==='stable'&&m.blobBaseUrl===base&&m.entrypoint==='index.html','manifest wrong app/channel/base');
 insist(Number.isSafeInteger(m.totalSizeBytes)&&m.totalSizeBytes>=0,'manifest size overflow');
}
function assertObjects(m,root,cache){
 for(const f of m.files){
  const p=path.join(root,'objects',f.sha256);insist(fs.existsSync(p),'missing immutable object '+f.sha256);
  const descriptor=cache.get(f.sha256)||exactFile(p);cache.set(f.sha256,descriptor);
  insist(descriptor.sizeBytes===f.sizeBytes&&descriptor.sha256===f.sha256,'bad immutable object '+f.sha256)
 }
}
export function checkHistory(root,{trust={},base=BASE,allowLoopback=false,pending=false}={}){
 if(!fs.existsSync(root))return null;
 const files=walk(root);
 if(!files.length)return null;
 // History contains the public feed only. Operational pending record is separate from this tree.
 let stable=null;const releases=new Map(),cache=new Map();
 for(const f of files){
  if(f==='stable.json')continue;
  if(/^objects\/[a-f0-9]{64}$/.test(f)){const hash=f.slice(8),item=cache.get(hash)||exactFile(path.join(root,f));insist(item.sha256===hash,'historical object digest invalid');cache.set(hash,item);continue}
  insist(/^releases\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.json$/.test(f),'unexpected feed path '+f);
  const data=readMetadataFile(path.join(root,f)),m=JSON.parse(data);assertManifest(m,data,trust,base,allowLoopback);insist(f==='releases/'+m.releaseId+'.json','archive ID mismatch');
  assertObjects(m,root,cache);releases.set(m.releaseId,data);
 }
 if(fs.existsSync(path.join(root,'stable.json'))){
  const raw=readMetadataFile(path.join(root,'stable.json'));stable=JSON.parse(raw);
  assertManifest(stable,raw,trust,base,allowLoopback);assertObjects(stable,root,cache);
  insist(releases.get(stable.releaseId)?.equals(raw),'stable pointer not identical to immutable archive');
 }else insist(pending||releases.size===0,'missing stable pointer with archived releases');
 return stable;
}
// Full live stable pointer equality before any normal Pages replacement,
// including disabled content publishing; no history + 200 is a hold.
export async function verifyLivePointer({history,fetchPointer,trust={},base=BASE,allowLoopback=false}){
 const prior=checkHistory(history,{trust,base,allowLoopback});
 const response=await fetchPointer();
 if(!prior){insist(response.status===404,'live feed exists or is uncertain without protected history');return null}
 insist(response.status===200,'prior live feed unavailable');
 const raw=await readMetadataResponse(response);
 insist(raw.equals(readMetadataFile(path.join(history,'stable.json'))),'live stable pointer differs from protected history');
 return prior;
}
function verifyLegacyCopy(history,out,options={}){
 const prior=history&&checkLegacyHistory(history,options),target=path.join(out,LEGACY);
 if(!prior){insist(!fs.existsSync(target),'unexpected legacy feed in v2 overlay');return;}
 const files=walk(history);insist(JSON.stringify(files)===JSON.stringify(walk(target)),'legacy feed paths changed');
 for(const p of files)insist(exactEqual(path.join(history,p),path.join(target,p)),'legacy immutable feed changed: '+p);
}
export function verifyWebBytes(original,staged){
 const old=walk(original).filter(p=>!reserved(p)),next=walk(staged).filter(p=>!reserved(p));
 insist(JSON.stringify(old)===JSON.stringify(next),'non-SUR web paths differ');
 for(const f of old)insist(exactEqual(path.join(original,f),path.join(staged,f)),'non-SUR web bytes changed: '+f);
 return old.length;
}
function ensureEmpty(p){insist(!fs.existsSync(p),'output already exists');fs.mkdirSync(p,{recursive:true})}
function treeBytes(root){if(!root||!fs.existsSync(root))return 0;return walk(root).reduce((n,p)=>{const size=fs.lstatSync(path.join(root,p)).size,next=n+size;insist(Number.isSafeInteger(next),'hosting tree byte overflow');return next},0)}
// Explicit provider capabilities, separate from signed-content eligibility.
// GitHub rejects history Git blobs over 100 MiB and published Pages sites
// over 1 GB; do not request a signature for content we cannot host there.
// New provider/chunking architecture needs separate qualification.
export function preflightGitHubHosting({web,history,legacyHistory,plan=null,signed=null}){
 let total=treeBytes(web)+treeBytes(history)+treeBytes(legacyHistory);
 if(plan?.changed){
  for(const [digest,object] of plan.objects){
   insist(object.sizeBytes<=GITHUB_HISTORY_GIT_BLOB_LIMIT,'GitHub signed-history Git blob provider maximum (100 MiB); use qualified object storage, not a client content policy');
   if(!fs.existsSync(path.join(history,'objects',digest)))total+=object.sizeBytes;
  }
  const metadata=Buffer.from(JSON.stringify(signed||{...plan.manifest,signature:{algorithm:'ecdsa-p256-sha256',keyId:KEY_ID,value:'A'.repeat(96)}}));
  // Existing stable pointer is replaced; this is the maximum standard P-256
  // DER/base64 manifest size until exact signed bytes are available.
  const prior=path.join(history,'stable.json'),archive=path.join(history,'releases',plan.manifest.releaseId+'.json');
  if(fs.existsSync(prior))total-=fs.lstatSync(prior).size;
  total+=metadata.length;
  if(!fs.existsSync(archive))total+=metadata.length;
 }
 insist(Number.isSafeInteger(total)&&total<=PUBLISHED_PAGES_LIMIT,'GitHub Pages published site provider maximum (1 GB); use qualified object storage, not a client content policy');
 return total;
}
export function overlay({web,history,out,trust={},base=BASE,allowLoopback=false,legacyHistory,legacyOptions={}}){
 insist(!walk(web).some(reserved),'reserved web sur namespace collision');
 const prior=checkHistory(history,{trust,base,allowLoopback});preflightGitHubHosting({web,history,legacyHistory});ensureEmpty(out);fs.cpSync(web,out,{recursive:true});
 if(prior)fs.cpSync(history,path.join(out,NAMESPACE),{recursive:true});
 if(legacyHistory&&checkLegacyHistory(legacyHistory,legacyOptions))fs.cpSync(legacyHistory,path.join(out,LEGACY),{recursive:true});
 verifyLegacyCopy(legacyHistory,out,legacyOptions);verifyWebBytes(web,out);return prior;
}
export function planCandidate({web,history,sourceSha,liveSha,headSha,buildNumber,createdAt,pub=configuredPin(),keyId=KEY_ID,base=BASE,allowLoopback=false,legacyHistory,legacyOptions={}}){
 // Caller must independently check the exact successful deployment, main HEAD and qualified artifact.
 insist(SHA.test(sourceSha)&&sourceSha===headSha&&sourceSha===liveSha,'stale or unverified deployed main');
 const html=inspectWebHtml(path.join(web,'index.html'),sourceSha);
 insist(html.hasMarker,'qualified web commit marker mismatch');
 validateAppPin(pub);const trust={[keyId]:pub},prior=checkHistory(history,{trust,base,allowLoopback});
 const source=srcFiles(web).sort((a,b)=>a.path<b.path?-1:1);
 const m=buildManifest({appId:APP,files:[],version:'1.0.0',buildNumber,createdAt,blobBaseUrl:base,entrypoint:'index.html',health:{timeoutMs:8000,requiredChecks:['booted','first-render']}});
 m.manifest.files=source.map(({path,kind,sha256,sizeBytes})=>({path,kind,sha256,sizeBytes}));
 m.manifest.totalSizeBytes=source.reduce((total,f)=>{const next=total+f.sizeBytes;insist(Number.isSafeInteger(next),'manifest size overflow');return next},0);
 m.manifest.releaseId=APP+'-'+sha256(Buffer.from(m.manifest.files.map(f=>f.path+':'+f.sha256).join('\n'))).slice(0,16);
 for(const f of source){
  const previous=m.objects.get(f.sha256);
  insist(!previous||exactEqual(previous.sourceFile,f.sourceFile),'content hash collision');
  m.objects.set(f.sha256,f);
 }
 // Same exact content keeps the original signed bytes, ETag and build floor.
 if(prior&&JSON.stringify(m.manifest.files)===JSON.stringify(prior.files))return{changed:false,manifest:prior};
 insist(Number.isSafeInteger(buildNumber)&&buildNumber>=(1000000)&&(!prior||buildNumber>prior.buildNumber),'nonmonotonic content build floor');
 m.manifest.releaseId=m.manifest.releaseId+'-'+buildNumber;
 return{changed:true,manifest:m.manifest,objects:m.objects,trust,base,allowLoopback,web,history,legacyHistory,legacyOptions};
}
export function materializeCandidate(plan,signed,out){
 insist(plan.changed,'unchanged plan needs no signed artifact');
 const {manifest,objects,trust,base,allowLoopback,web,history,legacyHistory,legacyOptions}=plan;
 // The remote signer must sign exactly this descriptor, not replace any field.
 insist(payload(signed).equals(payload(manifest)),'signer returned different descriptor');
 const raw=Buffer.from(JSON.stringify(signed));
 assertManifest(signed,raw,trust,base,allowLoopback);
 preflightGitHubHosting({web,history,legacyHistory,plan,signed});
 overlay({web,history,out,trust,base,allowLoopback,legacyHistory,legacyOptions});
 const feed=path.join(out,NAMESPACE);
 for(const [hash,descriptor] of objects){const object=path.join(feed,'objects',hash);fs.mkdirSync(path.dirname(object),{recursive:true});putImmutableFile(object,descriptor)}
 writeImmutable(path.join(feed,'releases',signed.releaseId+'.json'),raw);
 pointer(path.join(feed,'stable.json'),raw);
 const stable=checkHistory(feed,{trust,base,allowLoopback});
 insist(stable.releaseId===signed.releaseId,'stable pointer verification failed');
 verifyWebBytes(web,out);
 const size=walk(out).reduce((n,f)=>n+fs.statSync(path.join(out,f)).size,0);
 insist(size<=PUBLISHED_PAGES_LIMIT,'GitHub Pages published site platform maximum (1 GB) exceeded; use a qualified object origin');
 return{changed:true,manifest:signed,sha256:sha256(raw),newObjects:[...objects.keys()].filter(h=>!fs.existsSync(path.join(history,'objects',h))).length};
}
// Disposable test-only convenience; never called by the production CLI.
export function makeCandidate(options){
 const {key,pub=configuredPin(),keyId=KEY_ID,out}=options;
 insist(key,'original content key not provisioned');
 const derived=crypto.createPublicKey(key).export({format:'der',type:'spki'}).toString('base64');
 const expected=typeof pub==='string'?pub:pub.export({format:'der',type:'spki'}).toString('base64');
 insist(derived===expected,'signer does not match original pinned public key');
 const plan=planCandidate(options);
 return plan.changed?materializeCandidate(plan,sign(plan.manifest,key,keyId),out):plan;
}
// Pull-authority transport: this repo emits a public, immutable request
// descriptor only after actual normal release gates. Central signer uses its
// own protected authority, independently qualifies and writes signed result.
// No cross-repo write/dispatch token, content key or bearer credential here.
export function createSigningRequest(manifest,provenance){
 const input={request_id:crypto.randomUUID(),repository:provenance.repository,app_id:APP,source_sha:provenance.sourceSha,run_id:provenance.runId,run_attempt:provenance.runAttempt,artifact_id:provenance.artifactId,artifact_digest:provenance.artifactDigest,created_at:manifest.createdAt,descriptor_sha256:sha256(payload(manifest))};
 validateRequest(input);return input;
}
function validateRequest(input){
 insist(input.repository==='marcusdhaynes/MeTABolic'&&input.app_id===APP&&SHA.test(input.source_sha)&&/^\d+$/.test(input.run_id)&&/^\d+$/.test(input.run_attempt)&&/^\d+$/.test(input.artifact_id)&&/^sha256:[a-f0-9]{64}$/.test(input.artifact_digest)&&HEX.test(input.descriptor_sha256)&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.request_id)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(input.created_at),'qualified request provenance invalid');
}
export function resultPath(request){
 validateRequest(request);
 return 'https://raw.githubusercontent.com/marcusdhaynes/Somniel-SUR-Signer/sur-signer-state/results/metabolic/'+request.source_sha+'-'+request.run_id+'-'+request.run_attempt+'-'+request.descriptor_sha256+'.json';
}
export async function awaitCentralSignature(manifest,request,reader){
 validateRequest(request);insist(request.created_at===manifest.createdAt&&request.descriptor_sha256===sha256(payload(manifest)),'request/descriptor mismatch');
 return await reader(resultPath(request),request);
}
async function pollResult(url,request){
 insist(process.env.SUR_SIGNER_REPOSITORY==='marcusdhaynes/Somniel-SUR-Signer','central pull signer not provisioned');
 const deadline=Date.now()+12*60*1000;let i=0;
 while(Date.now()<deadline){
  const target=new URL(url);target.searchParams.set('verify',request.request_id+'-'+i++);
  const response=await fetch(target,{redirect:'error',cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)});
  if(response.status===200){const raw=await readMetadataResponse(response);return JSON.parse(raw)}
  insist(response.status===404||response.status===503||response.status===502,'central signed result read refused: '+response.status);
  await new Promise(r=>setTimeout(r,5000));
 }throw Error('central pull signer result timed out; prior feed remains untouched');
}
if(import.meta.url===new URL(process.argv[1],'file:').href){
 const [mode,web,history,out,legacyHistory,requestDir]=process.argv.slice(2);
 insist(['overlay','request','prepare','verify'].includes(mode),'mode overlay|request|prepare|verify');
 const pub=configuredPin(),trust=pub?{[KEY_ID]:validateAppPin(pub)}:{};
 if(mode==='overlay'){overlay({web,history,out,trust,legacyHistory});console.log('previous legacy and v2 signed feeds carried unchanged');}
 else if(mode==='verify'){verifyWebBytes(web,out);const m=checkHistory(path.join(out,NAMESPACE),{trust});insist(m,'candidate v2 feed missing');verifyLegacyCopy(legacyHistory,out);console.log('verified exact web bytes and app-scoped manifest '+m.releaseId)}
 else{
  const req=mode==='prepare'?load(path.join(requestDir,'request.json')):null;
  if(req){validateRequest(req);insist(req.repository===process.env.GITHUB_REPOSITORY&&req.source_sha===process.env.SOURCE_SHA&&req.run_id===process.env.GITHUB_RUN_ID&&req.run_attempt===process.env.GITHUB_RUN_ATTEMPT,'request not from exact current approved workflow attempt')}
  const plan=planCandidate({web,history,out,legacyHistory,sourceSha:process.env.SOURCE_SHA,headSha:process.env.HEAD_SHA,liveSha:process.env.LIVE_SHA,buildNumber:Number(process.env.CONTENT_BUILD),createdAt:req?req.created_at:process.env.CREATED_AT,pub});
  let result=plan;
  if(mode==='request'&&plan.changed){
   preflightGitHubHosting({web,history,legacyHistory,plan});
   const provenance={repository:process.env.GITHUB_REPOSITORY,sourceSha:process.env.SOURCE_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,artifactId:process.env.QUALIFIED_ARTIFACT_ID,artifactDigest:process.env.QUALIFIED_ARTIFACT_DIGEST};
   const request=createSigningRequest(plan.manifest,provenance);
   ensureEmpty(out);fs.writeFileSync(path.join(out,'request.json'),JSON.stringify(request),{flag:'wx'});
  }else if(mode==='prepare'){
   insist(plan.changed,'unexpected unchanged descriptor after signing request');
   result=materializeCandidate(plan,await awaitCentralSignature(plan.manifest,req,pollResult),out);
  }
  console.log((result.changed?'changed':'unchanged')+' '+result.manifest.releaseId);
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'changed='+String(result.changed)+'\nrelease_id='+result.manifest.releaseId+'\n');
 }
}
