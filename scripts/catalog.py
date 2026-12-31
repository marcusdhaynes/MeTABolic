import json,zipfile,urllib.request,io,math,pathlib,time,csv,re,os
from catalog_snapshot import restore_snapshot
from global_foods import extend_catalog
SOURCES=[
 ("SR Legacy","https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip"),
 ("Foundation Foods","https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2026-10-29.zip"),
 ("FNDDS 2021-2023","https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip")]
MAP={1008:('kcal','KCAL'),1003:('protein','G'),1005:('carbs','G'),1004:('fat','G'),1079:('fiber','G'),2000:('sugar','G'),1063:('sugar','G'),1258:('saturatedFat','G'),1093:('sodium','MG'),1087:('calcium','MG'),1089:('iron','MG'),1090:('magnesium','MG'),1092:('potassium','MG'),1095:('zinc','MG'),1162:('vitaminC','MG'),1114:('vitaminD','UG'),1178:('vitaminB12','UG'),1177:('folate','UG'),1235:('addedSugar','G')}
def fetch(url):
 for i in range(3):
  try:
   req=urllib.request.Request(url,headers={'User-Agent':'MeTABolic/2.0 (https://github.com/marcusdhaynes/MeTABolic)'})
   with urllib.request.urlopen(req,timeout=90) as r:
    b=r.read(50*1024*1024+1)
    if len(b)>50*1024*1024: raise ValueError('archive too large')
    return b
  except Exception:
   if i==2: raise
   time.sleep(3)
def foods(raw):
 for k,v in raw.items():
  if isinstance(v,list) and v and isinstance(v[0],dict) and 'fdcId' in v[0]: return v
 raise ValueError('No food records in archive')

def portion_records(p):
 out=[]
 for q in p.get('foodPortions',[]) or []:
  weight=q.get('gramWeight')
  if not isinstance(weight,(int,float)) or not math.isfinite(weight) or weight<=0:continue
  desc=str(q.get('portionDescription') or '').strip()
  mod=str(q.get('modifier') or '').strip()
  measure=q.get('measureUnit') or {}
  unit=str(measure.get('name') or measure.get('abbreviation') or '').strip()
  if unit.lower() in ('undetermined','none','not available'):unit=''
  if not desc:
   name=unit or (mod if not mod.isdigit() else '')
   if not name:continue
   amount=q.get('amount') or 1
   desc=f'{amount:g} {name}' if isinstance(amount,(int,float)) else str(amount)+' '+name
   if unit and mod and mod!=unit and not mod.isdigit():desc+=' ('+mod+')'
  if 'quantity not specified' in desc.lower() or 'not specified' in desc.lower():continue
  out.append({'label':desc,'amount':weight,'unit':'g','kind':'source'})
 return out

# An ordinary application deployment must not generate a new ~25 MB catalog
# just because an upstream optional provider changed or had a transient outage.
# Regeneration is an intentional data-maintenance operation; publish and pin
# the validated result before the next ordinary web/native build.
if os.environ.get('METABOLIC_REFRESH_CATALOG') != '1':
 restore_snapshot(pathlib.Path('public'),fetch)
 raise SystemExit(0)

out=[];counts={}
for name,url in SOURCES:
 try:
  z=zipfile.ZipFile(io.BytesIO(fetch(url)))
  file=next(x for x in z.infolist() if x.filename.lower().endswith('.json') and x.file_size<300*1024*1024)
  records=foods(json.loads(z.read(file)));before=len(out)
  for p in records:
   n={}
   for v in p.get('foodNutrients',[]):
    d=v.get('nutrient',{}); item=MAP.get(d.get('id'))
    a=v.get('amount');u=str(d.get('unitName','')).upper().replace('Μ','U').replace('µ','U')
    if item and u==item[1] and isinstance(a,(float,int)) and math.isfinite(a) and a>=0:n[item[0]]=round(a,5)
    if d.get('id') in (2047,2048) and u=='KCAL' and isinstance(a,(float,int)) and a>=0 and math.isfinite(a):n.setdefault('kcal',round(a,5))
   if 'kcal' not in n or not p.get('description'):continue
   out.append({'id':str(p['fdcId']),'name':p['description'],'source':'USDA '+name,'market':'united-states','reference':'https://fdc.nal.usda.gov/food-details/'+str(p['fdcId'])+'/nutrients','nutrients':n,'basisUnit':'g','portions':portion_records(p)})
  counts[name]=len(out)-before
 except Exception as e:
  print(name,'unavailable:',str(e))
  counts[name]=0
if counts.get('SR Legacy',0)<6000:raise SystemExit('USDA SR Legacy catalog did not meet minimum coverage')
extend_catalog(out,counts,fetch)
taxonomy=[]
try:
 raw=json.loads(fetch('https://static.openfoodfacts.org/data/taxonomies/categories.full.json'))
 for tag,v in raw.items():
  if not isinstance(v,dict):continue
  names=v.get('name') or {};synonyms=v.get('synonyms') or {}
  terms=[x for x in names.values() if isinstance(x,str)] if isinstance(names,dict) else []
  if isinstance(synonyms,dict):
   for values in synonyms.values():
    if isinstance(values,list):terms.extend(x for x in values if isinstance(x,str))
  if terms:taxonomy.append([tag,*list(dict.fromkeys(terms))])
 print('Multilingual OFF categories:',len(taxonomy))
except Exception as e:print('Optional multilingual taxonomy unavailable:',e)
market_counts={}
for item in out:
 market=item.get('market')
 if market:market_counts[market]=market_counts.get(market,0)+1
print('Market reference counts:',market_counts)
pathlib.Path('public/catalog.json').write_text(json.dumps({'sources':counts,'items':out,'taxonomy':taxonomy,'marketCounts':market_counts},ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print('Catalog counts:',counts,'total',len(out))

exercise_url='https://raw.githubusercontent.com/yuhonas/free-exercise-db/1932bd844ae839ec2d9bcdc95be43f49636ee0d4/dist/exercises.json'
exercise=json.loads(fetch(exercise_url));exercise=[{k:e.get(k) for k in ('id','name','force','level','mechanic','equipment','primaryMuscles','secondaryMuscles','instructions','category','images')} for e in exercise if isinstance(e.get('name'),str) and e.get('id')]
if len(exercise)<800:raise SystemExit('Exercise catalog below 800 records')
pathlib.Path('public/exercises.json').write_text(json.dumps({'source':'Free Exercise DB','license':'Unlicense / public domain','revision':'1932bd844ae839ec2d9bcdc95be43f49636ee0d4','items':exercise},ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print('Exercise catalog:',len(exercise),'records')
