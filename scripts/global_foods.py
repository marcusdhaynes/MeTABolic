"""Source-preserving food catalog adapters. No invented nutrient values."""
import csv,io,zipfile,re,math
CNF_URL='https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip'
CNF_REF='https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109'
def key(s):return re.sub(r'[^a-z0-9]','',str(s).lower())
def rowmap(row):return {key(k):v for k,v in row.items() if k is not None}
def get(r,*ks):
 for k in ks:
  if r.get(key(k)) not in ('',None):return r[key(k)]
 return ''
def number(v):
 try:
  n=float(v)
  return n if math.isfinite(n) and n>=0 else None
 except (ValueError,TypeError):return None
def csv_rows(z,name):
 candidates=[x for x in z.namelist() if key(x.split('/')[-1].removesuffix('.csv').removesuffix('.CSV'))==key(name)]
 if not candidates:raise ValueError('Missing CNF table '+name)
 raw=z.read(candidates[0])
 try:s=raw.decode('utf-8-sig')
 except UnicodeDecodeError:s=raw.decode('cp1252')
 dialect=csv.Sniffer().sniff(s[:8192],delimiters=',;\t')
 return (rowmap(r) for r in csv.DictReader(io.StringIO(s),dialect=dialect))
def import_cnf(blob):
 z=zipfile.ZipFile(io.BytesIO(blob))
 # Standard CNF nutrient codes, validated against name and unit whenever possible.
 codes={'208':('kcal',('kcal',)),'203':('protein',('g',)),'204':('fat',('g',)),'205':('carbs',('g',)),'291':('fiber',('g',)),'269':('sugar',('g',)),'606':('saturatedFat',('g',)),'307':('sodium',('mg',)),'301':('calcium',('mg',)),'303':('iron',('mg',)),'304':('magnesium',('mg',)),'306':('potassium',('mg',)),'309':('zinc',('mg',)),'401':('vitaminC',('mg',)),'328':('vitaminD',('ug','mcg')),'418':('vitaminB12',('ug','mcg')),'417':('folate',('ug','mcg'))}
 nutrients={}
 for r in csv_rows(z,'nutrient_name'):
  code=str(get(r,'Nutrient_Code','Nutrient_ID')).strip().removesuffix('.0')
  unit=key(str(get(r,'Nutrient_Unit','Unit','Unit_Name')).replace('µ','u').replace('μ','u'))
  unit={'kilocalorie':'kcal','kilocalories':'kcal','gram':'g','grams':'g','milligram':'mg','milligrams':'mg','microgram':'ug','micrograms':'ug'}.get(unit,unit)
  if code in codes and unit in codes[code][1]:nutrients[code]=codes[code][0]
 if 'kcal' not in nutrients.values():raise ValueError('CNF energy unit/code could not be verified')
 names={}
 for r in csv_rows(z,'food_name'):
  code=str(get(r,'Food_Code','Food_ID')).strip()
  en=get(r,'Food_Description','Food_Description_English','Food_Name','Food_Name_English','Food_Description_EN')
  fr=get(r,'Food_Description_F','Food_Description_French','Food_Name_French','Food_Description_FR')
  if code and en:names[code]={'id':'cnf:'+code,'name':en,'aliases':[fr] if fr else [],'source':'Health Canada CNF 2026','market':'canada','reference':CNF_REF,'nutrients':{},'basisUnit':'g','portions':[]}
 for r in csv_rows(z,'nutrient_amount'):
  food=str(get(r,'Food_Code','Food_ID')).strip();nutrient=str(get(r,'Nutrient_Code','Nutrient_ID')).strip().removesuffix('.0');v=number(get(r,'Nutrient_Value','Nutrient_Amount','Value'))
  if food in names and nutrient in nutrients and v is not None:names[food]['nutrients'][nutrients[nutrient]]=v
 try:
  measures={}
  for r in csv_rows(z,'measure_name'):
   code=str(get(r,'Measure_Code','Measure_ID')).strip()
   desc=get(r,'Measure_Description_EN','Measure_Name_EN','Measure_Description','Measure_Name')
   if code and desc:measures[code]=desc
  for r in csv_rows(z,'measure_weight_conversion'):
   food=str(get(r,'Food_Code','Food_ID')).strip();measure=str(get(r,'Measure_Code','Measure_ID')).strip()
   amount=number(get(r,'Measure_Weight_Conversion','Measure_Weight','Gram_Weight'))
   if food in names and measure in measures and amount and amount>0:
    names[food]['portions'].append({'label':measures[measure],'amount':amount,'unit':'g','kind':'source'})
 except Exception as e:print('CNF portion data unavailable:',e)
 result=[x for x in names.values() if 'kcal' in x['nutrients'] and x['nutrients']['kcal']<=1000]
 if len(result)<1000:raise ValueError('CNF coverage qualification failed: '+str(len(result)))
 return result

