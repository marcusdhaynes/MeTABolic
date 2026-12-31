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
export function exactFile(file,{scanSecrets=false,inspectChunk=null}={}){
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
    const first=fs.fstatSync(fd);
    if(!first.isFile()||first.nlink!==1||!Number.isSafeInteger(first.size))fail('unsafe regular file: '+file);
    const b=Buffer.allocUnsafe(CHUNK),h=createHash('sha256'),scan=new SecretScan();
    let size=0;
    for(;;){const n=fs.readSync(fd,b,0,b.length,null);if(!n)break;size+=n;if(!Number.isSafeInteger(size)||size>first.size)fail('file changed while read: '+file);
      const part=b.subarray(0,n);h.update(part);if(inspectChunk)inspectChunk(part);if(scanSecrets)for(let j=0;j<n;j+=65536)if(scan.feed(part.subarray(j,Math.min(n,j+65536))))fail('secret-shaped content: '+file);}
    const last=fs.fstatSync(fd);
    if(size!==first.size||last.size!==size||last.mtimeMs!==first.mtimeMs||last.ctimeMs!==first.ctimeMs)fail('file changed while read: '+file);
    return {sizeBytes:size,sha256:h.digest('hex'),sourceFile:file};
  }finally{fs.closeSync(fd);}
}
export function exactEqual(a,b){
  const x=exactFile(a),y=exactFile(b);
  if(x.sizeBytes!==y.sizeBytes||x.sha256!==y.sha256)return false;
  const aa=fs.openSync(a,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let bb;
  try{bb=fs.openSync(b,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    const u=Buffer.allocUnsafe(CHUNK),v=Buffer.allocUnsafe(CHUNK);let offset=0;
    for(;;){const n=fs.readSync(aa,u,0,u.length,offset),m=fs.readSync(bb,v,0,v.length,offset);if(n!==m)return false;if(!n)return offset===x.sizeBytes;if(!u.subarray(0,n).equals(v.subarray(0,m)))return false;offset+=n;}
  }finally{fs.closeSync(aa);if(bb!==undefined)fs.closeSync(bb);}
}
export function putImmutableFile(file,descriptor){
  const check=actual=>{const got=exactFile(actual);if(got.sizeBytes!==descriptor.sizeBytes||got.sha256!==descriptor.sha256)fail('immutable file digest mismatch: '+actual)};
  check(descriptor.sourceFile);
  if(fs.existsSync(file)){check(file);if(!exactEqual(file,descriptor.sourceFile))fail('immutable collision: '+file);return;}
  const disk=fs.statfsSync(path.dirname(file),{bigint:true});
  if(disk.bavail*disk.bsize<BigInt(descriptor.sizeBytes)+16n*1024n*1024n)fail('insufficient real staging storage');
  const owned=fs.mkdtempSync(path.join(path.dirname(file),'.immutable-'));
  const temporary=path.join(owned,'object');
  try{
    fs.copyFileSync(descriptor.sourceFile,temporary,fs.constants.COPYFILE_EXCL);check(temporary);
    if(!exactEqual(temporary,descriptor.sourceFile))fail('immutable copy difference');
    try{fs.linkSync(temporary,file)}catch(e){if(e.code!=='EEXIST')throw e;check(file);if(!exactEqual(file,descriptor.sourceFile))fail('immutable collision: '+file)}
  }finally{fs.rmSync(owned,{recursive:true,force:true})}
}
// Tiny signed manifest/descriptor/request metadata has a structural bound;
// ordinary content files and HTML continue to be streamed at any legal size.
export function readMetadataFile(file,limit=MAX_MANIFEST_BYTES){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const first=fs.fstatSync(fd);if(!first.isFile()||first.nlink!==1||!Number.isSafeInteger(first.size)||first.size>limit)fail('metadata size or storage: '+file);
  const b=Buffer.alloc(first.size);let n=0;while(n<b.length){const got=fs.readSync(fd,b,n,b.length-n,n);if(!got)fail('metadata truncated: '+file);n+=got}
  const end=fs.fstatSync(fd);if(end.size!==first.size||end.mtimeMs!==first.mtimeMs||end.ctimeMs!==first.ctimeMs)fail('metadata changed: '+file);
  return b;
 }finally{fs.closeSync(fd)}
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
