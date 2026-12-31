import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {generateKeyPairSync} from 'node:crypto';
import {SecretScan,exactFile,exactEqual,putImmutableFile} from './exact-content-file.mjs';
import {makeCandidate,planCandidate,checkHistory} from './content-feed-v2.mjs';
import {buildManifest,payload,sha256} from '../shared/sur.mjs';
import {createLiveGate} from './verify-content-v2-live.mjs';
function scratch(){return fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'metabolic-streaming-'))}
test('secret scanning exact recognizable synthetic shapes across arbitrary whitespace/uppercase and every prefix boundary',()=>{
 const examples=['AIza'+'a'.repeat(20),'sk-'+'B'.repeat(20),'BEGIN '+'X'.repeat(131072)+' PRIVATE KEY','GEMINI_API_KEY'+' '.repeat(131072)+'='+'\t'.repeat(131072)+'"a'];
 for(const v of examples)for(const n of [1,2,3,7,13,21,64,65536]){
  // Very long synthetic whitespace runs are divided at large chunks; test
  // byte-by-byte and other splits for short prefixes and ordinary matches.
  const scan=new SecretScan(),chunks=v.length>1000?[v.slice(0,n),v.slice(n,-n||undefined),v.slice(-n)]:Array.from({length:Math.ceil(v.length/n)},(_,i)=>v.slice(i*n,(i+1)*n));
  assert.ok(chunks.some(b=>scan.feed(Buffer.from(b))),v.slice(0,24)+' split='+n);
 }
 for(const v of ['AIzabc','sk-short','BEGIN not uppercase PRIVATE KEY','GEMINI_API_KEY  = ""','ordinary body']){const scan=new SecretScan();assert.ok(![...v].some(b=>scan.feed(Buffer.from(b))))}
});
test('file exact comparison, symlink/hardlink and stale descriptor rejection',()=>{
 const root=scratch();try{const f=path.join(root,'source'),g=path.join(root,'object');fs.writeFileSync(f,'synthetic safe object');
 const d=exactFile(f);putImmutableFile(g,d);assert.ok(exactEqual(f,g));putImmutableFile(g,d);
 fs.writeFileSync(f,'modified source');assert.throws(()=>putImmutableFile(path.join(root,'bad'),d),/digest mismatch/);assert.ok(!exactEqual(f,g));
 fs.linkSync(f,path.join(root,'hard'));assert.throws(()=>exactFile(f),/unsafe regular file/);
 fs.symlinkSync(g,path.join(root,'link'));assert.throws(()=>exactFile(path.join(root,'link')));
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('file-backed 160 MiB aggregate signed candidate, 32 MiB objects, exact immutable history and actual streamed live object',async()=>{
 const root=scratch();try{const web=path.join(root,'web'),out=path.join(root,'staged'),history=path.join(root,'missing');fs.mkdirSync(web);
 const sourceSha='a'.repeat(40);fs.writeFileSync(path.join(web,'index.html'),'<meta name="metabolic-build" content="'+sourceSha+'">');
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
 const args={web,history,out,sourceSha,headSha:sourceSha,liveSha:sourceSha,buildNumber:1000001,createdAt:'2026-12-30T00:00:00Z',key:keys.privateKey,pub};
 const small=planCandidate(args),original=buildManifest({appId:'metabolic',files:[{path:'index.html',kind:'interface',data:fs.readFileSync(path.join(web,'index.html'))}],version:'1.0.0',buildNumber:args.buildNumber,createdAt:args.createdAt,blobBaseUrl:'https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/',entrypoint:'index.html',health:{timeoutMs:8000,requiredChecks:['booted','first-render']}}).manifest;
 original.releaseId+='-'+args.buildNumber;assert.ok(payload(small.manifest).equals(payload(original)));
 for(let i=0;i<5;i++){const name=path.join(web,'large-'+i+'.bin'),fd=fs.openSync(name,'wx');fs.ftruncateSync(fd,32*1024*1024);fs.writeSync(fd,Buffer.from('synthetic '+i),0,11,0);fs.closeSync(fd)}
 const plan=makeCandidate(args);assert.ok(plan.manifest.totalSizeBytes>128*1024*1024);assert.equal(plan.manifest.files.filter(f=>f.sizeBytes>25*1024*1024).length,5);
 assert.equal(checkHistory(path.join(out,'sur-v2'),{trust:{'metabolic-sur-2026-1':pub}}).releaseId,plan.manifest.releaseId);
 const f=plan.manifest.files.find(f=>f.sizeBytes>25*1024*1024);const local=path.join(out,'sur-v2','objects',f.sha256);
 const gate=createLiveGate({mode:'after',source:sourceSha,fetchImpl:async()=>new Response(fs.createReadStream(local),{status:200})});
 await gate('sur-v2/objects/'+f.sha256,f.sha256,f.sizeBytes);
 console.log('Actual signed size:',plan.manifest.totalSizeBytes,'bytes; individual streamed object:',f.sizeBytes,'bytes; process max RSS:',process.resourceUsage().maxRSS,'KiB');
 fs.writeFileSync(local,'tampered');assert.throws(()=>checkHistory(path.join(out,'sur-v2'),{trust:{'metabolic-sur-2026-1':pub}}),/object/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

import {readMetadataFile,readMetadataResponse,inspectWebHtml,MAX_MANIFEST_BYTES} from './exact-content-file.mjs';
test('metadata is bounded before allocation or parsing and invalid history path before reading',async()=>{
 const root=scratch();try{
  const f=path.join(root,'manifest.json');fs.writeFileSync(f,Buffer.alloc(MAX_MANIFEST_BYTES));assert.equal(readMetadataFile(f).length,MAX_MANIFEST_BYTES);
  fs.truncateSync(f,1024*1024*1024);assert.throws(()=>readMetadataFile(f),/metadata size/);
  const history=path.join(root,'history');fs.mkdirSync(history);const wrong=path.join(history,'unexpected.bin');fs.writeFileSync(wrong,'');fs.truncateSync(wrong,1024*1024*1024);
  assert.throws(()=>checkHistory(history),/unexpected feed path/);
  fs.rmSync(wrong);fs.mkdirSync(path.join(history,'releases'));const oversized=path.join(history,'releases','oversize.json');fs.writeFileSync(oversized,'');fs.truncateSync(oversized,MAX_MANIFEST_BYTES+1);
  assert.throws(()=>checkHistory(history),/metadata size/);
  let pulled=0,ended=false;const stream=new ReadableStream({pull(c){pulled++;if(pulled<=8)c.enqueue(new Uint8Array(64*1024));else{ended=true;c.close()}}});
  await assert.rejects(readMetadataResponse(new Response(stream)),/metadata response size/);assert(!ended&&pulled<8,'oversized metadata was fully downloaded');
  await assert.rejects(readMetadataResponse(new Response('small',{headers:{'content-length':String(MAX_MANIFEST_BYTES+1)}})),/metadata response size/);
  assert.equal((await readMetadataResponse(new Response('exact metadata'))).toString(),'exact metadata');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('HTML source and release references found across actual megabyte stream boundaries, no HTML byte cap',()=>{
 const root=scratch();try{
  const f=path.join(root,'index.html'),source='b'.repeat(40),marker='name="metabolic-build" content="'+source+'"',asset='src="app-release-aabbccdd.mjs"',style='href="style-release-11223344.css"';
  const fd=fs.openSync(f,'wx');fs.writeSync(fd,Buffer.alloc((1<<20)-10,32));fs.writeSync(fd,Buffer.from(marker));const at=(1<<20)-10+marker.length;fs.writeSync(fd,Buffer.alloc((2<<20)-6-at,32));fs.writeSync(fd,Buffer.from(asset+' '+style));fs.closeSync(fd);
  const result=inspectWebHtml(f,source);assert(result.hasMarker);assert.deepEqual([...result.assets].sort(),['app-release-aabbccdd.mjs','style-release-11223344.css']);
  assert.equal(result.descriptor.sha256,exactFile(f).sha256);assert.equal(result.descriptor.sizeBytes,fs.statSync(f).size);
  fs.appendFileSync(f,'src="'+''.padStart(513,'a')+'"');assert.throws(()=>inspectWebHtml(f,source),/reference exceeds/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('immutable copy uses private owned temporary and never removes a preexisting temp',()=>{
 const root=scratch();try{const source=path.join(root,'source'),dest=path.join(root,'dest'),foreign=dest+'.copy.tmp';fs.writeFileSync(source,'synthetic payload');fs.writeFileSync(foreign,'another transaction');
 putImmutableFile(dest,exactFile(source));assert.equal(fs.readFileSync(foreign,'utf8'),'another transaction');assert(exactEqual(source,dest));
 assert.deepEqual(fs.readdirSync(root).sort(),['dest','dest.copy.tmp','source']);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

import {preflightGitHubHosting} from './content-feed-v2.mjs';
test('preflight rejects real GitHub storage constraints before signing/staging, never an updater data policy',()=>{
 const root=scratch();try{
  const web=path.join(root,'web'),history=path.join(root,'history');fs.mkdirSync(web);fs.mkdirSync(history);
  const file=path.join(web,'large.bin');fs.writeFileSync(file,'');fs.truncateSync(file,1_000_000_001);
  assert.throws(()=>preflightGitHubHosting({web,history}),/Pages published site provider maximum.*not a client content policy/);
  fs.truncateSync(file,101*1024*1024);const h='a'.repeat(64),plan={changed:true,manifest:{releaseId:'synthetic'},objects:new Map([[h,{sizeBytes:101*1024*1024}]])};
  assert.throws(()=>preflightGitHubHosting({web,history,plan}),/Git blob provider maximum.*not a client content policy/);
  fs.truncateSync(file,32*1024*1024);plan.objects.get(h).sizeBytes=32*1024*1024;assert(preflightGitHubHosting({web,history,plan})>64*1024*1024);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('actual cross-platform regular read rejects symbolic link, directory junction and reparse-style path',()=>{
 const root=scratch();try{
  const real=path.join(root,'real');fs.mkdirSync(real);const source=path.join(real,'data.json');fs.writeFileSync(source,'{"ok":true}');
  assert.equal(exactFile(source).sizeBytes,11);assert.equal(readMetadataFile(source).toString(),'{"ok":true}');
  const alias=path.join(root,'alias');fs.symlinkSync(real,alias,process.platform==='win32'?'junction':'dir');
  assert.throws(()=>exactFile(path.join(alias,'data.json')),/unsafe directory parent|reparse/);
  assert.throws(()=>readMetadataFile(path.join(alias,'data.json')),/unsafe directory parent|reparse/);
  assert.throws(()=>putImmutableFile(path.join(alias,'artifact'),exactFile(source)),/unsafe directory parent/);
  assert(!fs.existsSync(path.join(real,'artifact')));
  const link=path.join(real,'linked.json');fs.symlinkSync(source,link,'file');
  assert.throws(()=>exactFile(link),/unsafe regular file|reparse/);
  assert.throws(()=>readMetadataFile(link),/unsafe regular file|reparse/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
