import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get('SUPABASE_DB_URL')!,{max:1,prepare:false,idle_timeout:15,connect_timeout:5});
const allowed=new Set(['https://marcusdhaynes.github.io','http://localhost:8080','http://127.0.0.1:8080','metabolic://app','capacitor://localhost','https://localhost','http://localhost']);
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
 if(!q||q.length>100||kind!=='off')return json(400,{error:'Invalid catalog query'});
 const isCode=kind==='off'&&/^\d{8,14}$/.test(q),bucket=isCode?'barcode':'food_search';
 const key=kind+':'+q.toLowerCase();const now=Date.now(),hit=cache.get(key);if(hit&&hit.until>now)return json(200,hit.data);
 const perMinute=bucket==='food_search'?8:bucket==='barcode'?40:20,perDay=bucket==='food_search'?700:bucket==='barcode'?2500:1000;
 try{
  const rows=await db`insert into app_metabolic.catalog_quota as c(bucket,minute_window,minute_count,day_window,day_count) values (${bucket},date_trunc('minute',now()),1,(now() at time zone 'UTC')::date,1) on conflict(bucket) do update set minute_window=excluded.minute_window,minute_count=case when c.minute_window=excluded.minute_window then c.minute_count+1 else 1 end,day_window=excluded.day_window,day_count=case when c.day_window=excluded.day_window then c.day_count+1 else 1 end where (c.minute_window<>excluded.minute_window or c.minute_count<${perMinute}) and (c.day_window<>excluded.day_window or c.day_count<${perDay}) returning bucket`;
  if(!rows.length)return json(429,{error:'Public catalog quota reached. Use the bundled USDA catalog or retry later.'});
  let endpoint:URL;
  if(isCode){endpoint=new URL('https://world.openfoodfacts.org/api/v2/product/'+q+'.json');endpoint.searchParams.set('fields','code,product_name,product_name_en,nutriments,brands,countries_tags,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutrition_data_per,quantity')}
  else{endpoint=new URL('https://world.openfoodfacts.org/cgi/search.pl');for(const [k,v] of Object.entries({search_terms:q,search_simple:'1',action:'process',json:'1',page_size:'20',fields:'code,product_name,product_name_en,nutriments,brands,countries_tags,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutrition_data_per,quantity'}))endpoint.searchParams.set(k,v)}
  const response=await fetch(endpoint,{headers:{'User-Agent':agent,'Accept':'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return json(response.status===404?404:503,{error:'Source unavailable or product not found'});
  const data=await response.json();cache.set(key,{until:now+300000,data});if(cache.size>100)cache.delete(cache.keys().next().value!);
  return json(200,data);
 }catch{return json(503,{error:'Catalog service temporarily unavailable'})}
});