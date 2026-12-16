"""Additional official national tables, with explicit source and unit checks."""
import io,zipfile,re,html,http.cookiejar,urllib.request,urllib.parse,xml.etree.ElementTree as ET
from xlsx_rows import sheets,cell
from national_foods import food,number
FR='https://zenodo.org/records/17550133/files/Table%20Ciqual%202025_ENG_2025_11_03.xlsx?download=1'
FR_NAMES='https://zenodo.org/records/17550133/files/alim_2025_11_03.xml?download=1'
AU='https://www.foodstandards.gov.au/sites/default/files/2025-09/AUSNUT%202023%20-%20Food%20nutrient%20profiles.xlsx?v=20250903'
JP='https://www.mext.go.jp/content/20260327-mxt_kagsei-mext-000029402_02.xlsx'
def clean(v):return ' '.join(str(v or '').replace('µ','u').replace('μ','u').strip().split()).lower()
def num(v):
 if isinstance(v,str):v=v.strip().replace(',','.')
 return number(v)
def row_values(row,columns):
 return {k:v*f for k,(i,f) in columns.items() if (v:=num(cell(row,i))) is not None}
def ciqual(blob,aliases=None):
 mapping={'energy, regulation eu no 1169 2011 (kcal 100g)':'kcal','energy, regulation eu no 1169/2011 (kcal/100g)':'kcal','protein (g 100g)':'protein','carbohydrate (g 100g)':'carbs','fat (g 100g)':'fat','sugars (g 100g)':'sugar','fibres (g 100g)':'fiber','fa saturated (g 100g)':'saturatedFat','calcium (mg 100g)':'calcium','iron (mg 100g)':'iron','magnesium (mg 100g)':'magnesium','potassium (mg 100g)':'potassium','sodium (mg 100g)':'sodium','zinc (mg 100g)':'zinc','vitamin c (mg 100g)':'vitaminC','vitamin d (ug 100g)':'vitaminD','vitamin b12 (ug 100g)':'vitaminB12','vitamin b9 or total folates (ug 100g)':'folate'}
 mapping={k.replace('/',' '):v for k,v in mapping.items()}
 rows=[]
 for name,data in sheets(blob):
  if clean(name)!='food composition' or not data:continue
  columns={mapping[h]:(i,1) for i,v in enumerate(data[0]) if (h:=clean(v).replace('/',' ')) in mapping}
  if 'kcal' not in columns:raise ValueError('CIQUAL energy column not identified')
  for r in data[1:]:
   id=cell(r,6);name=cell(r,7)
   if not id or not name:continue
   extra=[(aliases or {}).get(str(id),'')]
   x=food('ciqual:'+str(id),name,'france','Anses. 2025. Ciqual French food composition table','https://doi.org/10.57745/RDMHWY',row_values(r,columns),[x for x in extra if x])
   if x:rows.append(x)
 return rows
def ciqual_names(blob):
 result={}
 for e in ET.fromstring(blob).iter():
  code=e.findtext('alim_code');name=e.findtext('alim_nom_fr')
  if code and name:result[code.strip()]=name.strip()
 return result
def france(fetch):
 aliases={}
 try:aliases=ciqual_names(fetch(FR_NAMES))
 except Exception as e:print('Optional Ciqual French names unavailable:',e)
 return ciqual(fetch(FR),aliases)
def japan(blob):
 codes={'ENERC_KCAL':('kcal','kcal'),'PROT-':('protein','g'),'FAT-':('fat','g'),'CHOCDF-':('carbs','g'),'FIB-':('fiber','g'),'NA':('sodium','mg'),'K':('potassium','mg'),'CA':('calcium','mg'),'FE':('iron','mg'),'MG':('magnesium','mg'),'ZN':('zinc','mg'),'VITD':('vitaminD','ug'),'VITC':('vitaminC','mg'),'VITB12':('vitaminB12','ug'),'FOL':('folate','ug')}
 rows=[];seen=set()
 for name,data in sheets(blob):
  if not re.match(r'^(?:[1-9]|1[0-8])[^0-9]',name) or len(data)<13:continue
  cols={}
  for i,v in enumerate(data[11]):
   spec=codes.get(str(v or '').strip())
   if not spec:continue
   unit=re.sub(r'[^a-z]','',clean(cell(data[10],i)))
   if unit==spec[1]:cols[spec[0]]=(i,1)
  if 'kcal' not in cols:continue
  for r in data[12:]:
   id=cell(r,1);name=cell(r,3)
   if not id or not name or id in seen:continue
   x=food('mext:'+str(id),name,'japan','日本食品標準成分表（八訂）増補2023年 — MEXT Japan','https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html',row_values(r,cols))
   if x:rows.append(x);seen.add(id)
 return rows
