"""Build country-tagged OFF snapshots from the official bulk parquet, not the live API.
Only records with a known energy value and explicit sales-country tags are retained.
Priority snapshot files are separate ODbL datasets; full bulk exports stay server-side.
"""
import argparse,datetime,json,math,pathlib,re,sys
MARKETS=['iran','indonesia','united-states','united-kingdom','canada','australia','germany','france','india','brazil','mexico','japan']
URL='https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet'
ATTR='Open Food Facts contributors — Open Database License (ODbL 1.0), https://world.openfoodfacts.org/'
NUT={'energy-kcal':('kcal',1),'proteins':('protein',1),'fat':('fat',1),'carbohydrates':('carbs',1),'fiber':('fiber',1),'sugars':('sugar',1),'saturated-fat':('saturatedFat',1),'sodium':('sodium',1000),'calcium':('calcium',1000),'iron':('iron',1000),'magnesium':('magnesium',1000),'potassium':('potassium',1000),'zinc':('zinc',1000),'vitamin-c':('vitaminC',1000),'vitamin-d':('vitaminD',1000000),'vitamin-b12':('vitaminB12',1000000),'folates':('folate',1000000)}
def numeric(v):
 try:
  n=float(v)
  return n if math.isfinite(n) and n>=0 else None
 except (ValueError,TypeError):return None
def strings(x):
 if isinstance(x,str):return [t.strip() for t in x.split(',') if t.strip()]
 if isinstance(x,list):return [str(t).strip() for t in x if isinstance(t,str) and t.strip()]
 return []
def unit(v):
 return {'g':'g','ml':'mL','milliliter':'mL','millilitre':'mL','gram':'g'}.get(str(v or '').lower())
def canonical(row):
 code=str(row.get('code') or '').strip()
 if not re.fullmatch(r'\d{8,14}',code):return None
 countries=strings(row.get('countries_tags'))
 if not any('en:'+m in countries for m in MARKETS):return None
 names={}
 raw=row.get('product_name')
 if isinstance(raw,str) and raw.strip():names['main']=raw.strip()
 elif isinstance(raw,list):
  for x in raw:
   if isinstance(x,dict) and isinstance(x.get('text'),str) and x['text'].strip():names[str(x.get('lang') or 'main')]=x['text'].strip()
 if not names:return None
 n={};kj=None
 for v in row.get('nutriments') or []:
  if not isinstance(v,dict):continue
  k=v.get('name');value=numeric(v.get('100g'))
  if value is None:continue
  if k in ('energy','energy-kj'):kj=value
  if k in NUT:
   field,factor=NUT[k];n[field]=round(value*factor,6)
 if 'kcal' not in n and kj is not None:n['kcal']=round(kj/4.184,6)
 if 'kcal' not in n or n['kcal']>1000 or any(n.get(k,0)>100 for k in ('protein','fat','carbs','fiber','sugar')):return None
 if n['kcal']==0 and sum(n.get(k,0) for k in ('protein','fat','carbs'))>1:return None
 pack_unit=unit(row.get('product_quantity_unit'));serving_unit=unit(row.get('serving_quantity_unit'))
 basis=pack_unit or serving_unit or 'g';portions=[]
 serving=numeric(row.get('serving_quantity'));pack=numeric(row.get('product_quantity'))
 if serving and serving_unit==basis:portions.append({'label':str(row.get('serving_size') or 'Label Serving'),'amount':serving,'unit':basis,'kind':'label'})
 if pack and pack_unit==basis and pack!=serving:portions.append({'label':'1 Package','amount':pack,'unit':basis,'kind':'package'})
 return {'id':code,'barcode':code,'name':names.get('main') or names.get('en') or next(iter(names.values())),'aliases':list(dict.fromkeys(names.values())),'localizedNames':names,'source':'Open Food Facts','reference':'https://world.openfoodfacts.org/product/'+code,'brand':','.join(strings(row.get('brands'))),'brandTags':strings(row.get('brands_tags')),'countries':countries,'categories':strings(row.get('categories_tags')),'stores':strings(row.get('stores')),'storeTags':strings(row.get('stores_tags')),'kind':'product','nutrients':n,'basisUnit':basis,'portions':portions}
def export(source,output,markets,bulk=False):
 import duckdb
 db=duckdb.connect()
 if source.startswith('https://'):db.execute('INSTALL httpfs');db.execute('LOAD httpfs');db.execute("SET http_timeout=120000")
 fields={r[0] for r in db.execute('DESCRIBE SELECT * FROM read_parquet(?)',[source]).fetchall()}
 required={'code','product_name','countries_tags','nutriments'}
 if not required<=fields:raise ValueError('OFF parquet schema changed: '+str(required-fields))
 optional=['brands','brands_tags','categories_tags','stores','stores_tags','product_quantity','product_quantity_unit','serving_quantity','serving_quantity_unit','serving_size']
 columns=sorted(required)+optional
 projection=','.join('"'+x+'"' if x in fields else 'NULL AS "'+x+'"' for x in columns)
 cursor=db.execute('SELECT '+projection+' FROM read_parquet(?) WHERE list_has_any(countries_tags, ?)',[source,['en:'+x for x in markets]])
 output=pathlib.Path(output);output.mkdir(parents=True,exist_ok=True)
 counts={m:0 for m in markets};seen=set();priority={m:[] for m in markets if m in ('iran','indonesia')}
 out= open(output/'products.jsonl','w',encoding='utf-8') if bulk else None
 try:
  while True:
   batch=cursor.fetchmany(2048)
   if not batch:break
   for values in batch:
    x=canonical(dict(zip(columns,values)))
    if not x or x['barcode'] in seen:continue
    seen.add(x['barcode'])
    for m in markets:
     if 'en:'+m not in x['countries']:continue
     counts[m]+=1
     if m in priority:priority[m].append(x)
    if out:out.write(json.dumps(x,ensure_ascii=False,separators=(',',':'))+'\n')
 finally:
  if out:out.close()
  db.close()
 for m,rows in priority.items():
  if not rows:raise ValueError('No usable OFF products for '+m+'; refusing to overwrite prior snapshot')
  rows.sort(key=lambda x:x['barcode'])
  (output/(m+'.json')).write_text(json.dumps({'market':m,'attribution':ATTR,'license':'ODbL-1.0','count':len(rows),'items':rows},ensure_ascii=False,separators=(',',':')),encoding='utf-8')
 metadata={'generatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':URL,'license':'ODbL-1.0','attribution':ATTR,'counts':counts,'distinctBarcodes':len(seen)}
 (output/'manifest.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
 print(json.dumps(metadata,indent=2))
 return metadata
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source',default=URL);p.add_argument('--output',required=True);p.add_argument('--all',action='store_true');a=p.parse_args()
 export(a.source,a.output,MARKETS if a.all else MARKETS[:2],a.all)
