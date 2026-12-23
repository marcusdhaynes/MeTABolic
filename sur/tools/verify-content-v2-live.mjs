// Read-only live gate for staged MeTABolic Pages workflow. Never writes to GitHub.
import fs from 'node:fs';import path from 'node:path';import {checkHistory,verifyLivePointer,configuredPin,validateAppPin} from './content-feed-v2.mjs';import {sha256} from '../shared/sur.mjs';
const PAGE='https://marcusdhaynes.github.io/MeTABolic/';
const [mode,web,feed]=process.argv.slice(2);
if(!['before','after','history-only'].includes(mode))throw Error('before|after|history-only');
const source=process.env.GITHUB_SHA;if(!/^[a-f0-9]{40}$/.test(source||''))throw Error('source commit unavailable');
const html=mode==='history-only'?null:fs.readFileSync(path.join(web,'index.html'));
if(html&&!html.toString().includes('name="metabolic-build" content="'+source+'"'))throw Error('wrong normal web source');
const pub=configuredPin(),trust=pub?{'metabolic-sur-2026-1':validateAppPin(pub)}:{};
const stable=checkHistory(feed,{pending:mode==='before',trust});
if(mode==='after'&&!stable)throw Error('candidate feed missing');
const url=p=>new URL(p.split('/').map(encodeURIComponent).join('/'),PAGE);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function request(p,expected,allow404=false){
 let last;for(let i=0;i<8;i++){try{
  const target=url(p);target.searchParams.set('sur-verify',source+'-'+i);
  const r=await fetch(target,{redirect:'error',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)});
  if(allow404&&r.status===404)return;
  if(!r.ok)throw Error('HTTP '+r.status+' '+p);
  if(allow404)throw Error('unexpected live feed exists before bootstrap');
  const b=Buffer.from(await r.arrayBuffer());if(sha256(b)!==expected)throw Error('live content digest mismatch '+p);
  return;
 }catch(e){last=e;await delay(3000)}}throw last;
}
if(mode==='history-only'){
 let last;
 for(let n=0;n<8;n++)try{
  const target=url('sur-v2/stable.json');target.searchParams.set('sur-verify',source+'-'+n);
  const prior=await verifyLivePointer({history:feed,trust,fetchPointer:()=>fetch(target,{redirect:'error',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)})});
  console.log(prior?'Existing live stable pointer matches protected history':'No live feed and no prior stable history; ordinary package unchanged');process.exit(0)
 }catch(e){last=e;await delay(3000)}
 throw last;
}
await request('index.html',sha256(html));
const normalAssets=[...html.toString().matchAll(/(?:src|href)="([\w.-]+-release-[a-f0-9]+\.(?:mjs|css))"/g)].map(m=>m[1]);
if(!normalAssets.length)throw Error('normal versioned shell references missing');
for(const p of new Set(normalAssets))await request(p,sha256(fs.readFileSync(path.join(web,p))));
if(!stable){await request('sur-v2/stable.json',null,true);console.log('No live feed; exact normal web verified');process.exit(0)}
await request('sur-v2/stable.json',sha256(fs.readFileSync(path.join(feed,'stable.json'))));
if(mode==='after'){
 const hashes=[...new Set(stable.files.map(f=>f.sha256))];let index=0;
 await Promise.all(Array.from({length:Math.min(6,hashes.length)},async()=>{while(index<hashes.length){const h=hashes[index++];await request('sur-v2/objects/'+h,h)}}));
 console.log('Exact original-pin signed live manifest and '+hashes.length+' immutable live objects verified');
}else console.log('Prior live stable pointer matches history; exact normal web verified');
