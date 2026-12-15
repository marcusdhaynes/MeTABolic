#!/usr/bin/env python3
"""Build a disk-backed, searchable food index from downloaded, authorized exports.

The full index is intentionally NOT shipped inside the mobile application.
Source records remain attributable, and coverage counts deduplicate GTINs.
Build on a dedicated host with sufficient storage; never point at the live DB.
"""
import argparse,csv,gzip,io,json,math,pathlib,re,sqlite3,sys,unicodedata,zipfile
csv.field_size_limit(16*1024*1024)
NUTRIENTS={1008:'kcal',1003:'protein',1005:'carbs',1004:'fat',1079:'fiber',2000:'sugar',1258:'saturatedFat',1093:'sodium',1087:'calcium',1089:'iron',1090:'magnesium',1092:'potassium',1095:'zinc',1162:'vitaminC',1114:'vitaminD',1178:'vitaminB12',1177:'folate',1235:'addedSugar'}
TRANS=str.maketrans('يىك۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','ییک01234567890123456789')
def norm(s):
 s=''.join(c for c in unicodedata.normalize('NFKD',str(s or '').translate(TRANS)) if not unicodedata.category(c).startswith('M')).lower()
 return ' '.join(''.join(c if c.isalnum() else ' ' for c in s).split())
def number(v):
 try:
  n=float(v)
  return n if math.isfinite(n) and n>=0 else None
 except (ValueError,TypeError):return None
def barcode(v):
 s=str(v or '').strip()
 return s.lstrip('0') or '0' if re.fullmatch(r'\d{8,14}',s) else ''
def rows(path):
 op=gzip.open if str(path).endswith('.gz') else open
 with op(path,'rt',encoding='utf-8-sig',newline='') as f:
  yield from csv.DictReader(f,delimiter='\t')
def ziprows(z,name):
 matches=[x for x in z.namelist() if pathlib.PurePosixPath(x).name==name]
 if len(matches)!=1:raise ValueError('Expected one '+name+' table')
 with z.open(matches[0]) as raw,io.TextIOWrapper(raw,encoding='utf-8-sig',newline='') as f:
  yield from csv.DictReader(f)
def off_products(path):
 fields={'energy-kcal_100g':'kcal','proteins_100g':'protein','carbohydrates_100g':'carbs','fat_100g':'fat','fiber_100g':'fiber','sugars_100g':'sugar','saturated-fat_100g':'saturatedFat'}
 for r in rows(path):
  code=str(r.get('code') or '').strip();name=r.get('product_name') or ''
  if not barcode(code) or not name:continue
  # OFF explicitly exports its values on a 100 g / 100 mL basis. When volume
  # is declared, preserve it; do not invent a density conversion.
  unit=str(r.get('serving_quantity_unit') or '').lower()
  basis='mL' if unit in ('ml','milliliter','millilitre') else 'g'
  n={k:number(r.get(field)) for field,k in fields.items()}
  if n['kcal'] is None:
   kj=number(r.get('energy-kj_100g') or r.get('energy_100g'));n['kcal']=kj/4.184 if kj is not None else None
  for source,target in [('sodium','sodium'),('calcium','calcium'),('iron','iron'),('magnesium','magnesium'),('potassium','potassium'),('zinc','zinc'),('vitamin-c','vitaminC')]:
   v=number(r.get(source+'_100g'))
   if v is not None:n[target]=v*1000
  for source,target in [('vitamin-d','vitaminD'),('vitamin-b12','vitaminB12')]:
   v=number(r.get(source+'_100g'))
   if v is not None:n[target]=v*1e6
  serving=number(r.get('serving_quantity'));portions=[]
  if serving and unit in ('g','ml','gram','milliliter','millilitre'):portions=[{'label':r.get('serving_size') or 'Label serving','amount':serving,'unit':basis,'kind':'label'}]
  yield {'id':code,'barcode':code,'name':name,'aliases':list(dict.fromkeys(r[k] for k in r if k.startswith('product_name_') and r[k])),'brand':r.get('brands') or '','countries':(r.get('countries_tags') or '').split(','),'source':'Open Food Facts','reference':'https://world.openfoodfacts.org/product/'+code,'basisUnit':basis,'portions':portions,'nutrients':n}
