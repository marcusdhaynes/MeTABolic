import {normalize,fromOFF,fromFDC,positive} from './core.mjs';
import {CATALOG_URL,CATALOG_PUBLIC_KEY} from './catalog-config.mjs';
// A single worldwide search. Local composition data is indexed once; network
// providers are queried on submission, never on every keystroke.
export const FOOD_MARKETS=[['','Worldwide'],['indonesia','Indonesia'],['iran','Iran'],['united-states','United States'],['united-kingdom','United Kingdom'],['canada','Canada'],['australia','Australia'],['germany','Germany'],['france','France'],['india','India'],['brazil','Brazil'],['mexico','Mexico'],['japan','Japan']];
export function foodSearchText(v){return String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)-(x.charCodeAt(0)>=0x6f0?0x6f0:0x660))).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
export function foodIdentity(x){return x.barcode?'barcode:'+String(x.barcode).replace(/^0+(?=\d)/,''):x.id&&x.source?x.source+'|'+x.id:x.reference||[foodSearchText(x.name),foodSearchText(x.brand),x.source,x.basisUnit].join('|')}
const knownEnergy=x=>positive(x?.nutrients?.kcal)&&x.nutrients.kcal<=1000&&!!x.name;
export function buildFoodIndex(rows){return rows.filter(knownEnergy).map(x=>{const name=foodSearchText(x.name),aliases=(x.aliases||[]).map(foodSearchText),brand=foodSearchText(x.brand);return {x,name,aliases,brand,text:[name,brand,...aliases].join(' '),tokens:new Set([name,brand,...aliases].join(' ').split(' '))}})}
export function rankFoodIndex(index,query,market='',limit=40){
 const q=foodSearchText(query),words=q.split(' ').filter(Boolean);if(!words.length)return [];
 const ranked=[];for(const row of index){const {x,name,aliases,brand,text,tokens}=row;if(!words.every(w=>text.includes(w)))continue;
 const exact=name===q||aliases.includes(q),prefix=name.startsWith(q)||aliases.some(a=>a.startsWith(q));
 const country=market&&((x.market===market)||(x.countries||[]).includes('en:'+market));
 const score=(exact?180:prefix?105:text.includes(q)?55:0)+words.filter(w=>tokens.has(w)).length*12+(country?18:0)+(brand&&q.includes(brand)?10:0)+(x.estimated?-4:0)-Math.min(15,name.length/20);
 ranked.push({x,score})}
 ranked.sort((a,b)=>b.score-a.score||a.x.name.localeCompare(b.x.name));return ranked.slice(0,limit).map(r=>r.x)
}
export function combineFoods(groups,query,market='',limit=70){const seen=new Map();for(const x of groups.flat()){if(!knownEnergy(x))continue;const id=foodIdentity(x);if(!seen.has(id))seen.set(id,x)}const rows=[...seen.values()],ranked=rankFoodIndex(buildFoodIndex(rows),query,market,limit);const keys=new Set(ranked.map(foodIdentity));return [...ranked,...rows.filter(x=>!keys.has(foodIdentity(x)))].slice(0,limit)}
let pending;export function warmFoodCatalog(){if(!pending)pending=fetch(new URL('./catalog.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Local food catalog not installed');return r.json()}).then(d=>buildFoodIndex(d.items)).catch(e=>{pending=null;throw e});return pending}
export async function searchUSDA(query,market=''){return rankFoodIndex(await warmFoodCatalog(),query,market,40).map(x=>({...x,nutrients:normalize(x.nutrients)}))}
export async function catalogRequest(kind,q,market='',page=1){const u=new URL(CATALOG_URL);u.searchParams.set('kind',kind);u.searchParams.set('q',q);if(market)u.searchParams.set('market',market);if(page>1)u.searchParams.set('page',String(page));const r=await fetch(u,{headers:{apikey:CATALOG_PUBLIC_KEY,Authorization:'Bearer '+CATALOG_PUBLIC_KEY},credentials:'omit',signal:AbortSignal.timeout(18000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Catalog service unavailable');return d}
const cached=new Map(),inflight=new Map();let last=0;
export async function searchOFF(query,market='',page=1){
 const q=String(query).trim(),barcode=/^\d{8,14}$/.test(q),key=JSON.stringify([foodSearchText(q),barcode?'':market,page]);const hit=cached.get(key);if(hit&&hit.until>Date.now())return hit.items;if(inflight.has(key))return inflight.get(key);
 if(!barcode&&Date.now()-last<6000)throw Error('Product search is rate limited. Local results remain available; retry in a few seconds.');if(!barcode)last=Date.now();
 const task=catalogRequest('off',q,barcode?'':market,page).then(d=>{const items=(d.product?[d.product]:d.products||[]).filter(p=>p.code&&(p.product_name||p.product_name_en||p.product_name_id||p.product_name_fa)).map(p=>{
 const names=[p.product_name,p.product_name_en,p.product_name_id,p.product_name_fa,p.product_name_fr,p.product_name_de,p.product_name_es,p.product_name_pt,p.product_name_ja,p.product_name_hi].filter(Boolean);
 const preferred=market==='iran'?p.product_name_fa:market==='indonesia'?p.product_name_id:null;
 return {...fromOFF({...p,product_name:preferred||names[0]}),barcode:String(p.code),aliases:[...new Set(names)],brand:p.brands||'',countries:p.countries_tags||[],kind:'product'}
 }).filter(knownEnergy);cached.set(key,{until:Date.now()+900000,items});if(cached.size>96)cached.delete(cached.keys().next().value);return items}).finally(()=>inflight.delete(key));inflight.set(key,task);return task
}
export async function searchFDC(query){const d=await catalogRequest('fdc',query);return (d.foods||[]).map(p=>({...fromFDC(p),brand:p.brandName||p.brandOwner||'',barcode:p.gtinUpc||'',kind:/branded/i.test(p.dataType||'')?'product':'food'})).filter(knownEnergy)}
let exercisePending;export async function loadExerciseCatalog(){if(!exercisePending)exercisePending=fetch(new URL('./exercises.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Exercise catalog unavailable');return r.json()}).catch(e=>{exercisePending=null;throw e});return exercisePending}
export async function searchExercises(q){const d=await loadExerciseCatalog();const words=q.toLowerCase().trim().split(/\s+/).filter(Boolean);return d.items.filter(e=>words.every(w=>[e.name,e.category,e.equipment,...(e.primaryMuscles||[]),...(e.secondaryMuscles||[])].join(' ').toLowerCase().includes(w))).sort((a,b)=>Number(b.name.toLowerCase().includes(q.toLowerCase()))-Number(a.name.toLowerCase().includes(q.toLowerCase()))||a.name.localeCompare(b.name)).slice(0,40).map(e=>({...e,source:d.source,license:d.license,reference:'https://github.com/yuhonas/free-exercise-db'}))}