def germany(blob):
 with zipfile.ZipFile(io.BytesIO(blob)) as z:
  p=next(x for x in z.namelist() if re.search(r'BLS.*Daten.*DE\.xlsx$',x,re.I));data=next(sheets(z.read(p)))[1]
 codes={'ENERCC':('kcal','kcal'),'CHO':('carbs','g'),'FAT':('fat','g'),'PROT625':('protein','g'),'SUGAR':('sugar','g'),'FASAT':('saturatedFat','g'),'FIBT':('fiber','g'),'NA':('sodium','mg'),'K':('potassium','mg'),'MG':('magnesium','mg'),'CA':('calcium','mg'),'FE':('iron','mg'),'ZN':('zinc','mg'),'VITC':('vitaminC','mg'),'VITD':('vitaminD','ug'),'VITB12':('vitaminB12','ug')}
 cols={}
 for i,v in enumerate(data[0]):
  v=str(v or '');spec=codes.get(v.split(' ',1)[0]);match=re.search(r'\[([^/]+)/100g\]$',clean(v))
  if spec and match and match.group(1).strip()==spec[1]:cols[spec[0]]=(i,1)
 if 'kcal' not in cols:raise ValueError('BLS energy column not identified')
 rows=[]
 for r in data[1:]:
  id=cell(r,0);de=cell(r,1);en=cell(r,2)
  if not id or not (de or en):continue
  x=food('bls:'+str(id),de or en,'germany','Max Rubner-Institut (2025), BLS 4.0 — CC BY 4.0','https://doi.org/10.25826/Data20251217-134202-0',row_values(r,cols),[en] if en and de else [])
  if x:rows.append(x)
 return rows
def german_download():
 origin='https://blsdb.de';op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
 def read(url,limit=50*1024*1024):
  with op.open(urllib.request.Request(url,headers={'User-Agent':'MeTABolic/2.0 (https://github.com/marcusdhaynes/MeTABolic)'}),timeout=45) as res:
   b=res.read(limit+1)
   if len(b)>limit:raise ValueError('BLS source too large')
   return b
 home=read(origin+'/').decode('utf-8','replace');token=re.search(r'[?&]token=([A-Za-z0-9-]{8,})',home)
 page=read(origin+'/download'+('?token='+token.group(1) if token else '')).decode('utf-8','replace')
 match=re.search(r'(?:href|src)="([^"]*BLS[^"]*\.zip[^"]*)"',page,re.I)
 if match:url=urllib.parse.urljoin(origin,html.unescape(match.group(1)))
 else:
  token=token or re.search(r'[?&]token=([A-Za-z0-9-]{8,})',page)
  if not token:raise ValueError('BLS public download link not found')
  url=origin+'/assets/uploads/BLS_4_0_2025_DE.zip?token='+token.group(1)
 if urllib.parse.urlparse(url).hostname not in ('blsdb.de','www.blsdb.de'):raise ValueError('Unexpected BLS download host')
 return read(url)
