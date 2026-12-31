// App-only read-only native release audit. Ordinary signed-content publication
// never calls this and never rebuilds native packages.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {verify,canonical} from '../shared/sur.mjs';
const APP='metabolic',REPO='marcusdhaynes/MeTABolic',API='https://api.github.com/repos/'+REPO+'/',ASSETS='https://github.com/'+REPO+'/releases/download/';
const PIN='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const KEY='metabolic-sur-2026-1',CERT='324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e';
const SHA=/^[a-f0-9]{40}$/,HEX=/^[a-f0-9]{64}$/;
const TYPES={'android':'MeTABolic-Android-SUR.apk','windows-x64':'MeTABolic-windows-x64-unsigned-portable.exe','linux-x64':'MeTABolic-linux-x86_64-unsigned.AppImage'};
const require=(truth,msg)=>{if(!truth)throw Error(msg)};
const number=v=>Number.isSafeInteger(v)&&v>0;
const sha=b=>createHash('sha256').update(b).digest('hex');
export function validateLineage(value){
 const r=value?.factory,p=value?.platforms;
 require(value?.schemaVersion===1&&value.appId===APP&&value.repository===REPO,'wrong native lineage identity');
 require(number(r?.buildNumber)&&r.buildNumber>=1000402&&new RegExp('^metabolic-[a-f0-9]{16}-'+r.buildNumber+'$').test(r.releaseId)&&HEX.test(r.manifestSha256)&&SHA.test(r.sourceSha),'missing current authenticated factory floor');
 require(p&&Object.keys(p).sort().join(',')===Object.keys(TYPES).sort().join(','),'exact qualified platform registry required');
 for(const [platform,asset] of Object.entries(TYPES)){
  const n=p[platform];require(n?.asset===asset&&number(n.bytes)&&HEX.test(n.sha256)&&number(n.releaseId)&&number(n.assetId)&&SHA.test(n.sourceCommit)&&/^verify\/metabolic-[a-z0-9-]+$/.test(n.qualificationRef),'invalid native identity '+platform);
  require(Array.isArray(n.proofs)&&n.proofs.length===3&&n.proofs[1].head===n.sourceCommit&&n.proofs.every(v=>number(v.run)&&SHA.test(v.head)&&Array.isArray(v.jobs)&&v.jobs.length>0&&v.jobs.every(number)&&new Set(v.jobs).size===v.jobs.length),'missing unique exact held/runtime/publish proofs');
  if(platform==='android'){
   require(n.nativeSigned===true&&n.certificateSha256===CERT&&n.package==='com.somniel.metabolic'&&number(n.versionCode)&&n.versionCode>=200443&&n.tag==='android-sur-v2-'+n.versionCode,'older or unsigned Android native shell');
  }else{
   const kind=platform==='windows-x64'?'windows':'linux';
   require(n.nativeSigned===false&&n.tag===kind+'-sur-v2-current-'+r.buildNumber+'-'+n.sourceCommit.slice(0,7),'older or misleading native desktop shell');
  }
 }
 require(new Set(Object.values(p).map(n=>n.tag)).size===3&&new Set(Object.values(p).map(n=>n.assetId)).size===3,'ambiguous current registry');
 return value;
}
export function guardLegacyDispatch({repository,ref,runId='',rebuild='false',tag='',appName='MeTABolic',signedAndroid='false',target='canonical-verified'}){
 require(repository===REPO&&ref==='refs/heads/main','only protected canonical MeTABolic main may audit current native lineage');
 require(!runId&&rebuild==='false'&&!tag&&appName==='MeTABolic'&&signedAndroid==='false'&&target==='canonical-verified','Legacy SUR publisher disabled: use an explicitly reviewed immutable per-platform native upgrade; normal signed content publishes separately.');
}
async function bounded(response,max){
 require(response.status===200,'metadata HTTP '+response.status);const reader=response.body?.getReader(),parts=[];let length=0;
 try{if(reader)for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;require(length<=max,'metadata size');parts.push(Buffer.from(value))}
 return Buffer.concat(parts,length)}catch(e){await reader?.cancel().catch(()=>{});throw e}finally{reader?.releaseLock()}
}
async function digestResponse(response,{bytes,sha256}){
 require(response.status===200,'asset HTTP '+response.status);const reader=response.body?.getReader(),hash=createHash('sha256');let length=0;
 try{if(reader)for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;require(Number.isSafeInteger(length)&&length<=bytes,'asset length overflow');hash.update(value)}
 require(length===bytes&&hash.digest('hex')===sha256,'asset digest/length mismatch');return length}
 catch(e){await reader?.cancel().catch(()=>{});throw e}finally{reader?.releaseLock()}
}
export {digestResponse};
export function assertLatestAndroid(release,n){
 require(release?.id===n.releaseId&&release.tag_name===n.tag&&!release.draft&&!release.prerelease&&release.target_commitish===n.sourceCommit&&release.assets?.length===1&&release.assets[0].id===n.assetId&&release.assets[0].digest==='sha256:'+n.sha256,'GitHub latest is not exact reviewed current Android release; refuse misleading historical native release');
}
export async function auditCurrentLineage(value,{fetchImpl=fetch,token=process.env.GITHUB_TOKEN||''}={}){
 const v=validateLineage(value);
 async function api(path){
  require(/^(?:branches\/main|releases\/latest|releases\/tags\/[a-z0-9.-]+|git\/ref\/tags\/[a-z0-9.-]+|actions\/(?:runs|jobs)\/\d+)$/.test(path),'refused API path');
  return JSON.parse(await bounded(await fetchImpl(API+path,{method:'GET',redirect:'error',headers:{Accept:'application/vnd.github+json','User-Agent':'MeTABolic-native-lineage-audit',...(token?{Authorization:'Bearer '+token}:{})},signal:AbortSignal.timeout(30000)}),2*1024*1024));
 }
 const branch=await api('branches/main');require(branch.protected===true&&SHA.test(branch.commit?.sha),'canonical main not protected');
 const latest=await api('releases/latest');assertLatestAndroid(latest,v.platforms.android);
 const url='https://marcusdhaynes.github.io/MeTABolic/sur-v2/releases/'+v.factory.releaseId+'.json';
 const raw=await bounded(await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)}),256*1024),manifest=JSON.parse(raw);
 require(sha(raw)===v.factory.manifestSha256&&canonical(manifest)===raw.toString()&&verify(manifest,{[KEY]:PIN})&&manifest.releaseId===v.factory.releaseId&&manifest.buildNumber===v.factory.buildNumber&&manifest.appId===APP,'historical native embedded factory no longer authentic');
 for(const [platform,n] of Object.entries(v.platforms)){
  const [release,ref]=await Promise.all([api('releases/tags/'+n.tag),api('git/ref/tags/'+n.tag)]);
  require(release.id===n.releaseId&&!release.draft&&!release.prerelease&&release.tag_name===n.tag&&release.target_commitish===n.sourceCommit&&release.assets?.length===1&&ref.object?.type==='commit'&&ref.object.sha===n.sourceCommit,'wrong immutable current release '+platform);
  const a=release.assets[0],expectedURL=ASSETS+n.tag+'/'+n.asset;
  require(a.id===n.assetId&&a.name===n.asset&&a.size===n.bytes&&a.digest==='sha256:'+n.sha256&&a.browser_download_url===expectedURL,'wrong current public native asset '+platform);
  for(const proof of n.proofs){
   const run=await api('actions/runs/'+proof.run);
   require(run.id===proof.run&&run.head_sha===proof.head&&run.status==='completed'&&run.conclusion==='success','native proof run not qualified');
   for(const id of proof.jobs){const job=await api('actions/jobs/'+id);require(job.id===id&&job.run_id===proof.run&&job.status==='completed'&&job.conclusion==='success','native proof job not qualified')}
  }
  const response=await fetchImpl(expectedURL,{method:'GET',redirect:'follow',credentials:'omit',signal:AbortSignal.timeout(180000)});
  if(response.url){const final=new URL(response.url);require(final.protocol==='https:'&&(final.hostname==='github.com'||final.hostname.endsWith('.githubusercontent.com'))&&!final.username&&!final.password&&!final.port,'unexpected release delivery origin')}
  await digestResponse(response,n);
  console.log('PASS exact qualified current native '+platform+' '+n.tag+' '+n.bytes+' B '+n.sha256);
 }
 return true;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const input=new URL('../NATIVE-SOURCE-LINEAGE.json',import.meta.url),value=JSON.parse(fs.readFileSync(input,'utf8'));
 if(process.argv[2]==='--audit-current')await auditCurrentLineage(value);
 else if(process.argv[2]==='--dispatch-guard'){guardLegacyDispatch({repository:process.env.GITHUB_REPOSITORY,ref:process.env.GITHUB_REF,runId:process.env.LEGACY_RUN_ID,rebuild:process.env.LEGACY_REBUILD,tag:process.env.LEGACY_TAG,appName:process.env.LEGACY_APP_NAME,signedAndroid:process.env.LEGACY_SIGNED_ANDROID,target:process.env.RELEASE_TARGET});validateLineage(value)}
 else validateLineage(value);
}
