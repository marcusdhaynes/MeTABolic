"""Licensed, pinned country reference tables. Nutrition is per 100 g unless explicitly stated."""
import csv,io,json,math,re
ID_URL='https://raw.githubusercontent.com/aceedu/nutrisi-pangan-indonesia/cb6aa4bcfd355b3b12f5a77bf192f4445d663239/Nutrisi%20pangan%20Indonesia.csv'
UK_URL='https://raw.githubusercontent.com/taugr/scranbook/34ac0baf524d86868d58d64fb0b9ad1f54528adc/public/nutrition/foods.json'
BR_URL='https://raw.githubusercontent.com/brolesi/taco/ed37fe8b224be49467f7648c7bc84dca9590685c/data/processed/taco/taco_composicao.csv'
ID_REF='https://github.com/aceedu/nutrisi-pangan-indonesia/tree/cb6aa4bcfd355b3b12f5a77bf192f4445d663239'
UK_REF='https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid'
BR_REF='https://nepa.unicamp.br/publicacoes/'
def number(v):
 try:
  n=float(v)
  return n if math.isfinite(n) and n>=0 else None
 except (ValueError,TypeError):return None
def food(id,name,market,source,ref,values,aliases=(),basis='g'):
 n={k:number(v) for k,v in values.items()};n={k:v for k,v in n.items() if v is not None}
 if not id or not name or 'kcal' not in n or n['kcal']>1000:return None
 if any(n.get(k,0)>100 for k in ('protein','fat','carbs','fiber','sugar')):return None
 if n.get('kcal')==0 and sum(n.get(k,0) for k in ('protein','fat','carbs'))>1:return None
 return {'id':str(id),'name':str(name).strip(),'source':source,'reference':ref,'market':market,'aliases':list(aliases),'nutrients':n,'basisUnit':basis,'portions':[]}
def indonesia(blob):
 rows=[]
 for r in csv.DictReader(io.StringIO(blob.decode('utf-8-sig'))):
  x=food('id-tkpi:'+str(r.get('id','')),r.get('name',''),'indonesia','Indonesia — TKPI-derived dataset (CC0, Hanif/aceedu)',ID_REF,{'kcal':r.get('calories'),'protein':r.get('proteins'),'fat':r.get('fat'),'carbs':r.get('carbohydrate')})
  if x:rows.append(x)
 return rows
def uk(blob):
 rows=[]
 for r in json.loads(blob)['foods']:
  if r.get('source')!='uk_cofid':continue
  name=r.get('name','')
  # CoFID alcoholic beverages have a different volume basis. Exclude these
  # from this normalized gram-only subset rather than reinterpret the values.
  if re.search(r'\b(beer|lager|ale|cider|wine|whisky|whiskey|vodka|brandy|gin|rum|liqueur|sherry|champagne|port|vermouth|stout|sake)\b',name,re.I):continue
  x=food(r.get('id'),name,'united-kingdom','UK CoFID 2021 (OGL v3.0)',UK_REF,{'kcal':r.get('energyKcal'),'protein':r.get('proteinG'),'fat':r.get('fatG'),'carbs':r.get('carbsG'),'fiber':r.get('fibreG'),'sodium':r.get('sodiumMg')})
  if x:rows.append(x)
 return rows
def brazil(blob):
 mapping={'kcal':'energia_kcal','protein':'proteina_g','fat':'lipideos_g','carbs':'carboidrato_g','fiber':'fibra_g','sodium':'sodio_mg','calcium':'calcio_mg','magnesium':'magnesio_mg','iron':'ferro_mg','potassium':'potassio_mg','zinc':'zinco_mg','vitaminC':'vitamina_c_mg'}
 rows=[]
 for r in csv.DictReader(io.StringIO(blob.decode('utf-8-sig'))):
  x=food('br-taco:'+str(r.get('numero_alimento','')),r.get('descricao',''),'brazil','Brazil TACO 4th edition — NEPA/UNICAMP',BR_REF,{k:r.get(v) for k,v in mapping.items()})
  if x:rows.append(x)
 return rows
def extend_national(out,counts,fetch):
 for title,url,adapter,minimum in [('Indonesia TKPI-derived',ID_URL,indonesia,1000),('UK CoFID 2021',UK_URL,uk,2000),('Brazil TACO',BR_URL,brazil,500)]:
  try:
   rows=adapter(fetch(url))
   if len({x['id'] for x in rows})<minimum:raise ValueError('coverage below '+str(minimum))
   out.extend(rows);counts[title]=len(rows);print(title,len(rows),'eligible source records')
  except Exception as e:
   counts[title]=0;print('National source unavailable:',title,e)

 # Imported late to keep the canonical record helper available to the official adapters.
 from official_foods import extend_official
 extend_official(out,counts,fetch)
