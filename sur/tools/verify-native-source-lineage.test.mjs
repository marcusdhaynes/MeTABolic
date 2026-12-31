import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {validateLineage,guardLegacyDispatch,digestResponse,assertLatestAndroid} from './verify-native-source-lineage.mjs';
const registry=JSON.parse(fs.readFileSync(new URL('../NATIVE-SOURCE-LINEAGE.json',import.meta.url),'utf8'));
test('exact qualified native registry is canonical and legacy or mislabelled packages fail closed',()=>{
 assert.equal(validateLineage(registry),registry);
 for(const mutate of [r=>r.factory.buildNumber=1000376,r=>r.platforms.android.versionCode=200435,r=>r.platforms.android.nativeSigned=false,r=>r.platforms.android.certificateSha256='b'.repeat(64),r=>r.platforms['windows-x64'].tag='windows-sur-v2-genuine-1000371-1000376-7448a3b',r=>r.platforms['linux-x64'].nativeSigned=true,r=>r.platforms.android.proofs[1].head='b'.repeat(40),r=>r.platforms.android.assetId=r.platforms['linux-x64'].assetId,r=>delete r.platforms['linux-x64']]){
  const n=structuredClone(registry);mutate(n);assert.throws(()=>validateLineage(n));
 }
});
test('legacy generic publisher is audit-only, rejects unreviewed target, rebuild, tag, source or foreign repository',()=>{
 const ctx={repository:'marcusdhaynes/MeTABolic',ref:'refs/heads/main'};guardLegacyDispatch(ctx);
 for(const x of [{repository:'other/app'},{ref:'refs/heads/sur-containers'},{target:'sur-containers'},{runId:'123'},{rebuild:'true'},{tag:'sur-v0.1.0'},{signedAndroid:'true'},{appName:'Other'}])assert.throws(()=>guardLegacyDispatch({...ctx,...x}));
});
test('read-only public release verifier checks exact streamed length and digest',async()=>{
 const data=Buffer.from('synthetic native asset');const sha256=createHash('sha256').update(data).digest('hex');
 assert.equal(await digestResponse(new Response(data),{bytes:data.length,sha256}),data.length);
 await assert.rejects(digestResponse(new Response(data),{bytes:data.length-1,sha256}),/overflow/);
 await assert.rejects(digestResponse(new Response(data),{bytes:data.length+1,sha256}),/mismatch/);
 await assert.rejects(digestResponse(new Response(data),{bytes:data.length,sha256:'a'.repeat(64)}),/mismatch/);
});

test('canonical main historical native workflows cannot auto-build or publish ordinary signed content',()=>{
 const read=name=>fs.readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8');
 for(const name of ['sur-release.yml','android-release.yml']){
  const body=read(name);assert.match(body,/^  workflow_dispatch:/m);assert.doesNotMatch(body,/^  (push|pull_request|schedule):/m);
  assert.doesNotMatch(body,/contents:\s*write|gh release (?:create|upload|edit)|METABOLIC_ANDROID_(?:STORE|KEY)_PASSWORD|apksigner sign|assembleRelease/i);
  assert.match(body,/verify-native-source-lineage\.mjs --audit-current/);
 }
 const dev=read('native.yml');assert.match(dev,/inputs\.legacyDevelopmentArtifacts == true/);assert.doesNotMatch(dev,/^  (push|pull_request|schedule):|contents:\s*write|gh release (?:create|upload|edit)/m);
 assert.match(dev,/name: legacy-development-metabolic-web-assets/);
});

test('GitHub latest pointer must be exact verified Android not accidentally published legacy shell',()=>{
 const n=registry.platforms.android,r={id:n.releaseId,tag_name:n.tag,draft:false,prerelease:false,target_commitish:n.sourceCommit,assets:[{id:n.assetId,digest:'sha256:'+n.sha256}]};
 assertLatestAndroid(r,n);
 for(const x of [{id:504833415,tag_name:'v0.1.442'},{prerelease:true},{assets:[{id:n.assetId,digest:'sha256:'+'b'.repeat(64)}]},{target_commitish:'main'}])assert.throws(()=>assertLatestAndroid({...r,...x},n),/GitHub latest/);
});
