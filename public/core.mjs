export const ENGINE_VERSION='tab-energy-1.0';
export const NUTRIENTS=['kcal','protein','carbs','fat','fiber','sugar','saturatedFat','sodium'];
export function positive(x){return typeof x==='number'&&Number.isFinite(x)&&x>=0}
export function normalize(raw){return Object.fromEntries(NUTRIENTS.map(k=>[k,positive(raw[k])?raw[k]:null]))}
export function portion(raw,grams){if(!positive(grams)||grams===0)throw Error('Enter a positive portion');return Object.fromEntries(Object.entries(normalize(raw)).map(([k,v])=>[k,v===null?null:v*grams/100]))}
export function tabs(kcal,target){if(!positive(kcal)||!positive(target)||target===0)return null;return kcal*20/target}
export function displayTabs(value){return value===null?'—':String(Math.round(value*10)/10)}
export function totals(entries){const out={};for(const k of NUTRIENTS){let sum=0,missing=0;for(const e of entries){const v=e.nutrients?.[k];if(positive(v))sum+=v;else missing++}out[k]={sum,missing}}return out}
export function dayKey(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')}
export function validEntry(e){return !!e&&typeof e.id==='string'&&typeof e.name==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&positive(e.grams)&&e.grams>0&&positive(e.nutrients?.kcal)}
export function estimateMET(met,kg,minutes){return [met,kg,minutes].every(positive)&&kg>0?met*3.5*kg*minutes/200:null}
export function fromOFF(p){const n=p.nutriments||{};return {id:String(p.code||''),name:p.product_name||p.product_name_en||'Unnamed product',source:'Open Food Facts',reference:'https://world.openfoodfacts.org/product/'+encodeURIComponent(p.code||''),nutrients:normalize({kcal:n['energy-kcal_100g']??(positive(n.energy_100g)?n.energy_100g/4.184:null),protein:n.proteins_100g,carbs:n.carbohydrates_100g,fat:n.fat_100g,fiber:n.fiber_100g,sugar:n.sugars_100g,saturatedFat:n['saturated-fat_100g'],sodium:positive(n.sodium_100g)?n.sodium_100g*1000:null})}}
export function fromFDC(p){const map={1008:'kcal',1003:'protein',1005:'carbs',1004:'fat',1079:'fiber',2000:'sugar',1258:'saturatedFat',1093:'sodium'};const n={};for(const v of p.foodNutrients||[]){const key=map[v.nutrientId??v.nutrient?.id];const value=v.value??v.amount;const unit=(v.unitName??v.nutrient?.unitName??'').toUpperCase();if(key&&positive(value)&&unit===(key==='kcal'?'KCAL':key==='sodium'?'MG':'G'))n[key]=value}return {id:String(p.fdcId),name:p.description||'Unnamed food',source:'USDA FoodData Central',reference:'https://fdc.nal.usda.gov/food-details/'+p.fdcId+'/nutrients',nutrients:normalize(n)}}
