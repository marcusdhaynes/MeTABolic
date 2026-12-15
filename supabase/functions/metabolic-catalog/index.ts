import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get('SUPABASE_DB_URL')!,{max:1,prepare:false,idle_timeout:15,connect_timeout:5});
const allowed=new Set(['https://marcusdhaynes.github.io','https://somniel.com','https://www.somniel.com','http://localhost:8080','http://127.0.0.1:8080','metabolic://app','capacitor://localhost','https://localhost','http://localhost']);
const cache=new Map<string,{until:number,data:unknown}>();
const agent='MeTABolic/2.0 (https://github.com/marcusdhaynes/MeTABolic)';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://marcusdhaynes.github.io','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'};
 const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed.has(origin))return json(403,{error:'Origin not allowed'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='GET')return json(405,{error:'GET only'});
 const u=new URL(req.url),kind=u.searchParams.get('kind'),q=(u.searchParams.get('q')||'').trim();
 const market=(u.searchParams.get('market')||'').trim(),page=Number(u.searchParams.get('page')||1);
 if(!q||q.length>100||!['off','fdc'].includes(kind||'')||market&&!/^[a-z][a-z-]{1,49}$/.test(market)||!Number.isInteger(page)||page<1||page>20)return json(400,{error:'Invalid catalog query'});
 const fdcKey=Deno.env.get('FDC_API_KEY');if(kind==='fdc'&&!fdcKey)return json(503,{error:'Live USDA branded search is not configured'});
 const category=(u.searchParams.get('category')||'').trim(),scope=(u.searchParams.get('scope')||'').trim(),tag=(u.searchParams.get('tag')||'').trim(),lc=(u.searchParams.get('lc')||'').trim();if(category&&!/^[a-z]{2,3}:[\p{L}\p{N}-]{1,150}$/u.test(category)||scope&&!['stores','brands'].includes(scope)||tag.length>100||/[|,]/.test(tag)||lc&&!/^[a-z]{2,3}$/.test(lc))return json(400,{error:'Invalid food filter'});
 const isCode=kind==='off'&&/^\d{8,14}$/.test(q),bucket=kind==='fdc'?'fdc_search':isCode?'barcode':'food_search';
 const key=JSON.stringify([kind,q.toLowerCase(),isCode?'':market,page,category,scope,tag,lc]);const now=Date.now(),hit=cache.get(key);if(hit&&hit.until>now)return json(200,hit.data);
 const perMinute=bucket==='food_search'?8:bucket==='barcode'?40:12,perDay=bucket==='food_search'?700:bucket==='barcode'?2500:1000;
 try{
  const rows=await db`insert into app_metabolic.catalog_quota as c(bucket,minute_window,minute_count,day_window,day_count) values (${bucket},date_trunc('minute',now()),1,(now() at time zone 'UTC')::date,1) on conflict(bucket) do update set minute_window=excluded.minute_window,minute_count=case when c.minute_window=excluded.minute_window then c.minute_count+1 else 1 end,day_window=excluded.day_window,day_count=case when c.day_window=excluded.day_window then c.day_count+1 else 1 end where (c.minute_window<>excluded.minute_window or c.minute_count<${perMinute}) and (c.day_window<>excluded.day_window or c.day_count<${perDay}) returning bucket`;
  if(!rows.length)return json(429,{error:'Public catalog quota reached. Use the bundled USDA catalog or retry later.'});
  if(kind==='fdc'){const endpoint=new URL('https://api.nal.usda.gov/fdc/v1/foods/search');endpoint.searchParams.set('api_key',fdcKey!);const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,pageSize:40,pageNumber:page}),signal:AbortSignal.timeout(10000)});if(!response.ok)return json(503,{error:'USDA source unavailable'});const data=await response.json();cache.set(key,{until:now+900000,data});if(cache.size>256)cache.delete(cache.keys().next().value!);return json(200,data)}
  let endpoint:URL;
  const fields='code,product_name,product_name_en,product_name_id,product_name_fa,product_name_fr,product_name_de,product_name_es,product_name_pt,product_name_ja,product_name_hi,product_name_ar,product_name_zh,product_name_ko,product_name_ru,product_name_tr,product_name_nl,product_name_sv,product_name_da,product_name_no,product_name_fi,product_name_pl,product_name_cs,product_name_sk,product_name_hu,product_name_ro,product_name_el,product_name_th,product_name_vi,product_name_ms,product_name_uk,product_name_he,product_name_bn,product_name_ur,product_name_ta,product_name_it,product_name_ca,nutriments,brands,brands_tags,stores,stores_tags,categories_tags,countries_tags,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutrition_data_per,quantity';
  if(isCode){endpoint=new URL('https://world.openfoodfacts.org/api/v2/product/'+q+'.json');endpoint.searchParams.set('fields',fields)}
  else if(category||q==='*'&&(scope||market)){endpoint=new URL('https://world.openfoodfacts.org/api/v2/search');for(const [k,v] of Object.entries({page_size:'40',page:String(page),fields}))endpoint.searchParams.set(k,v);if(category)endpoint.searchParams.set('categories_tags',category);if(market)endpoint.searchParams.set('countries_tags_en',market);if(scope&&tag)endpoint.searchParams.set(scope+'_tags',tag);if(lc)endpoint.searchParams.set('lc',lc)}
  else{endpoint=new URL('https://world.openfoodfacts.org/cgi/search.pl');for(const [k,v] of Object.entries({search_terms:q,search_simple:'1',action:'process',json:'1',page_size:'40',page:String(page),fields}))endpoint.searchParams.set(k,v);if(market){endpoint.searchParams.set('tagtype_0','countries');endpoint.searchParams.set('tag_contains_0','contains');endpoint.searchParams.set('tag_0','en:'+market)}if(scope&&tag){const i=market?'1':'0';endpoint.searchParams.set('tagtype_'+i,scope);endpoint.searchParams.set('tag_contains_'+i,'contains');endpoint.searchParams.set('tag_'+i,tag)}if(lc)endpoint.searchParams.set('lc',lc)}
  const response=await fetch(endpoint,{headers:{'User-Agent':agent,'Accept':'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return json(response.status===404?404:503,{error:'Source unavailable or product not found'});
  const data=await response.json();cache.set(key,{until:now+900000,data});if(cache.size>256)cache.delete(cache.keys().next().value!);
  return json(200,data);
 }catch{return json(503,{error:'Catalog service temporarily unavailable'})}
});