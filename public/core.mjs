export const ENGINE_VERSION='tab-dual-2.0';
export const NUTRIENTS=['kcal','protein','carbs','fat','fiber','sugar','saturatedFat','sodium','calcium','iron','magnesium','potassium','zinc','vitaminC','vitaminD','vitaminB12','folate','addedSugar'];
export function positive(x){return typeof x==='number'&&Number.isFinite(x)&&x>=0}
export function normalize(raw){return Object.fromEntries(NUTRIENTS.map(k=>[k,positive(raw[k])?raw[k]:null]))}
export function portion(raw,grams){if(!positive(grams)||grams===0)throw Error('Enter a positive portion');return Object.fromEntries(Object.entries(normalize(raw)).map(([k,v])=>[k,v===null?null:v*grams/100]))}
export function tabs(kcal,target){if(!positive(kcal)||!positive(target)||target===0)return null;const result=kcal/target*20;return Number.isFinite(result)?result:null}
export function displayTabs(value){return value===null?'—':String(Math.round((value+Number.EPSILON*Math.max(1,Math.abs(value))*4)*10)/10)}
export function totals(entries){const out={};for(const k of NUTRIENTS){let sum=0,missing=0,correction=0;for(const e of entries){const v=e.nutrients?.[k];if(positive(v)){const y=v-correction,t=sum+y;correction=(t-sum)-y;sum=t}else missing++}out[k]={sum,missing}}return out}
export function dayKey(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')}
export function validEntry(e){return !!e&&typeof e.id==='string'&&typeof e.name==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&positive(e.grams)&&e.grams>0&&positive(e.nutrients?.kcal)}
export function estimateMET(met,kg,minutes){return [met,kg,minutes].every(positive)&&kg>0?met*3.5*kg*minutes/200:null}
export function fromOFF(p){const n=p.nutriments||{};return {id:String(p.code||''),name:foodTitle(p.product_name||p.product_name_en||'Unnamed product'),...offPortions(p),source:'Open Food Facts',reference:'https://world.openfoodfacts.org/product/'+encodeURIComponent(p.code||''),nutrients:normalize({kcal:n['energy-kcal_100g']??(positive(n.energy_100g)?n.energy_100g/4.184:null),protein:n.proteins_100g,carbs:n.carbohydrates_100g,fat:n.fat_100g,fiber:n.fiber_100g,sugar:n.sugars_100g,saturatedFat:n['saturated-fat_100g'],sodium:positive(n.sodium_100g)?n.sodium_100g*1000:null,calcium:positive(n.calcium_100g)?n.calcium_100g*1000:null,iron:positive(n.iron_100g)?n.iron_100g*1000:null,magnesium:positive(n.magnesium_100g)?n.magnesium_100g*1000:null,potassium:positive(n.potassium_100g)?n.potassium_100g*1000:null,zinc:positive(n.zinc_100g)?n.zinc_100g*1000:null,vitaminC:positive(n['vitamin-c_100g'])?n['vitamin-c_100g']*1000:null,vitaminD:positive(n['vitamin-d_100g'])?n['vitamin-d_100g']*1e6:null,vitaminB12:positive(n['vitamin-b12_100g'])?n['vitamin-b12_100g']*1e6:null,folate:positive(n['vitamin-b9_100g'])?n['vitamin-b9_100g']*1e6:null,addedSugar:n['added-sugars_100g']})}}
export function fromFDC(p){const map={1008:'kcal',1003:'protein',1005:'carbs',1004:'fat',1079:'fiber',2000:'sugar',1258:'saturatedFat',1093:'sodium'};const n={};for(const v of p.foodNutrients||[]){const key=map[v.nutrientId??v.nutrient?.id];const value=v.value??v.amount;const unit=(v.unitName??v.nutrient?.unitName??'').toUpperCase();if(key&&positive(value)&&unit===(key==='kcal'?'KCAL':key==='sodium'?'MG':'G'))n[key]=value}return {id:String(p.fdcId),name:foodTitle(p.description||'Unnamed food'),basisUnit:'g',portions:fdcPortions(p),source:'USDA FoodData Central',reference:'https://fdc.nal.usda.gov/food-details/'+p.fdcId+'/nutrients',nutrients:normalize(n)}}

export const UNITS={kcal:'kcal',protein:'g',carbs:'g',fat:'g',fiber:'g',sugar:'g',saturatedFat:'g',sodium:'mg',calcium:'mg',iron:'mg',magnesium:'mg',potassium:'mg',zinc:'mg',vitaminC:'mg',vitaminD:'µg',vitaminB12:'µg',folate:'µg',addedSugar:'g'};
export const QUALITY_KEYS=['protein','fiber','calcium','iron','magnesium','potassium','zinc','vitaminC','vitaminD','vitaminB12','folate'];
export function nutritionCoverage(entries,goals){const t=totals(entries);const dimensions=QUALITY_KEYS.filter(k=>positive(goals?.[k])&&goals[k]>0).map(k=>({key:k,amount:t[k].sum,target:goals[k],missing:t[k].missing,ratio:Math.min(1,t[k].sum/goals[k])}));const complete=dimensions.filter(x=>!x.missing);return {dimensions,score:complete.length===dimensions.length&&complete.length&&entries.length?Math.round(100*complete.reduce((s,x)=>s+x.ratio,0)/complete.length):null,coverage:dimensions.length?complete.length/dimensions.length:0}}
export function tabLedger(entries,target){const exact=tabs(totals(entries).kcal.sum,target);return {exact,used:exact===null?null:Math.round(exact+Number.EPSILON*4),remaining:exact===null?null:20-Math.round(exact+Number.EPSILON*4),calorieErrorMax:target?target/40:null}}
export function distributeTabs(entries,target){let total=0,previous=0;return entries.map(e=>{if(!positive(e.nutrients?.kcal)||!positive(target)||target===0)return null;total+=e.nutrients.kcal;const now=Math.round(total/target*20+Number.EPSILON*4);const allocated=now-previous;previous=now;return allocated})}

// Food-specific portion amounts are in the source's stated nutrition basis (g or mL).
export function foodTitle(name){return String(name||'Unnamed food').trim().toLocaleLowerCase('en').replace(/(^|[\s,(/&-])(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase('en')).replace(/\b(?:Usda|Bbq|Gmo|Msg|Uht|Dha|Epa|Ipa)\b/g,m=>m.toUpperCase())}
const quantity=x=>{const n=typeof x==='number'?x:typeof x==='string'&&x.trim()?Number(x):NaN;return Number.isFinite(n)&&n>0?n:null};
const unitOf=x=>/^(ml|millilit(?:er|re)s?)$/i.test(String(x||'').trim())?'mL':/^(g|grams?)$/i.test(String(x||'').trim())?'g':null;
export function foodPortions(food){
 const unit=food.basisUnit==='mL'?'mL':'g',out=[],seen=new Set();
 for(const p of Array.isArray(food.portions)?food.portions:[]){const amount=quantity(p?.amount),label=String(p?.label||'').trim().slice(0,180);if(!amount||!label||/quantity not specified|not specified|^undetermined$/i.test(label)||p.unit!==unit)continue;const key=label.toLowerCase()+'|'+amount;if(seen.has(key))continue;seen.add(key);out.push({label,amount,unit,kind:p.kind==='label'?'label':p.kind==='package'?'package':'source'})}
 const fallback={label:'100 '+unit+' (Reference Portion)',amount:100,unit,kind:'reference'};
 if(!out.length)return [fallback];return [...out,fallback];
}
export function fdcPortions(p){
 const out=[];for(const q of p.foodPortions||[]){const weight=quantity(q.gramWeight);if(!weight)continue;const desc=String(q.portionDescription||'').trim(),modifier=String(q.modifier||'').trim(),measure=String(q.measureUnit?.name||q.measureUnit?.abbreviation||'').trim();
 let label=desc;if(!label){const name=measure&&!/^(undetermined|none|not available)$/i.test(measure)?measure:modifier&&!/^\d+$/.test(modifier)?modifier:'';if(name)label=(quantity(q.amount)||1)+' '+name+(measure&&name===measure&&modifier&&!/^\d+$/.test(modifier)&&modifier!==measure?' ('+modifier+')':'')}
 if(label)out.push({label,amount:weight,unit:'g',kind:'source'})
 }return out;
}
export function offPortions(p){
 const label=String(p.serving_size||'').trim(),match=label.match(/(\d+(?:[.,]\d+)?)\s*(ml|g)\b/i),explicit=unitOf(p.serving_quantity_unit),packUnit=unitOf(p.product_quantity_unit),labelUnit=unitOf(match?.[2]);
 const basisUnit=packUnit||explicit||labelUnit||'g',out=[];
 const serving=quantity(p.serving_quantity)??quantity(match?.[1]?.replace(',','.'));
 if(serving&&(explicit||labelUnit)===basisUnit&&(!explicit||!labelUnit||explicit===labelUnit))out.push({label:label||serving+' '+basisUnit,amount:serving,unit:basisUnit,kind:'label'});
 const pack=quantity(p.product_quantity);if(pack&&packUnit===basisUnit&&pack!==serving)out.push({label:'1 Package ('+pack+' '+basisUnit+')',amount:pack,unit:basisUnit,kind:'package'});
 return {basisUnit,portions:out};
}
export function servingFacts(food,serving,count,target){const n=portion(food.nutrients,serving.amount*count);return {nutrients:n,tabs:tabs(n.kcal,target),amount:serving.amount*count}}
