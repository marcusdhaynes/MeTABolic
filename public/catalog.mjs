import {normalize,fromOFF,fromFDC,positive} from './core.mjs';
import {CATALOG_URL,CATALOG_PUBLIC_KEY} from './catalog-config.mjs';
// A single worldwide search. Local composition data is indexed once; network
// providers are queried automatically after a brief pause; cached results are immediate.
export const FOOD_MARKETS=[['','Worldwide'],['indonesia','Indonesia'],['iran','Iran'],['united-states','United States'],['united-kingdom','United Kingdom'],['canada','Canada'],['australia','Australia'],['germany','Germany'],['france','France'],['india','India'],['brazil','Brazil'],['mexico','Mexico'],['japan','Japan']];
export function foodSearchText(v){return String(v??'').normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').replace(/[\u064B-\u065F\u0670]/g,'').normalize('NFC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)-(x.charCodeAt(0)>=0x6f0?0x6f0:0x660))).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim()}
export function foodIdentity(x){return x.barcode?'barcode:'+String(x.barcode).replace(/^0+(?=\d)/,''):x.id&&x.source?x.source+'|'+x.id:x.reference||[foodSearchText(x.name),foodSearchText(x.brand),x.source,x.basisUnit].join('|')}
export function foodInMarket(food,market=''){return !market||food.market===market||(Array.isArray(food.countries)&&food.countries.some(c=>c===market||c==='en:'+market))}
// Separate source identity from the display name without changing catalog records.
const restaurantNames=[
 ["McDonald's","McDonalds","McDonald","Mc Donalds","Mc Donald's"],["Burger King"],["Wendy's","Wendys"],["Taco Bell"],["KFC","Kentucky Fried Chicken"],["Pizza Hut"],["Domino's","Dominos","Domino's Pizza","Dominos Pizza"],["Subway"],["Chick-fil-A","Chick Fil A"],["Arby's","Arbys"],["Dairy Queen"],["Jack in the Box"],["Sonic Drive-In","Sonic"],["Popeyes","Popeye's"],["Chipotle Mexican Grill","Chipotle"],["Five Guys"],["In-N-Out Burger","In N Out","In-N-Out"],["Dunkin'","Dunkin Donuts","Dunkin' Donuts"],["Starbucks"],["Papa John's","Papa Johns"],["Little Caesars"],["Krispy Kreme"],["Panera Bread","Panera"],["Panda Express"],["White Castle"],["Carl's Jr.","Carls Jr"],["Hardee's","Hardees"],["Whataburger"],["Del Taco"],["Church's Chicken","Churchs Chicken"],["Tim Hortons"],["Jollibee"],["A&W","A & W"],["Denny's","Dennys"],["IHOP"],["Applebee's","Applebees"],["Olive Garden"],["Red Lobster"],["Waffle House"],["Texas Roadhouse"],["Outback Steakhouse"],["Cheesecake Factory","The Cheesecake Factory"],["Long John Silver's","Long John Silvers"],["Baskin-Robbins","Baskin Robbins"],["HokBen","Hoka Hoka Bento"],["Solaria"],["Richeese Factory"],["Es Teler 77"],["Bakmi GM"],["J.CO Donuts & Coffee","J.CO","JCO"]
];
const sourceNameKey=v=>foodSearchText(v).replace(/ /g,'');
const restaurantAliases=new Map(),restaurantVariants=new Map();
for(const [name,...variants] of restaurantNames){restaurantVariants.set(name,[name,...variants]);for(const label of [name,...variants])restaurantAliases.set(sourceNameKey(label),name)}
const canonicalRestaurant=name=>restaurantAliases.get(sourceNameKey(name))||String(name||'').trim();
const sourcePattern=name=>String(name||'').match(/[\p{L}\p{N}]+/gu)?.join("[\\s’'._-]*")||'';
const edgeSeparator='(?:\\s*[,;:|–—]\\s*|\\s+-\\s+|\\s+)';
const restaurantAlternation=[...restaurantVariants.values()].flat().sort((a,b)=>b.length-a.length).map(sourcePattern).join('|');
const restaurantPrefix=new RegExp('^('+restaurantAlternation+')'+edgeSeparator+'(?!style\\b|inspired\\b|copycat\\b)','iu'),restaurantSuffix=new RegExp(edgeSeparator+'('+restaurantAlternation+')$','iu');
const titleCache=new WeakMap();
function stripSourceName(title,label,parentheticalOnly=false){
 const pattern=sourcePattern(label);if(!pattern)return title;
 let result=title.replace(new RegExp('\\s*[（(]\\s*'+pattern+'\\s*[)）]','giu'),' ').replace(/\s{2,}/g,' ').trim();
 if(!parentheticalOnly){
  // Remove a source occupying its own comma/semicolon-delimited field, even
  // when the following field is a genuine preparation/size description.
  result=result.replace(new RegExp('([,;|])\\s*'+pattern+'\\s*([,;|])','giu'),'$1');
  const prefix=new RegExp('^'+pattern+edgeSeparator+'(?!style\\b|inspired\\b|copycat\\b)','iu'),suffix=new RegExp(edgeSeparator+pattern+'$','iu');
  const candidate=result.replace(prefix,'').trim().replace(suffix,'').trim();
  if(candidate&&!/^(?:style|inspired|copycat)(?:\b|[- ])/i.test(candidate))result=candidate;
 }
 result=result.replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g,'').trim();
 return /[\p{L}\p{N}]/u.test(result)?result:title;
}
export function foodSourceIdentity(food){
 if(!food||typeof food!=='object')return {name:'',restaurant:'',brand:'',stores:[],otherSource:''};
 const cached=titleCache.get(food);if(cached)return cached;
 let name=String(food.name||'').trim(),restaurant=canonicalRestaurant(food.restaurant),brand=String(food.brand||'').trim(),stores=Array.isArray(food.stores)?food.stores:[],otherSource=String(food.otherSource||food.retailer||'').trim();
 const original=name,usda=/^USDA\b/i.test(String(food.source||''));
 let explicitRestaurant=!!restaurant;
 for(const match of original.matchAll(/[（(]\s*(Restaurant|Store|Brand|Other Source|Distributor|Retailer)\s*:\s*([^()（）]+)[)）]/giu)){
  const type=match[1].toLowerCase(),value=match[2].trim();
  if(!value||value.length>100)continue;
  if(type==='restaurant'){if(restaurant&&sourceNameKey(restaurant)!==sourceNameKey(canonicalRestaurant(value)))continue;restaurant=canonicalRestaurant(value);explicitRestaurant=true}
  else if(type==='store'){stores=[...new Set([...stores,value])]}
  else if(type==='brand'){brand=[...new Set([...brand.split(',').map(v=>v.trim()).filter(Boolean),value])].join(', ')}
  else{if(otherSource&&sourceNameKey(otherSource)!==sourceNameKey(value))continue;otherSource=value}
  const cleaned=name.replace(match[0],' ').replace(/\s{2,}/g,' ').trim();if(cleaned)name=cleaned;
 }
 if(!restaurant&&!food.barcode&&food.kind!=='product'){
  for(const match of original.matchAll(/[（(]([^()（）]+)[)）]/gu)){const known=restaurantAliases.get(sourceNameKey(match[1]));if(known){restaurant=known;break}}
  if(!restaurant&&usda){const field=original.split(/[,;|]/).map(v=>restaurantAliases.get(sourceNameKey(v))).find(Boolean);const edge=name.match(restaurantPrefix)||name.match(restaurantSuffix);restaurant=field||(edge?restaurantAliases.get(sourceNameKey(edge[1])):'')||''}
 }
 const labels=[];
 if(restaurant){
  for(const label of restaurantVariants.get(restaurant)||[restaurant])labels.push([label,!explicitRestaurant&&!usda]);
  brand=brand.split(',').map(v=>v.trim()).filter(v=>v&&sourceNameKey(canonicalRestaurant(v))!==sourceNameKey(restaurant)).join(', ');
 }
 if(otherSource)labels.push([otherSource,false]);
 for(const label of [...stores,...brand.split(',').map(v=>v.trim()).filter(Boolean)])labels.push([label,false]);
 for(const [key,label] of FOOD_MARKETS)if(key&&foodInMarket(food,key))labels.push([label,true]);
 if(food.source)labels.push([food.source,true]);
 labels.sort((a,b)=>b[0].length-a[0].length);
 // Source labels can be consecutive, in any order. Repeat until no label
 // changes the title, while retaining at least one real food-name character.
 for(let pass=0;pass<=labels.length;pass++){const before=name;for(const [label,only] of labels)name=stripSourceName(name,label,only);if(name===before)break}
 const value={name:name||original,restaurant,brand,stores,otherSource};titleCache.set(food,value);return value;
}
export function foodDisplayName(food){return foodSourceIdentity(food).name||String(food?.name||'')}