def fdc_branded(path,db):
 db.executescript('CREATE TEMP TABLE fdc_food(id TEXT PRIMARY KEY,name TEXT,brand TEXT,gtin TEXT,serving REAL,unit TEXT); CREATE TEMP TABLE fdc_nut(id TEXT,key TEXT,value REAL,PRIMARY KEY(id,key));')
 with zipfile.ZipFile(path) as z:
  batch=[]
  for r in ziprows(z,'food.csv'):
   if r.get('data_type')!='branded_food' or not r.get('description'):continue
   batch.append((r['fdc_id'],r['description'],'','',None,''))
   if len(batch)>=10000:db.executemany('INSERT OR IGNORE INTO fdc_food VALUES(?,?,?,?,?,?)',batch);batch.clear()
  db.executemany('INSERT OR IGNORE INTO fdc_food VALUES(?,?,?,?,?,?)',batch)
  batch=[]
  for r in ziprows(z,'branded_food.csv'):
   batch.append((r.get('brand_name') or r.get('brand_owner') or '',r.get('gtin_upc') or '',number(r.get('serving_size')),r.get('serving_size_unit') or '',r['fdc_id']))
   if len(batch)>=10000:db.executemany('UPDATE fdc_food SET brand=?,gtin=?,serving=?,unit=? WHERE id=?',batch);batch.clear()
  db.executemany('UPDATE fdc_food SET brand=?,gtin=?,serving=?,unit=? WHERE id=?',batch)
  batch=[]
  for r in ziprows(z,'food_nutrient.csv'):
   try:k=NUTRIENTS.get(int(r.get('nutrient_id','')))
   except ValueError:continue
   v=number(r.get('amount'))
   if k is None or v is None:continue
   batch.append((r['fdc_id'],k,v))
   if len(batch)>=10000:db.executemany('INSERT OR IGNORE INTO fdc_nut SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM fdc_food WHERE id=?1)',batch);batch.clear()
  db.executemany('INSERT OR IGNORE INTO fdc_nut SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM fdc_food WHERE id=?1)',batch)
 db.commit()
 for id,name,brand,gtin,serving,unit,values in db.execute("SELECT f.id,f.name,f.brand,f.gtin,f.serving,f.unit,json_group_object(n.key,n.value) FROM fdc_food f JOIN fdc_nut n ON n.id=f.id GROUP BY f.id HAVING SUM(n.key='kcal')>0"):
  basis='mL' if str(unit).lower()=='ml' else 'g'
  portions=[{'label':'Manufacturer serving','amount':serving,'unit':basis,'kind':'label'}] if serving and str(unit).lower() in ('g','ml') else []
  # FDC branded data uses per-100-g nutrient values; do not relabel as per
  # 100 mL without an explicit basis. Preserve gram servings only.
  yield {'id':id,'barcode':gtin,'name':name,'brand':brand,'source':'USDA Branded','reference':'https://fdc.nal.usda.gov/food-details/'+id+'/nutrients','basisUnit':'g','portions':portions if basis=='g' else [],'nutrients':json.loads(values)}
def eligible(row):
 n=row.get('nutrients') or {}
 return bool(row.get('id') and row.get('name') and row.get('source') and row.get('reference') and row.get('basisUnit','g') in ('g','mL') and number(n.get('kcal')) is not None and number(n['kcal'])<=1000)
def add(db,items):
 batch=[]
 for r in items:
  if not eligible(r):continue
  r['nutrients']={k:number(v) for k,v in r['nutrients'].items() if number(v) is not None}
  r.setdefault('basisUnit','g');r.setdefault('portions',[])
  code=barcode(r.get('barcode'));id=str(r['source'])+'|'+str(r['id']);identity='gtin:'+code if code else id
  text=norm(' '.join([str(r['name']),str(r.get('brand') or ''),*map(str,r.get('aliases') or [])]))
  if not text:continue
  markets='|'.join(str(v).removeprefix('en:') for v in (r.get('countries') or []) if v)
  if r.get('market'):markets+='|'+str(r['market'])
  batch.append((id,identity,code,str(r['source']),text,'|'+markets+'|',json.dumps(r,ensure_ascii=False,separators=(',',':'))))
  if len(batch)>=5000:
   db.executemany('INSERT OR REPLACE INTO foods(source_id,identity,barcode,source,search_text,markets,payload) VALUES(?,?,?,?,?,?,?)',batch);db.commit();batch.clear()
 db.executemany('INSERT OR REPLACE INTO foods(source_id,identity,barcode,source,search_text,markets,payload) VALUES(?,?,?,?,?,?,?)',batch);db.commit()
def build(output,catalog=None,off=None,fdc=None,licensed=()):
 output=pathlib.Path(output)
 if output.exists():raise ValueError('Use a new output file; existing catalog is never overwritten')
 db=sqlite3.connect(output);db.execute('PRAGMA temp_store=FILE');db.execute('PRAGMA journal_mode=WAL')
 db.executescript('CREATE TABLE foods(rowid INTEGER PRIMARY KEY,source_id TEXT UNIQUE,identity TEXT NOT NULL,barcode TEXT NOT NULL,source TEXT NOT NULL,search_text TEXT NOT NULL,markets TEXT NOT NULL,payload TEXT NOT NULL);')
 try:
  if catalog:
   with open(catalog,encoding='utf-8') as f:add(db,json.load(f)['items'])
  if off:add(db,off_products(off))
  if fdc:add(db,fdc_branded(fdc,db))
  for path in licensed:
   with open(path,encoding='utf-8') as f:add(db,(json.loads(line) for line in f if line.strip()))
  db.executescript("CREATE INDEX foods_identity ON foods(identity); CREATE INDEX foods_barcode ON foods(barcode); CREATE VIRTUAL TABLE food_fts USING fts5(search_text,content='foods',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2'); INSERT INTO food_fts(food_fts) VALUES('rebuild'); CREATE TABLE catalog_metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);")
  stats={'source_rows':db.execute('SELECT COUNT(*) FROM foods').fetchone()[0],'distinct_identities':db.execute('SELECT COUNT(DISTINCT identity) FROM foods').fetchone()[0],'by_source':dict(db.execute('SELECT source,COUNT(*) FROM foods GROUP BY source'))}
  if not stats['source_rows']:raise ValueError('No eligible nutrition data')
  db.execute('INSERT INTO catalog_metadata VALUES(?,?)',('counts',json.dumps(stats)));db.commit();db.execute('PRAGMA wal_checkpoint(TRUNCATE)');return stats
 finally:db.close()
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',required=True);p.add_argument('--catalog');p.add_argument('--off-tsv-gz');p.add_argument('--fdc-branded-csv-zip');p.add_argument('--licensed-jsonl',action='append',default=[]);a=p.parse_args()
 print(json.dumps(build(a.output,a.catalog,a.off_tsv_gz,a.fdc_branded_csv_zip,a.licensed_jsonl),indent=2))