# Exact constituent matching, never substitute a similar but different dish.
# Estimates use illustrative cooked-component weights, not restaurant labels.
ING={
'rice':r'^rice, white, long-grain, regular, cooked, enriched(?:, without salt)?$|^rice, white, long-grain, regular, cooked, unenriched, without salt,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english,
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched(?:, without (?:added )?salt)?,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked,
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if not matches:
   print('Regional ingredient unavailable:',k);continue
  if len(matches)>1:
   matches.sort(key=lambda x:(0 if 'without salt' in x['name'].lower() else 1,x['name'],x['id']))
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):
   print('Skipped regional recipe:',name,'missing:',','.join(k for k in recipe if k not in found));continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched(?:, without (?:added )?salt)?,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked,
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
,
'chicken':r'^chicken, broilers or fryers, breast, meat only, cooked, roasted$',
'beef':r'^beef, ground, 85% lean meat / 15% fat, patty, cooked, broiled$',
'egg':r'^egg, whole, cooked, hard-boiled$',
'oil':r'^oil, soybean, salad or cooking$',
'onion':r'^onions, raw$',
'tomato':r'^tomatoes, red, ripe, raw, year round average$',
'cucumber':r'^cucumber, with peel, raw$',
'potato':r'^potatoes, boiled, cooked in skin, flesh, without salt$',
'lentils':r'^lentils, mature seeds, cooked, boiled, without salt$',
'chickpeas':r'^chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$',
'beans':r'^beans, kidney, red, mature seeds, cooked, boiled, without salt$',
'parsley':r'^parsley, fresh$',
'spinach':r'^spinach, cooked, boiled, drained, without salt$',
'walnut':r'^nuts, walnuts, english$',
'yogurt':r'^yogurt, plain, whole milk$',
'raisin':r'^raisins, seedless$',
'dates':r'^dates, deglet noor$',
'bread':r'^bread, pita, white, enriched$',
'peanut':r'^peanuts, all types, dry-roasted, without salt$',
'cabbage':r'^cabbage, raw$',
'carrot':r'^carrots, raw$',
'noodle':r'^noodles, egg, cooked, enriched, without added salt$',
'tofu':r'^tofu, raw, firm, prepared with calcium sulfate$',
'tempeh':r'^tempeh, cooked$',
'coconut':r'^nuts, coconut milk, raw \(liquid expressed from grated meat and water\)$',
'soy':r'^soy sauce made from soy and wheat \(shoyu\)$',
'lime':r'^lime juice, raw$',
'garlic':r'^garlic, raw$',
'sugar':r'^sugars, granulated$',
'water':r'^water, tap, drinking$'
}
ALIASES={
'rice':['nasi putih','برنج پخته','berenj','chelo','cooked white rice'],
'chicken':['ayam panggang','مرغ پخته','morgh'],
'egg':['telur rebus','تخم مرغ آب پز','tokhm morgh'],
'cucumber':['timun','خیار','khiar'],
'tomato':['tomat','گوجه فرنگی','gojeh farangi'],
'onion':['bawang bombay','پیاز','piaz'],
'potato':['kentang rebus','سیب زمینی آب پز'],
'lentils':['lentil matang','عدس پخته','adas'],
'chickpeas':['kacang arab','نخود پخته','nokhod'],
'yogurt':['ماست','mast','yoghurt'],
'tempeh':['tempe','tempe matang'],
'tofu':['tahu','tahu putih'],
'coconut':['santan','شیر نارگیل'],
'peanut':['kacang tanah panggang','بادام زمینی'],
'walnut':['گردو','gerdoo','kacang kenari'],
'dates':['kurma','خرما','khorma'],
'raisin':['kismis','کشمش'],
'garlic':['bawang putih','سیر'],
'sugar':['gula pasir','شکر']
}
# Explicit example recipes: ingredient grams represent finished components.
# They are not claimed as exact traditional recipes or restaurant products.
RECIPES=[
('iran','Shirazi Salad',['سالاد شیرازی','salad shirazi'],{'cucumber':100,'tomato':100,'onion':35,'lime':15}),
('iran','Mast-o-Khiar',['ماست و خیار','mast o khiar'],{'yogurt':180,'cucumber':70,'parsley':5}),
('iran','Adas Polo',['عدس پلو','adas polo'],{'rice':150,'lentils':90,'raisin':20,'onion':20,'oil':8}),
('iran','Chicken And Rice (Joojeh-style)',['جوجه کباب با برنج','jujeh kabab','joojeh kabab'],{'chicken':140,'rice':160,'tomato':70,'oil':8,'lime':10}),
('iran','Kabab Koobideh-Style Plate',['کباب کوبیده','koobideh'],{'beef':130,'rice':170,'tomato':70,'onion':25}),
('iran','Lentil Soup (Adasi-Style)',['عدسی','adasi'],{'lentils':160,'onion':25,'potato':60,'water':100,'oil':5}),
('iran','Spinach Yogurt (Borani-Style)',['بورانی اسفناج','borani esfenaj'],{'spinach':100,'yogurt':150,'garlic':5}),
('iran','Chickpea Salad',['سالاد نخود','salad nokhod'],{'chickpeas':130,'cucumber':60,'tomato':60,'lime':10,'oil':5}),
('iran','Date And Walnut Snack',['خرما و گردو','khorma gerdoo'],{'dates':40,'walnut':20}),
('iran','Bread, Yogurt And Herbs-Style Snack',['نان و سبزی','nan sabzi'],{'bread':70,'parsley':25,'walnut':20,'yogurt':60}),
('indonesia','Nasi Goreng (Example Recipe)',['nasi goreng','fried rice indonesia'],{'rice':180,'egg':50,'chicken':60,'oil':12,'onion':20,'soy':12,'garlic':5}),
('indonesia','Nasi Ayam',['nasi ayam','nasi ayam panggang'],{'rice':180,'chicken':120,'cucumber':50,'soy':10,'oil':5}),
('indonesia','Gado-Gado (Example Recipe)',['gado gado','gado-gado'],{'potato':80,'cabbage':60,'carrot':50,'egg':50,'tofu':80,'peanut':25,'soy':10,'lime':10}),
('indonesia','Ketoprak-Style Bowl',['ketoprak'],{'tofu':100,'rice':120,'cucumber':60,'peanut':30,'soy':10,'garlic':5}),
('indonesia','Mie Goreng (Example Recipe)',['mie goreng','mi goreng','bakmi goreng'],{'noodle':180,'egg':50,'cabbage':50,'carrot':40,'oil':10,'soy':15,'garlic':5}),
('indonesia','Sate Ayam-Style Plate',['sate ayam','satay ayam','chicken satay'],{'chicken':140,'peanut':25,'soy':12,'rice':130,'oil':5}),
('indonesia','Tempe Rice Bowl',['nasi tempe','tempe nasi'],{'tempeh':100,'rice':160,'cucumber':50,'soy':10,'oil':8}),
('indonesia','Tahu Rice Bowl',['nasi tahu','tahu nasi'],{'tofu':120,'rice':160,'cabbage':50,'soy':10,'oil':8}),
('indonesia','Coconut Rice (Nasi Uduk-Style)',['nasi uduk','nasi lemak'],{'rice':180,'coconut':50,'oil':5}),
('indonesia','Sayur Bayam-Style Soup',['sayur bayam'],{'spinach':100,'carrot':40,'onion':20,'water':150,'garlic':5}),
('indonesia','Telur Kecap-Style Egg',['telur kecap'],{'egg':100,'soy':15,'onion':20,'oil':5}),
('indonesia','Es Kelapa-Style Drink',['es kelapa'],{'coconut':40,'water':200,'sugar':15})
]
def regional_foods(out):
 found={}
 for k,pattern in ING.items():
  matches=[x for x in out if x['source']=='USDA SR Legacy' and re.fullmatch(pattern,x['name'],re.I)]
  if len(matches)!=1:continue
  x=matches[0];found[k]=x;x['aliases']=list(dict.fromkeys(x.get('aliases',[])+ALIASES.get(k,[])))
 rows=[]
 for market,name,aliases,recipe in RECIPES:
  if not all(k in found for k in recipe):continue
  parts=[(found[k],g) for k,g in recipe.items()];total=sum(recipe.values())
  keys=set.intersection(*(set(x['nutrients']) for x,g in parts))
  n={k:round(sum(x['nutrients'][k]*g for x,g in parts)/total,5) for k in keys}
  if 'kcal' not in n:continue
  rows.append({'id':'recipe:'+market+':'+key(name),'name':name,'aliases':aliases,'market':market,'estimated':True,'source':'Illustrative recipe estimate (USDA)','reference':'https://fdc.nal.usda.gov/','basisUnit':'g','portions':[],'nutrients':n,'ingredients':[{'name':x['name'],'grams':g,'reference':x['reference']} for x,g in parts]})
 return rows
def extend_catalog(out,counts,fetch):
 recipes=regional_foods(out);out.extend(recipes);counts['Regional recipe estimates']=len(recipes)
 try:
  cnf=import_cnf(fetch(CNF_URL));out.extend(cnf);counts['Health Canada CNF 2026']=len(cnf)
 except Exception as e:
  counts['Health Canada CNF 2026']=0;print('Optional Canadian catalog unavailable:',e)
 print('Regional recipe estimates:',len(recipes),'of',len(RECIPES))