const knownEnergy=x=>positive(x?.nutrients?.kcal)&&x.nutrients.kcal<=1000&&!!x.name;
export function buildFoodIndex(rows){return rows.filter(knownEnergy).map(x=>{const identity=foodSourceIdentity(x),name=foodSearchText(identity.name),aliases=[...new Set([x.name,...(x.aliases||[]),identity.restaurant,...(restaurantVariants.get(identity.restaurant)||[]),identity.otherSource,...identity.stores].filter(Boolean).map(foodSearchText))],brand=foodSearchText(identity.brand);const text=[name,brand,...aliases].join(' ');return {x,name,aliases,brand,text,tokens:new Set(text.split(' '))}})}
export function rankFoodIndex(index,query,market='',limit=40){
 const q=foodSearchText(query),words=q.split(' ').filter(Boolean),tag=foodCategory(q),translated=categoryAliases(tag),canonical=canonicalFoodQuery(q),canonicalWords=canonical.split(' ').filter(Boolean);if(!words.length)return query==='*'?index.filter(r=>foodInMarket(r.x,market)).slice(0,limit).map(r=>r.x):[];
 const ranked=[];for(const row of index){const {x,name,aliases,brand,text,tokens}=row;if(!foodInMarket(x,market))continue;const direct=words.every(w=>text.includes(w)),equivalent=canonicalWords.every(w=>text.includes(w))||translated.some(t=>t&&(' '+text+' ').includes(' '+t+' '))||!!tag&&(x.categories||[]).includes(tag),code=/^\d{8,14}$/.test(q)&&String(x.barcode||'').replace(/^0+(?=\d)/,'')===q.replace(/^0+(?=\d)/,'');if(!direct&&!equivalent&&!code)continue;
 const exact=name===q||aliases.includes(q)||name===canonical||aliases.includes(canonical),prefix=name.startsWith(q)||aliases.some(a=>a.startsWith(q))||name.startsWith(canonical);
 const country=market&&((x.market===market)||(x.countries||[]).includes('en:'+market));
 const score=(exact?180:prefix?105:text.includes(q)?55:0)+words.filter(w=>tokens.has(w)).length*12+(country?18:0)+(brand&&q.includes(brand)?10:0)+(x.estimated?-4:0)-Math.min(15,name.length/20);
 ranked.push({x,score})}
 ranked.sort((a,b)=>b.score-a.score||a.x.name.localeCompare(b.x.name));return ranked.slice(0,limit).map(r=>r.x)
}
export function combineFoods(groups,query,market='',limit=70){const seen=new Map();for(const x of groups.flat()){if(!knownEnergy(x)||!foodInMarket(x,market))continue;const id=foodIdentity(x);if(!seen.has(id))seen.set(id,x)}const rows=[...seen.values()],ranked=rankFoodIndex(buildFoodIndex(rows),query,market,limit);return ranked}
// Cross-language category aliases retain original product names and country filters.
const fallbackCategories=[
 ['en:pizzas','pizza','pizzas','پیتزا','پیتزاها','بيتزا','بيتزات','ピザ','披萨','比萨','피자','пицца','पिज़्ज़ा','พิซซ่า','piza'],
 ['en:chickens','chicken','ayam','مرغ','دجاج','poulet','huhn','pollo','frango','鶏肉','鸡肉','курица'],
 ['en:potatoes','potato','potatoes','kentang','سیب زمینی','بطاطس','pomme de terre','kartoffel','patata','じゃがいも','土豆'],
 ['en:milks','milk','susu','شیر','حليب','lait','milch','leche','leite','牛乳','牛奶','молоко','दूध','우유','süt','melk','mjölk','mleko','γάλα','นม','sữa'],
 ['en:rice','rice','beras','برنج','أرز','riz','reis','arroz','米','大米','рис','चावल','쌀','pirinç','ris','ryż','ข้าว','gạo'],
 ['en:noodles','noodles','mi','mie','نودل','nouilles','nudeln','fideos','macarrão','麺','面条','лапша','नूडल्स','국수'],
 ['en:instant-noodles','instant noodles','mi instan','mie instan','نودل فوری','نودلز فورية','nouilles instantanées','instantnudeln','fideos instantáneos','macarrão instantâneo','インスタント麺','方便面','лапша быстрого приготовления'],
 ['en:chocolates','chocolate','cokelat','coklat','شکلات','شوكولاتة','chocolat','schokolade','チョコレート','巧克力','шоколад','चॉकलेट','초콜릿','çikolata'],
 ['en:yogurts','yogurt','yoghurt','yogur','ماست','زبادي','yaourt','joghurt','iogurte','ヨーグルト','酸奶','йогурт','दही','요구르트'],
 ['en:coffee','coffee','kopi','قهوه','قهوة','café','kaffee','コーヒー','咖啡','кофе','कॉफी','커피'],
 ['en:teas','tea','teh','چای','شاي','thé','tee','té','chá','茶','чай','चाय','차'],
 ['en:cheeses','cheese','keju','پنیر','جبن','fromage','käse','queso','queijo','チーズ','奶酪','сыр','पनीर'],
 ['en:biscuits','biscuits','cookies','biskuit','بیسکویت','بسكويت','kekse','galletas','bolachas','ビスケット','饼干','печенье'],
 ['en:orange-juices','orange juice','jus jeruk','آب پرتقال','عصير البرتقال','jus d orange','orangensaft','jugo de naranja','suco de laranja','オレンジジュース','橙汁'],
 ['en:eggs','eggs','egg','telur','تخم مرغ','بيض','œufs','eier','huevos','ovos','卵','鸡蛋','яйца','अंडे'],
 ['en:breads','bread','roti','نان','خبز','pain','brot','pan','pão','パン','面包','хлеб','रोटी','빵']
];
const categories=new Map(),categoryTerms=new Map(),priorityCategories=new Map(),canonicalTerms=new Map();
function addCategory(tag,terms){if(!/^[a-z]{2,3}:[\p{L}\p{N}-]+$/u.test(tag))return;const words=[...new Set(terms.map(foodSearchText).filter(Boolean))];categoryTerms.set(tag,[...new Set([...(categoryTerms.get(tag)||[]),...words])]);for(const word of words){if(!categories.has(word))categories.set(word,tag);else if(categories.get(word)!==tag)categories.set(word,null)}}
for(const [tag,...words] of fallbackCategories){addCategory(tag,words);canonicalTerms.set(tag,foodSearchText(words[0]));for(const w of words)priorityCategories.set(foodSearchText(w),tag)}
export function foodCategory(query){const q=foodSearchText(query);return priorityCategories.get(q)||categories.get(q)||''}
export function canonicalFoodQuery(query){const q=foodSearchText(query),tag=foodCategory(q);if(tag)return canonicalTerms.get(tag)||tag.replace(/^[a-z]+:/,'').replace(/-/g,' ');return q.split(' ').map(w=>{const t=priorityCategories.get(w)||categories.get(w);return t?(canonicalTerms.get(t)||t.replace(/^[a-z]+:/,'').replace(/-/g,' ')):w}).join(' ')}
export function categoryAliases(tag){return categoryTerms.get(tag)||[]}
export function loadFoodTaxonomy(rows){for(const row of Array.isArray(rows)?rows:[])if(Array.isArray(row)&&row.length>1)addCategory(row[0],row.slice(1).filter(x=>typeof x==='string'))}
export const FOOD_FAVORITE_TYPES=['market','other','store','restaurant','brand'];
export function foodFavoriteId(type,name,market=''){return [type,foodSearchText(name),market].join('|')}
export function cleanFoodFavorites(values){const out=new Map();for(const x of Array.isArray(values)?values:[]){if(!x||!FOOD_FAVORITE_TYPES.includes(x.type)||typeof x.name!=='string'||!x.name.trim()||x.name.length>100)continue;const market=FOOD_MARKETS.some(([k])=>k===x.market)?x.market:'';if(x.type==='market'&&!market)continue;const name=x.type==='restaurant'?canonicalRestaurant(x.name):x.name.trim(),id=foodFavoriteId(x.type,name,market);const tag=typeof x.tag==='string'&&/^[\p{L}\p{N}:-]{1,100}$/u.test(x.tag)?x.tag:'';out.set(id,{id,type:x.type,name,market,tag})}return [...out.values()].slice(0,200)}
export function favoriteMatches(food,fav){if(!fav)return true;const identity=foodSourceIdentity(food),n=foodSearchText(fav.name),eq=v=>foodSearchText(v)===n,tagEq=v=>fav.tag&&String(v)===fav.tag;
 if(fav.type==='market')return food.market===fav.market||(food.countries||[]).includes('en:'+fav.market);
 if(fav.type==='store')return identity.stores.some(eq)||(food.storeTags||[]).some(tagEq);
 if(fav.type==='brand')return identity.brand.split(',').some(eq)||(!identity.restaurant&&(food.brandTags||[]).some(tagEq));
 if(fav.type==='restaurant'){if(identity.restaurant)return sourceNameKey(identity.restaurant)===sourceNameKey(canonicalRestaurant(fav.name));return !food.barcode&&(' '+foodSearchText(food.name)+' ').includes(' '+n+' ')}
 return [identity.otherSource,food.source].filter(Boolean).some(eq);
}
// Source chips use genuine metadata, never infer a restaurant or a sales market.
export function foodResultSources(food,market=''){
 const identity=foodSourceIdentity(food),rows=[],markets=FOOD_MARKETS.filter(([key])=>key&&foodInMarket(food,key)),scope=markets.length===1?markets[0][0]:'',add=(type,name,tag='')=>{if(typeof name==='string'&&name.trim())rows.push({type,name:name.trim(),market:scope,tag})};
 for(const [key,name] of markets)rows.push({type:'market',name,market:key});
 const other=identity.otherSource;
 if(typeof other==='string'&&other.trim())add('other',other);
 for(const name of identity.stores)add('store',name,food.storeTags?.length===1?food.storeTags[0]:'');
 if(identity.restaurant)add('restaurant',identity.restaurant);
 for(const name of identity.brand.split(','))add('brand',name,food.brandTags?.length===1?food.brandTags[0]:'');
 const ordered=cleanFoodFavorites(rows),seen=new Set();
 const unique=ordered.filter(x=>{const key=foodSearchText(x.name);if(seen.has(key))return false;seen.add(key);return true});
 // The database attribution can itself be favorited as Other Source, but is shown once on the bottom line.
 if(typeof food.source==='string'&&food.source.trim()&&!seen.has(foodSearchText(food.source))){const [entry]=cleanFoodFavorites([{type:'other',name:food.source,market:scope}]);if(entry)unique.push(entry)}
 return unique;
}
export function foodSourceLayout(food,market=''){const sources=foodResultSources(food,market),key=foodSearchText(food.source),dataSource=sources.find(x=>x.type==='other'&&foodSearchText(x.name)===key&&key!==foodSearchText(food.otherSource||food.retailer))||null;return {name:foodDisplayName(food),chips:sources.filter(x=>x!==dataSource),dataSource,attribution:sources.some(x=>foodSearchText(x.name)===key)?'':food.source||''}}
let pending;export function warmFoodCatalog(){if(!pending)pending=fetch(new URL('./catalog.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Local food catalog not installed');return r.json()}).then(d=>{loadFoodTaxonomy(d.taxonomy);return buildFoodIndex(d.items)}).catch(e=>{pending=null;throw e});return pending}
export async function searchUSDA(query,market='',favorite=null){const index=await warmFoodCatalog();return rankFoodIndex(favorite?index.filter(r=>favoriteMatches(r.x,favorite)):index,query,market,40).map(x=>({...x,nutrients:normalize(x.nutrients)}))}
export async function catalogRequest(kind,q,market='',page=1,filter={}){const u=new URL(CATALOG_URL);u.searchParams.set('kind',kind);u.searchParams.set('q',q);if(market)u.searchParams.set('market',market);if(page>1)u.searchParams.set('page',String(page));for(const key of ['category','scope','tag','lc'])if(filter[key])u.searchParams.set(key,filter[key]);const r=await fetch(u,{headers:{apikey:CATALOG_PUBLIC_KEY,Authorization:'Bearer '+CATALOG_PUBLIC_KEY},credentials:'omit',signal:AbortSignal.timeout(18000)});const d=await r.json().catch(()=>({}));if(!r.ok){const error=new Error(d.error||'Catalog service unavailable');error.status=r.status;error.retryAfter=Number(r.headers?.get?.('retry-after'))||0;throw error}return d}
const cached=new Map(),inflight=new Map(),recentProducts=new Map();let last=0;
export function cachedFoodSearch(query,market='',favorite=null){return rankFoodIndex(buildFoodIndex([...recentProducts.values()].filter(x=>!favorite||favoriteMatches(x,favorite))),query,market,70)}
export function foodRemoteWait(){return Math.max(0,8000-(Date.now()-last))}
export async function searchOFF(query,market='',page=1,favorite=null){
 const q=String(query).trim(),barcode=/^\d{8,14}$/.test(q),category=barcode?'':foodCategory(q),scope=barcode?'':favorite?.type==='store'?'stores':favorite?.type==='brand'?'brands':'',tag=scope?(favorite.tag||favorite.name):'',lc=({indonesia:'id',iran:'fa',germany:'de',france:'fr',india:'hi',brazil:'pt',mexico:'es',japan:'ja'})[market]||'',key=JSON.stringify([category||canonicalFoodQuery(q)||q,market,page,category,scope,tag,favorite?.id||'']);const hit=cached.get(key);if(hit&&hit.until>Date.now())return hit.items;if(inflight.has(key))return inflight.get(key);
 if(!barcode&&foodRemoteWait()>0)throw Error('Product search is temporarily rate limited.');if(!barcode)last=Date.now();
 const task=catalogRequest('off',category||barcode||q==='*'?q:canonicalFoodQuery(q)||q,market,page,{category,scope,tag,lc}).catch(e=>{if(hit?.items?.length)return {cachedItems:hit.items};throw e}).then(d=>{if(d.cachedItems)return d.cachedItems;const items=(d.product?[d.product]:d.products||[]).filter(p=>p.code&&Object.entries(p).some(([k,v])=>/^product_name(?:_[a-z]{2,3})?$/.test(k)&&typeof v==='string'&&v.trim())).map(p=>{
 const names=Object.entries(p).filter(([k,v])=>/^product_name(?:_[a-z]{2,3})?$/.test(k)&&typeof v==='string'&&v.trim()).map(([,v])=>v);
 const preferred=lc?p['product_name_'+lc]:null;
 return {...fromOFF({...p,product_name:preferred||names[0]}),barcode:String(p.code),aliases:[...new Set(names)],brand:p.brands||'',countries:p.countries_tags||[],stores:String(p.stores||'').split(',').map(x=>x.trim()).filter(Boolean),storeTags:p.stores_tags||[],brandTags:p.brands_tags||[],categories:p.categories_tags||[],kind:'product'}
 }).filter(knownEnergy).filter(x=>foodInMarket(x,market)).filter(x=>!favorite||favoriteMatches(x,favorite));for(const x of items){recentProducts.set(foodIdentity(x),x);if(recentProducts.size>1600)recentProducts.delete(recentProducts.keys().next().value)}cached.set(key,{until:Date.now()+900000,items});if(cached.size>96)cached.delete(cached.keys().next().value);return items}).finally(()=>inflight.delete(key));inflight.set(key,task);return task
}
export async function searchFDC(query){const d=await catalogRequest('fdc',query);return (d.foods||[]).map(p=>({...fromFDC(p),brand:p.brandName||p.brandOwner||'',barcode:p.gtinUpc||'',kind:/branded/i.test(p.dataType||'')?'product':'food'})).filter(knownEnergy)}

