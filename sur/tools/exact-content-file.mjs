// MeTABolic app-only file-backed producer. No policy byte limit; exact signed
// bytes, safe integer lengths and actual filesystem limits still enforced.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
const CHUNK=1024*1024;
export const MAX_MANIFEST_BYTES=256*1024;
const SECRET=/(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|GEMINI_API_KEY\s*[:=]\s*["'][^"']+)/;
// The two unbounded patterns can cross arbitrarily large runs of uppercase
// or whitespace. Normalize only verified suffix runs into an equivalent
// continuation state; retain 64 bytes for every bounded prefix.
export class SecretScan {
  #tail='';
  feed(chunk){
    const s=this.#tail+chunk.toString('latin1');
    if(SECRET.test(s))return true;
    if(/GEMINI_API_KEY\s*[:=]\s*["']$/.test(s))this.#tail='GEMINI_API_KEY="';
    else if(/GEMINI_API_KEY\s*[:=]\s*$/.test(s))this.#tail='GEMINI_API_KEY=';
    else if(/GEMINI_API_KEY\s*$/.test(s))this.#tail='GEMINI_API_KEY';
    else if(/BEGIN [A-Z ]*$/.test(s))this.#tail='BEGIN '+(s.slice(-64).match(/[A-Z ]*$/)?.[0]||'');
    else this.#tail=s.slice(-64);
    return false;
  }
}
function fail(text){throw Error(text)}
const normalized=p=>process.platform==='win32'?path.normalize(p).toLowerCase():path.normalize(p);
const sameId=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
function directoryChain(dir){
 const chain=[];let current=path.resolve(dir);
 for(;;){
   const info=fs.lstatSync(current,{bigint:true});
   if(!info.isDirectory()||info.isSymbolicLink())fail('unsafe directory parent (symlink or junction): '+current);
   chain.push({path:current,info});const parent=path.dirname(current);if(parent===current)break;current=parent;
 }
 return chain;
}
function assertDirectories(chain){
 for(const parent of chain){const next=fs.lstatSync(parent.path,{bigint:true});if(!next.isDirectory()||next.isSymbolicLink()||!sameId(next,parent.info))fail('unsafe or changed directory parent: '+parent.path)}
}
export function guardDirectories(dir){const chain=directoryChain(dir);assertDirectories(chain);return ()=>assertDirectories(chain)}
function regular(info,file){if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1n||info.size<0n||info.size>BigInt(Number.MAX_SAFE_INTEGER))fail('unsafe regular file: '+file)}
function openRegular(file){
 const absolute=path.resolve(file),parents=directoryChain(path.dirname(absolute)),before=fs.lstatSync(absolute,{bigint:true});regular(before,file);
 // Windows O_NOFOLLOW is not enforced uniformly; lstat regular identity,
 // all real parent identities and canonical path are independently checked.
 if(normalized(fs.realpathSync.native(absolute))!==normalized(absolute))fail('unsafe reparse or noncanonical file path: '+file);
 const fd=fs.openSync(absolute,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{const first=fs.fstatSync(fd,{bigint:true});regular(first,file);if(!sameId(before,first)||before.size!==first.size||before.mtimeNs!==first.mtimeNs||before.ctimeNs!==first.ctimeNs)fail('file replaced before open: '+file);assertDirectories(parents);return {fd,first,absolute,parents,size:Number(first.size)}}
 catch(e){fs.closeSync(fd);throw e}
}
function unchanged(x){
 const last=fs.fstatSync(x.fd,{bigint:true}),name=fs.lstatSync(x.absolute,{bigint:true});
 regular(last,x.absolute);regular(name,x.absolute);
 if(!sameId(x.first,last)||!sameId(last,name)||last.size!==x.first.size||last.mtimeNs!==x.first.mtimeNs||last.ctimeNs!==x.first.ctimeNs||name.size!==last.size||name.mtimeNs!==last.mtimeNs||name.ctimeNs!==last.ctimeNs||normalized(fs.realpathSync.native(x.absolute))!==normalized(x.absolute))fail('file changed while read: '+x.absolute);
 assertDirectories(x.parents);
}
export function exactFile(file,{scanSecrets=false,inspectChunk=null}={}){
 const x=openRegular(file);
 try{
  const b=Buffer.allocUnsafe(CHUNK),h=createHash('sha256'),scan=new SecretScan();let size=0;
  for(;;){const n=fs.readSync(x.fd,b,0,b.length,null);if(!n)break;size+=n;if(!Number.isSafeInteger(size)||size>x.size)fail('file changed while read: '+file);
   const part=b.subarray(0,n);h.update(part);if(inspectChunk)inspectChunk(part);if(scanSecrets)for(let j=0;j<n;j+=65536)if(scan.feed(part.subarray(j,Math.min(n,j+65536))))fail('secret-shaped content: '+file);
  }
  if(size!==x.size)fail('file changed while read: '+file);unchanged(x);
  return {sizeBytes:size,sha256:h.digest('hex'),sourceFile:file};
 }finally{fs.closeSync(x.fd)}
}
export function exactEqual(a,b){
 const x=exactFile(a),y=exactFile(b);if(x.sizeBytes!==y.sizeBytes||x.sha256!==y.sha256)return false;
 const aa=openRegular(a);let bb;
 try{
  bb=openRegular(b);const u=Buffer.allocUnsafe(CHUNK),v=Buffer.allocUnsafe(CHUNK),h=createHash('sha256');let offset=0,equal=true;
  for(;;){const n=fs.readSync(aa.fd,u,0,u.length,offset),m=fs.readSync(bb.fd,v,0,v.length,offset);if(n!==m){equal=false;break}if(!n)break;if(!u.subarray(0,n).equals(v.subarray(0,m))){equal=false;break}h.update(u.subarray(0,n));offset+=n}
  unchanged(aa);unchanged(bb);
  return equal&&offset===x.sizeBytes&&h.digest('hex')===x.sha256;
 }finally{fs.closeSync(aa.fd);if(bb)fs.closeSync(bb.fd)}
}
export function putImmutableFile(file,descriptor){
  const check=actual=>{const got=exactFile(actual);if(got.sizeBytes!==descriptor.sizeBytes||got.sha256!==descriptor.sha256)fail('immutable file digest mismatch: '+actual)};
  check(descriptor.sourceFile);
  if(fs.existsSync(file)){check(file);if(!exactEqual(file,descriptor.sourceFile))fail('immutable collision: '+file);return;}
  const parents=directoryChain(path.dirname(file));
  const disk=fs.statfsSync(path.dirname(file),{bigint:true});
  if(disk.bavail*disk.bsize<BigInt(descriptor.sizeBytes)+16n*1024n*1024n)fail('insufficient real staging storage');
  assertDirectories(parents);
  const owned=fs.mkdtempSync(path.join(path.dirname(file),'.immutable-'));
  const ownedChain=directoryChain(owned),temporary=path.join(owned,'object');
  try{
    fs.copyFileSync(descriptor.sourceFile,temporary,fs.constants.COPYFILE_EXCL);check(temporary);
    if(!exactEqual(temporary,descriptor.sourceFile))fail('immutable copy difference');
    assertDirectories(ownedChain);assertDirectories(parents);
    try{fs.linkSync(temporary,file)}catch(e){if(e.code!=='EEXIST')throw e;check(file);if(!exactEqual(file,descriptor.sourceFile))fail('immutable collision: '+file)}
    assertDirectories(parents);
  }finally{assertDirectories(ownedChain);fs.rmSync(owned,{recursive:true,force:true})}
}
// Tiny signed manifest/descriptor/request metadata has a structural bound;
// ordinary content files and HTML continue to be streamed at any legal size.
export function readMetadataFile(file,limit=MAX_MANIFEST_BYTES){
 const x=openRegular(file);
 try{
  if(x.size>limit)fail('metadata size or storage: '+file);
  const b=Buffer.alloc(x.size);let n=0;while(n<b.length){const got=fs.readSync(x.fd,b,n,b.length-n,n);if(!got)fail('metadata truncated: '+file);n+=got}
  unchanged(x);return b;
 }finally{fs.closeSync(x.fd)}
}
export async function readMetadataResponse(response,limit=MAX_MANIFEST_BYTES){
 const reader=response.body?.getReader(),parts=[];let n=0;
 try{
  const contentLength=response.headers.get('content-length');
  if(contentLength&&(!/^\d+$/.test(contentLength)||Number(contentLength)>limit))fail('metadata response size');
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(!Number.isSafeInteger(n)||n>limit)fail('metadata response size');parts.push(Buffer.from(value))}
  return Buffer.concat(parts,n);
 }catch(e){await reader?.cancel().catch(()=>{});throw e}finally{reader?.releaseLock()}
}
export function inspectWebHtml(file,source){
 if(!/^[a-f0-9]{40}$/.test(source))fail('source marker shape');
 const marker='name="metabolic-build" content="'+source+'"';
 let tail='',hasMarker=false;const assets=new Set();
 const descriptor=exactFile(file,{inspectChunk(chunk){
   // Source markers and legal relative asset paths are ASCII. Retain more
   // than the maximal 512-byte reference across arbitrary chunk boundaries.
   const text=tail+chunk.toString('latin1');
   if(text.includes(marker))hasMarker=true;
   if(/(?:src|href)="[\w.-]{513}/.test(text))fail('HTML reference exceeds valid relative filename length');
   for(const m of text.matchAll(/(?:src|href)="([\w.-]+-release-[a-f0-9]+\.(?:mjs|css))"/g))assets.add(m[1]);
   tail=text.slice(-1024);
 }});
 return {descriptor,hasMarker,assets:[...assets]};
}
