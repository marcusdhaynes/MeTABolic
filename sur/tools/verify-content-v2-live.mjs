// Read-only live gate for staged MeTABolic Pages workflow. Never writes to GitHub.
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {checkHistory,configuredPin,validateAppPin} from './content-feed-v2.mjs';
import {sha256} from '../shared/sur.mjs';
import {exactFile,readMetadataFile,inspectWebHtml} from './exact-content-file.mjs';
const PAGE='https://marcusdhaynes.github.io/MeTABolic/';
const MAX_MANIFEST=256*1024;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const modes=['before','after','history-only'];
const SHA=/^[a-f0-9]{64}$/;
function insist(ok,message){if(!ok)throw Error(message)}
function targetURL(p){
 insist(typeof p==='string'&&p.length<=512&&p.split('/').every(s=>s&&!s.startsWith('.')&&!/[\\\x00-\x1f\x7f]/.test(s)),'invalid live asset path');
 const u=new URL(p.split('/').map(encodeURIComponent).join('/'),PAGE);
 insist(u.origin===new URL(PAGE).origin&&u.pathname.startsWith('/MeTABolic/'),'live origin escape');return u;
}
async function exactDigest(response,size,expected,p,progress=()=>{}){
 const h=createHash('sha256');let total=0;
 const reader=response.body?.getReader();
 try{
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;progress();total+=value.byteLength;insist(total<=size,'live content size exceeds expected '+p);h.update(value)}
  insist(total===size&&h.digest('hex')===expected,'live content digest mismatch '+p);
 }catch(e){await reader?.cancel().catch(()=>{});throw e}finally{reader?.releaseLock()}
}
// Only the already-deployed stable pointer gets a longer, bounded propagation
// window; normal files and bootstrap/history checks retain eight-attempt gates.
// A unique invocation nonce + mode prevents the before/after requests sharing
// a CDN cache key even for the same source SHA and attempt index.
export function createLiveGate({mode,source,fetchImpl=fetch,sleep=delay,now=()=>performance.now(),invocation=randomBytes(16).toString('hex')}={}){
 insist(modes.includes(mode),'before|after|history-only');
 insist(/^[a-f0-9]{40}$/.test(source||''),'source commit unavailable');
 insist(/^[a-f0-9]{32}$/.test(invocation),'invalid invocation nonce');
 return async function request(p,expected,size,{absent=false}={}){
  const target=targetURL(p);
  const pointer=p==='sur-v2/stable.json';
  insist(absent?(pointer&&expected===null&&size===null&&mode!=='after'):(SHA.test(expected||'')&&Number.isSafeInteger(size)&&size>=0&&(!pointer||size<=MAX_MANIFEST)),'invalid expected live bytes');
  const propagation=mode==='after'&&pointer;
  const attempts=propagation?24:8, spacing=propagation?5000:3000, deadline=now()+(propagation?180000:90000);
  let last=Error('live verification deadline '+p);
  for(let i=0;i<attempts;i++){
   const remaining=deadline-now();if(remaining<=0)break;
   let response,timer;const controller=new AbortController();
   const progress=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),30000);timer.unref?.()};
   try{
    target.searchParams.set('sur-verify',source+'-'+mode+'-'+invocation+'-'+i);
    progress();
    response=await fetchImpl(target.href,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:controller.signal});
    insist(!response.redirected&&(!response.url||response.url===target.href),'unexpected live redirect '+p);
    if(absent&&response.status===404){await response.body?.cancel().catch(()=>{});return}
    insist(response.status===200,'HTTP '+response.status+' '+p);
    insist(!absent,'unexpected live feed exists before bootstrap');
    await exactDigest(response,size,expected,p,progress);
    return;
   }catch(e){
    last=e;await response?.body?.cancel().catch(()=>{});
    const wait=Math.min(spacing,deadline-now());
    if(i+1<attempts&&wait>0)await sleep(wait);
   }finally{clearTimeout(timer)}
  }
  throw last;
 };
}
export async function verifyContentV2Live({mode,web,feed,source,fetchImpl=fetch,sleep=delay,now,invocation}){
 const request=createLiveGate({mode,source,fetchImpl,sleep,now,invocation});
 const html=mode==='history-only'?null:inspectWebHtml(path.join(web,'index.html'),source);
 if(html&&!html.hasMarker)throw Error('wrong normal web source');
 const pub=configuredPin(),trust=pub?{'metabolic-sur-2026-1':validateAppPin(pub)}:{};
 const stable=checkHistory(feed,{pending:mode==='before',trust});
 if(mode==='after'&&!stable)throw Error('candidate feed missing');
 const verifyPointer=async()=>{
  if(!stable){await request('sur-v2/stable.json',null,null,{absent:true});return}
  const bytes=readMetadataFile(path.join(feed,'stable.json'));
  await request('sur-v2/stable.json',sha256(bytes),bytes.length);
 };
 if(mode==='history-only'){
  await verifyPointer();
  return stable?'Existing live stable pointer matches protected history':'No live feed and no prior stable history; ordinary package unchanged';
 }
 await request('index.html',html.descriptor.sha256,html.descriptor.sizeBytes);
 const normalAssets=html.assets;
 if(!normalAssets.length)throw Error('normal versioned shell references missing');
 for(const p of new Set(normalAssets)){const f=exactFile(path.join(web,p));await request(p,f.sha256,f.sizeBytes)}
 await verifyPointer();
 if(!stable)return 'No live feed; exact normal web verified';
 if(mode==='after'){
  const objects=new Map(stable.files.map(f=>[f.sha256,f.sizeBytes]));
  const items=[...objects];let index=0;
  await Promise.all(Array.from({length:Math.min(6,items.length)},async()=>{while(index<items.length){const [h,size]=items[index++];await request('sur-v2/objects/'+h,h,size)}}));
  return 'Exact original-pin signed live manifest and '+items.length+' immutable live objects verified';
 }
 return 'Prior live stable pointer matches history; exact normal web verified';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,web,feed]=process.argv.slice(2);
 console.log(await verifyContentV2Live({mode,web,feed,source:process.env.GITHUB_SHA}));
}