def australia(blob):
 mapping={'protein':'protein','fat, total':'fat','available carbohydrate, without sugar alcohols':'carbs','total dietary fibre':'fiber','total sugars':'sugar','sodium (na)':'sodium','calcium (ca)':'calcium','iron (fe)':'iron','magnesium (mg)':'magnesium','potassium (k)':'potassium','zinc (zn)':'zinc','vitamin c':'vitaminC','cobalamin (b12)':'vitaminB12','vitamin d3 equivalents':'vitaminD','total folates':'folate','total saturated fatty acids':'saturatedFat','saturated fatty acids, total':'saturatedFat'}
 expected={'protein':'g','fat':'g','carbs':'g','fiber':'g','sugar':'g','saturatedFat':'g','sodium':'mg','calcium':'mg','iron':'mg','magnesium':'mg','potassium':'mg','zinc':'mg','vitaminC':'mg','vitaminB12':'ug','vitaminD':'ug','folate':'ug'}
 rows=[];seen=set()
 for name,data in sheets(blob):
  if len(data)<20:continue
  for ri,r in enumerate(data[:12]):
   cols={};idcol=None;namecol=None
   for i,v in enumerate(r):
    h=clean(v)
    if h in ('food id','food code','public food key','food key','food id code','food identification code'):idcol=i
    if h in ('food name','food description','food name and description','description'):namecol=i
    match=re.search(r'\((kcal|kj|g|mg|ug)(?:\s*[/ ]\s*100\s*g)?\)$',h)
    if not match:continue
    base=h[:match.start()].strip();u=match.group(1)
    if base in ('energy, with dietary fibre, equated','energy including dietary fibre','energy, including dietary fibre','energy with dietary fibre','energy','energy, without dietary fibre, equated'):
     if u in ('kcal','kj') and ('kcal' not in cols or 'with dietary fibre' in base):cols['kcal']=(i,1 if u=='kcal' else 1/4.184)
    elif base in mapping and expected.get(mapping[base])==u:cols[mapping[base]]=(i,1)
   if idcol is None or namecol is None or 'kcal' not in cols:continue
   for row in data[ri+1:]:
    id=cell(row,idcol);name=cell(row,namecol)
    if not id or not name or id in seen:continue
    x=food('ausnut:'+str(id),name,'australia','FSANZ AUSNUT 2023 — Australian food nutrient profiles','https://www.foodstandards.gov.au/science-data/food-nutrient-databases/ausnut/data-files',row_values(row,cols))
    if x:rows.append(x);seen.add(id)
   break
 return rows
INDB='https://www.anuvaad.org.in/wp-content/uploads/2020/07/Anuvaad_INDB_2024.11.xlsx'
def india(blob):
 data=next(sheets(blob))[1]
 headers={str(v or '').strip().lower():i for i,v in enumerate(data[0])}
 if not {'food_code','food_name','energy_kcal'}<=headers.keys():raise ValueError('INDB header not identified')
 mapping={'kcal':('energy_kcal',1),'protein':('protein_g',1),'fat':('fat_g',1),'carbs':('carb_g',1),'fiber':('fibre_g',1),'saturatedFat':('sfa_mg',.001),'sodium':('sodium_mg',1),'calcium':('calcium_mg',1),'iron':('iron_mg',1),'magnesium':('magnesium_mg',1),'potassium':('potassium_mg',1),'zinc':('zinc_mg',1),'vitaminC':('vitc_mg',1),'folate':('folate_ug',1)}
 cols={k:(headers[h],factor) for k,(h,factor) in mapping.items() if h in headers}
 rows=[];seen=set()
 for r in data[1:]:
  id=cell(r,headers['food_code']);name=cell(r,headers['food_name'])
  if not id or not name or id in seen:continue
  aliases=re.findall(r'\(([^()]+)\)',str(name))
  x=food('indb:'+str(id),name,'india','Anuvaad Indian Nutrient Databank (INDB) 2024.11','https://www.anuvaad.org.in/indian-nutrient-databank/',row_values(r,cols),aliases)
  if x:rows.append(x);seen.add(id)
 return rows
def extend_official(out,counts,fetch):
 for title,load,minimum in [('France Ciqual 2025',lambda:france(fetch),3000),('Japan MEXT 2023',lambda:japan(fetch(JP)),2000),('Australia AUSNUT 2023',lambda:australia(fetch(AU)),3000),('Germany BLS 4.0',lambda:germany(german_download()),6000),('India INDB 2024.11',lambda:india(fetch(INDB)),900)]:
  try:
   rows=load()
   if len({x['id'] for x in rows})<minimum:raise ValueError('qualified '+str(len(rows))+' of minimum '+str(minimum))
   out.extend(rows);counts[title]=len(rows);print(title,len(rows),'eligible source records')
  except Exception as e:counts[title]=0;print('National source unavailable:',title,e)
