import {test} from 'node:test';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import crypto from 'node:crypto';import http from 'node:http';
import {makeCandidate,planCandidate,materializeCandidate,overlay,checkHistory,verifyWebBytes,verifyLivePointer,createSigningRequest,awaitCentralSignature,resultPath} from '../tools/content-feed-v2.mjs';
import {makeCandidate as makeLegacy} from '../tools/content-feed.mjs';
import {SurEngine} from './reference-engine.mjs';import {sha256,PINNED_B64,sign,payload} from '../shared/sur.mjs';
test('exact qualified web → original feed staging → signed delta, 304, rollback (disposable key only)',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'metabolic-content-fixture-'));
 const pair=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=pair.publicKey.export({format:'der',type:'spki'}).toString('base64');
 const keyId='metabolic-sur-2026-1',trust={[keyId]:pub};let served=null,legacyServed=null,requests=[],httpBytes=0;
 const srv=http.createServer((req,res)=>{requests.push(req.url);const socket=req.socket;res.on('finish',()=>httpBytes+=socket.bytesRead+socket.bytesWritten);
  const legacy=req.url.startsWith('/sur/');const p=path.join(legacy?legacyServed:served,req.url.split('?')[0].replace(/^\/sur(?:-v2)?\//,''));if(!fs.existsSync(p)){res.writeHead(404,{connection:'close'});return res.end()}
  const b=fs.readFileSync(p),etag='"'+sha256(b).slice(0,16)+'"';
  if(req.headers['if-none-match']===etag){res.writeHead(304,{connection:'close',etag});return res.end()}
  res.writeHead(200,{connection:'close',etag});res.end(b)
 });
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
 const base='http://127.0.0.1:'+srv.address().port+'/sur-v2/objects/',manifestUrl=base.replace('objects/','stable.json');
 const common={key:pair.privateKey,pub,keyId,base,allowLoopback:true,createdAt:'2026-12-23T00:00:00Z'};
 function web(name,sha,js){let d=path.join(root,name);fs.mkdirSync(d);fs.writeFileSync(path.join(d,'index.html'),'<meta name="metabolic-build" content="'+sha+'"><script src="app.js"></script>');fs.writeFileSync(path.join(d,'app.js'),js);fs.writeFileSync(path.join(d,'style.css'),'body{color:red}');fs.writeFileSync(path.join(d,'sw.js'),'// real web-only worker');return d}
 const a='a'.repeat(40),b='b'.repeat(40),c='c'.repeat(40);const v1=web('web1',a,'console.log(1)'),v2=web('web2',b,'console.log(2)'),v3=web('web3',c,'console.log(3)');
 const missing=path.join(root,'empty'),out1=path.join(root,'out1'),out2=path.join(root,'out2'),out3=path.join(root,'out3');
 function stage(web,history,out,sha,buildNumber,extra={}){return makeCandidate({...common,web,history,out,sourceSha:sha,headSha:sha,liveSha:sha,buildNumber,...extra})}
 try{
  // Simulate an independently signed legacy feed that must be preserved byte-for-byte.
  const legacyPair=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),legacyPub=legacyPair.publicKey.export({format:'der',type:'spki'}).toString('base64'),legacyKeyId='legacy-disposable',legacyBase=base.replace('/sur-v2/','/sur/');
  const legacyOut=path.join(root,'old-channel');makeLegacy({web:v1,history:missing,out:legacyOut,sourceSha:a,headSha:a,liveSha:a,buildNumber:1000001,createdAt:common.createdAt,key:legacyPair.privateKey,pub:legacyPub,keyId:legacyKeyId,base:legacyBase,allowLoopback:true});
  const legacyHistory=path.join(legacyOut,'sur'),legacyRaw=fs.readFileSync(path.join(legacyHistory,'stable.json'));legacyServed=legacyHistory;
  common.legacyHistory=legacyHistory;common.legacyOptions={trust:{[legacyKeyId]:legacyPub},base:legacyBase,allowLoopback:true};
  // Actual GNU tar uses the reviewed Pages action's filters, not a weaker approximation.
  const rawWeb=web('web-hidden',a,'console.log(1)');fs.writeFileSync(path.join(rawWeb,'.hidden'),'not served');
  fs.mkdirSync(path.join(rawWeb,'.github'));fs.writeFileSync(path.join(rawWeb,'.github','secret.txt'),'not served');
  fs.mkdirSync(path.join(rawWeb,'nested'));fs.writeFileSync(path.join(rawWeb,'nested','.hidden'),'not served');fs.writeFileSync(path.join(rawWeb,'nested','visible.txt'),'served');
  const arch=path.join(root,'qualified.tar'),qualified=path.join(root,'qualified');fs.mkdirSync(qualified);
  const archiveScript='sur/tools/archive-qualified-web.sh';
  assert.equal(spawnSync('bash',[archiveScript,rawWeb,arch],{encoding:'utf8'}).status,0);
  assert.equal(spawnSync('tar',['-xf',arch,'-C',qualified],{encoding:'utf8'}).status,0);
  assert.equal(fs.existsSync(path.join(qualified,'.hidden')),false);assert.equal(fs.existsSync(path.join(qualified,'.github')),false);assert.equal(fs.existsSync(path.join(qualified,'nested','.hidden')),false);
  assert.equal(fs.readFileSync(path.join(qualified,'nested','visible.txt'),'utf8'),'served');
  const filtered=planCandidate({...common,web:qualified,history:missing,sourceSha:a,headSha:a,liveSha:a,buildNumber:1000001});
  assert.ok(filtered.manifest.files.some(f=>f.path==='nested/visible.txt'));assert.ok(filtered.manifest.files.every(f=>!f.path.split('/').some(n=>n.startsWith('.'))));
  assert.throws(()=>planCandidate({...common,web:rawWeb,history:missing,sourceSha:a,headSha:a,liveSha:a,buildNumber:1000001}),/non-served hidden path/);
  fs.symlinkSync('index.html',path.join(rawWeb,'link'));assert.notEqual(spawnSync('bash',[archiveScript,rawWeb,path.join(root,'unsafe-symlink.tar')]).status,0);fs.unlinkSync(path.join(rawWeb,'link'));
  fs.linkSync(path.join(rawWeb,'index.html'),path.join(rawWeb,'hardlink'));assert.notEqual(spawnSync('bash',[archiveScript,rawWeb,path.join(root,'unsafe-hardlink.tar')]).status,0);
  assert.throws(()=>stage(v1,missing,out1,a,1000001,{key:null}),/not provisioned/);
  assert.throws(()=>stage(v1,missing,out1,a,1000001,{pub:PINNED_B64}),/does not match/);
  assert.throws(()=>stage(v1,missing,out1,a,1000001,{headSha:b}),/stale/);
  assert.throws(()=>stage(v1,missing,out1,b,1000001),/marker mismatch/);
  assert.equal(fs.existsSync(out1),false);
  const planned=planCandidate({...common,web:v1,history:missing,sourceSha:a,headSha:a,liveSha:a,buildNumber:1000001});
  assert.throws(()=>materializeCandidate(planned,sign({...planned.manifest,buildNumber:1000002},pair.privateKey,keyId),out1),/different descriptor/);
  const impostor=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  assert.throws(()=>materializeCandidate(planned,sign(planned.manifest,impostor.privateKey,keyId),out1),/signature/);
  assert.equal(fs.existsSync(out1),false);
  served=root;const liveArgs={history:missing,trust,base,allowLoopback:true,fetchPointer:()=>fetch(manifestUrl)};
  assert.equal(await verifyLivePointer(liveArgs),null);
  const disabled=path.join(root,'ordinary-disabled');assert.equal(overlay({web:v1,history:missing,out:disabled,trust,base,allowLoopback:true}),null);assert.equal(verifyWebBytes(v1,disabled),4);assert.equal(fs.existsSync(path.join(disabled,'sur')),false);
  const request=createSigningRequest(planned.manifest,{repository:'marcusdhaynes/MeTABolic',sourceSha:a,runId:'1',runAttempt:'1',artifactId:'2',artifactDigest:'sha256:'+'a'.repeat(64)});
  assert.equal(request.descriptor_sha256,sha256(payload(planned.manifest)));assert.equal(request.app_id,'metabolic');assert.match(request.request_id,/^[a-f0-9-]{36}$/);
  assert.equal(resultPath(request),'https://raw.githubusercontent.com/marcusdhaynes/Somniel-SUR-Signer/sur-signer-state/results/metabolic/'+a+'-1-1-'+request.descriptor_sha256+'.json');
  await assert.rejects(awaitCentralSignature(planned.manifest,{...request,descriptor_sha256:'f'.repeat(64)},async()=>{throw Error('must not poll')}),/request\/descriptor mismatch/);
  const result=await awaitCentralSignature(planned.manifest,request,async(url,req)=>{assert.equal(url,resultPath(request));assert.deepEqual(req,request);return sign(planned.manifest,pair.privateKey,keyId)});
  const one=materializeCandidate(planned,result,out1);
  assert.ok(fs.readFileSync(path.join(out1,'sur','stable.json')).equals(legacyRaw));assert.equal(one.changed,true);assert.equal(one.manifest.files.length,3);
  const hist1=path.join(out1,'sur-v2'),oldRaw=fs.readFileSync(path.join(hist1,'stable.json'));assert.equal(verifyWebBytes(v1,out1),4);
  // Normal main web deployment carries prior feed unchanged until live validation.
  const wave=path.join(root,'normal2');overlay({web:v2,history:hist1,out:wave,trust,base,allowLoopback:true,legacyHistory,legacyOptions:common.legacyOptions});assert.equal(verifyWebBytes(v2,wave),4);assert.ok(fs.readFileSync(path.join(wave,'sur-v2','stable.json')).equals(oldRaw));
  served=hist1;
  await assert.rejects(verifyLivePointer(liveArgs),/without protected history/);
  assert.equal((await verifyLivePointer({...liveArgs,history:hist1})).releaseId,one.manifest.releaseId);
  const engine=new SurEngine({root:path.join(root,'device'),manifestUrl,trusted:trust,allowLoopback:true});
  let r=await engine.check({force:true});assert.equal(r.status,'staged');assert.equal(r.filesDownloaded,3);engine.boot();engine.healthOk();
  const unchanged=stage(v1,hist1,path.join(root,'unchanged'),a,1000002);assert.equal(unchanged.changed,false);assert.equal(fs.existsSync(path.join(root,'unchanged')),false);
  requests=[];httpBytes=0;assert.equal((await engine.check({force:true})).status,'not-modified');assert.deepEqual(requests,['/sur-v2/stable.json']);assert.ok(httpBytes>0&&httpBytes<=1200);console.log('304 request+response HTTP header bytes:',httpBytes,'(TLS/DNS/IP not measured)');
  const two=stage(v2,hist1,out2,b,1000002);assert.ok(fs.readFileSync(path.join(out2,'sur','stable.json')).equals(legacyRaw));assert.equal(two.changed,true);assert.equal(two.newObjects,2);const hist2=path.join(out2,'sur-v2');assert.equal(verifyWebBytes(v2,out2),4);
  assert.ok(fs.readFileSync(path.join(hist2,'releases',one.manifest.releaseId+'.json')).equals(oldRaw));
  for(const f of one.manifest.files)assert.ok(fs.existsSync(path.join(hist2,'objects',f.sha256)));
  served=hist2;
  await assert.rejects(verifyLivePointer({...liveArgs,history:hist1}),/differs from protected history/);
  assert.equal((await verifyLivePointer({...liveArgs,history:hist2})).releaseId,two.manifest.releaseId);
  requests=[];r=await engine.check({force:true});assert.equal(r.status,'staged');assert.equal(r.filesDownloaded,2);assert.equal(engine.state.current,one.manifest.releaseId);engine.boot();engine.healthOk();assert.equal(engine.state.current,two.manifest.releaseId);
  const three=stage(v3,hist2,out3,c,1000003);assert.equal(three.newObjects,2);served=path.join(out3,'sur-v2');r=await engine.check({force:true});assert.equal(r.status,'staged');engine.boot();assert.equal(engine.boot().why,'crash-or-timeout');assert.equal(engine.state.current,two.manifest.releaseId);
  // Explicit source revert is issued as a new monotonic signed ID, never as a downgrade.
  const revert=stage(v1,path.join(out3,'sur-v2'),path.join(root,'revert'),a,1000004);assert.notEqual(revert.manifest.releaseId,one.manifest.releaseId);assert.equal(revert.newObjects,0);
  const corrupt=path.join(root,'corrupt');fs.cpSync(hist2,corrupt,{recursive:true});fs.writeFileSync(path.join(corrupt,'objects',one.manifest.files[0].sha256),'tampered');assert.throws(()=>checkHistory(corrupt,{trust,base,allowLoopback:true}),/object/);
  const wrong=path.join(root,'wrong');fs.cpSync(hist2,wrong,{recursive:true});const raw=JSON.parse(fs.readFileSync(path.join(wrong,'stable.json')));raw.buildNumber++;fs.writeFileSync(path.join(wrong,'stable.json'),JSON.stringify(raw));assert.throws(()=>checkHistory(wrong,{trust,base,allowLoopback:true}),/signature/);
  assert.ok(fs.readFileSync(path.join(out3,'sur','stable.json')).equals(legacyRaw));
  console.log('PASS app-scoped v2 with independent legacy feed byte identity and central pull request/result fixture');
  console.log('PASS main marker + stale/wrong key refusal; immutable previous feed; actual HTTP 304; 2-object delta; client boot rollback; monotonic revert; exact non-SUR web bytes');
 }finally{srv.close();srv.closeAllConnections?.();fs.rmSync(root,{recursive:true,force:true})}
});