const priorityProductIndexes=new Map(),priorityMarkets=['iran','indonesia'];
const marketSnapshotBase='https://raw.githubusercontent.com/marcusdhaynes/MeTABolic/market-catalogs/';
export function warmMarketProducts(market){
 if(!priorityMarkets.includes(market))return Promise.resolve([]);
 if(priorityProductIndexes.has(market))return priorityProductIndexes.get(market);
 const url=marketSnapshotBase+market+'.json';
 const pending=(async()=>{let storage=null,saved=null;try{if(typeof caches!=='undefined'){storage=await caches.open('metabolic-off-market-snapshots-v1');saved=await storage.match(url)}}catch{}
  const parse=async res=>{if(!res.ok)throw Error('Snapshot unavailable');const d=await res.json();if(d.market!==market||!Array.isArray(d.items)||d.items.length!==d.count||!d.count)throw Error('Invalid market snapshot');return buildFoodIndex(d.items.filter(x=>foodInMarket(x,market)))};
  if(saved){try{const index=await parse(saved.clone());if(index.length)return index}catch{}}
  const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(15000)});const index=await parse(response.clone());if(storage)try{await storage.put(url,response)}catch{}return index;
 })().catch(()=>{priorityProductIndexes.delete(market);return []});
 priorityProductIndexes.set(market,pending);return pending;
}
export async function searchMarketProducts(query,market='',favorite=null){
 const selected=market?[market]:priorityMarkets;
 const indexes=await Promise.all(selected.map(warmMarketProducts));
 return combineFoods(indexes.map(index=>rankFoodIndex(favorite?index.filter(r=>favoriteMatches(r.x,favorite)):index,query,market,70)),query,market,70)
}

let exercisePending;export async function loadExerciseCatalog(){if(!exercisePending)exercisePending=fetch(new URL('./exercises.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Exercise catalog unavailable');return r.json()}).catch(e=>{exercisePending=null;throw e});return exercisePending}
export async function searchExercises(q){const d=await loadExerciseCatalog();const words=q.toLowerCase().trim().split(/\s+/).filter(Boolean);return d.items.filter(e=>words.every(w=>[e.name,e.category,e.equipment,...(e.primaryMuscles||[]),...(e.secondaryMuscles||[])].join(' ').toLowerCase().includes(w))).sort((a,b)=>Number(b.name.toLowerCase().includes(q.toLowerCase()))-Number(a.name.toLowerCase().includes(q.toLowerCase()))||a.name.localeCompare(b.name)).slice(0,40).map(e=>({...e,source:d.source,license:d.license,reference:'https://github.com/yuhonas/free-exercise-db'}))}
