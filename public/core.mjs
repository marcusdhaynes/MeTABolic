export const ENGINE_VERSION='tab-adaptive-4.0';
export const NUTRIENTS=['kcal','protein','carbs','fat','fiber','sugar','saturatedFat','sodium','calcium','iron','magnesium','potassium','zinc','vitaminC','vitaminD','vitaminB12','folate','addedSugar',"vitaminA","vitaminE","vitaminK","thiamin","riboflavin","niacin","pantothenicAcid","vitaminB6","biotin","phosphorus","copper","manganese","selenium","iodine","choline","water","monounsaturatedFat","polyunsaturatedFat","transFat","chloride","fluoride","chromium","molybdenum","histidine","isoleucine","leucine","lysine","methionine","phenylalanine","threonine","tryptophan","valine","linoleicAcid","alphaLinolenicAcid"];
export function positive(x){return typeof x==='number'&&Number.isFinite(x)&&x>=0}
export function normalize(raw){return Object.fromEntries(NUTRIENTS.map(k=>[k,positive(raw[k])?raw[k]:null]))}
export function portion(raw,grams){if(!positive(grams)||grams===0)throw Error('Enter a positive portion');return Object.fromEntries(Object.entries(normalize(raw)).map(([k,v])=>[k,v===null?null:v*grams/100]))}
export const KCAL_PER_TAB=100;
export function tabs(kcal){return positive(kcal)?kcal/KCAL_PER_TAB:null}
const roundUnits=value=>Math.sign(value)*Math.round(Math.abs(value)+Number.EPSILON*Math.max(1,Math.abs(value))*4);
const tabScale=mode=>mode==='decimal'?10:1;
export function displayTabs(value){return typeof value!=='number'||!Number.isFinite(value)?'—':String(roundUnits(value*10)/10)}
// The main counter always displays the selected number of decimal places.
export function displayCounterTabs(value,mode='decimal'){
 if(typeof value!=='number'||!Number.isFinite(value))return '—';
 const scale=tabScale(mode),rounded=roundUnits(value*scale)/scale;
 return (Object.is(rounded,-0)?0:rounded).toFixed(mode==='decimal'?1:0);
}
// Migrate older journals once: tenths are the new default; subsequent explicit
// preferences, including whole TABs and hiding Reset, are respected everywhere.
export function counterPreferences(value={}){
 return {tabCounterVersion:1,tabMode:value?.tabCounterVersion===1&&value.tabMode==='whole'?'whole':'decimal',showDailyReset:value?.showDailyReset!==false};
}
export function resetDailyTabs(journal,date){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return 0;
 const foods=journal.foods||[],next=foods.filter(item=>item.date!==date),removed=foods.length-next.length;
 if(!removed)return 0;
 journal.foods=next;
 journal.intakeConfirmations=(journal.intakeConfirmations||[]).filter(item=>item.id!==date);
 return removed;
}
export function totals(entries){const out={};for(const k of NUTRIENTS){let sum=0,missing=0,correction=0;for(const e of entries){const v=e.nutrients?.[k];if(positive(v)){const y=v-correction,t=sum+y;correction=(t-sum)-y;sum=t}else missing++}out[k]={sum,missing}}return out}
export function dayKey(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')}
export function validEntry(e){return !!e&&typeof e.id==='string'&&typeof e.name==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&positive(e.grams)&&e.grams>0&&positive(e.nutrients?.kcal)}
export function estimateMET(met,kg,minutes){return [met,kg,minutes].every(positive)&&kg>0?met*3.5*kg*minutes/200:null}
export function fromOFF(p){const n=p.nutriments||{};return {id:String(p.code||''),name:foodTitle(p.product_name||p.product_name_en||'Unnamed product'),...offPortions(p),source:'Open Food Facts',reference:'https://world.openfoodfacts.org/product/'+encodeURIComponent(p.code||''),nutrients:normalize({kcal:positive(n['energy-kcal_100g'])?n['energy-kcal_100g']:positive(n['energy-kj_100g'])?n['energy-kj_100g']/4.184:positive(n.energy_100g)?n.energy_100g/4.184:null,protein:n.proteins_100g,carbs:n.carbohydrates_100g,fat:n.fat_100g,fiber:n.fiber_100g,sugar:n.sugars_100g,saturatedFat:n['saturated-fat_100g'],sodium:positive(n.sodium_100g)?n.sodium_100g*1000:null,calcium:positive(n.calcium_100g)?n.calcium_100g*1000:null,iron:positive(n.iron_100g)?n.iron_100g*1000:null,magnesium:positive(n.magnesium_100g)?n.magnesium_100g*1000:null,potassium:positive(n.potassium_100g)?n.potassium_100g*1000:null,zinc:positive(n.zinc_100g)?n.zinc_100g*1000:null,vitaminC:positive(n['vitamin-c_100g'])?n['vitamin-c_100g']*1000:null,vitaminD:positive(n['vitamin-d_100g'])?n['vitamin-d_100g']*1e6:null,vitaminB12:positive(n['vitamin-b12_100g'])?n['vitamin-b12_100g']*1e6:null,folate:positive(n['vitamin-b9_100g'])?n['vitamin-b9_100g']*1e6:null,addedSugar:n['added-sugars_100g'],...Object.fromEntries(Object.entries({
 vitaminE:'vitamin-e',thiamin:'vitamin-b1',riboflavin:'vitamin-b2',niacin:'vitamin-pp',pantothenicAcid:'pantothenic-acid',vitaminB6:'vitamin-b6',phosphorus:'phosphorus',copper:'copper',manganese:'manganese',chloride:'chloride',choline:'choline',
 vitaminA:'vitamin-a',vitaminK:'vitamin-k',biotin:'biotin',selenium:'selenium',iodine:'iodine',chromium:'chromium',fluoride:'fluoride',molybdenum:'molybdenum',
 transFat:'trans-fat',monounsaturatedFat:'monounsaturated-fat',polyunsaturatedFat:'polyunsaturated-fat',linoleicAcid:'linoleic-acid',alphaLinolenicAcid:'alpha-linolenic-acid'
}).map(([key,name])=>{
 const value=n[name+'_100g'];
 const factor=['vitaminA','vitaminK','biotin','selenium','iodine','chromium','fluoride','molybdenum'].includes(key)?1e6:name.endsWith('-fat')||key==='linoleicAcid'||key==='alphaLinolenicAcid'?1:1000;
 return [key,positive(value)?value*factor:null];
}))})}}
export function fromFDC(p){const map={1008:'kcal',1003:'protein',1005:'carbs',1004:'fat',1079:'fiber',2000:'sugar',1258:'saturatedFat',1093:'sodium'};const extended={"1099":["fluoride","UG"],"1051":["water","G"],"1087":["calcium","MG"],"1088":["chloride","MG"],"1089":["iron","MG"],"1090":["magnesium","MG"],"1091":["phosphorus","MG"],"1092":["potassium","MG"],"1095":["zinc","MG"],"1096":["chromium","UG"],"1098":["copper","MG"],"1100":["iodine","UG"],"1101":["manganese","MG"],"1102":["molybdenum","UG"],"1103":["selenium","UG"],"1106":["vitaminA","UG"],"1109":["vitaminE","MG"],"1114":["vitaminD","UG"],"1162":["vitaminC","MG"],"1165":["thiamin","MG"],"1166":["riboflavin","MG"],"1167":["niacin","MG"],"1170":["pantothenicAcid","MG"],"1175":["vitaminB6","MG"],"1176":["biotin","UG"],"1178":["vitaminB12","UG"],"1180":["choline","MG"],"1185":["vitaminK","UG"],"1190":["folate","UG"],"1210":["tryptophan","G"],"1211":["threonine","G"],"1212":["isoleucine","G"],"1213":["leucine","G"],"1214":["lysine","G"],"1215":["methionine","G"],"1217":["phenylalanine","G"],"1219":["valine","G"],"1221":["histidine","G"],"1235":["addedSugar","G"],"1257":["transFat","G"],"1292":["monounsaturatedFat","G"],"1293":["polyunsaturatedFat","G"],"1316":["linoleicAcid","G"],"1404":["alphaLinolenicAcid","G"]};const n={},energy={};for(const v of p.foodNutrients||[]){const id=Number(v.nutrientId??v.nutrient?.id);const key=map[id];const value=v.value??v.amount;const unit=(v.unitName??v.nutrient?.unitName??'').toUpperCase();if(positive(value)&&[1008,2047,2048].includes(id)&&unit==='KCAL')energy[id]=value;else if(id===1062&&positive(value)&&unit==='KJ')energy[id]=value/4.184;else if(extended[id]&&positive(value)&&unit.replace(/Μ|µ/,'U').replace('MCG','UG')===extended[id][1])n[extended[id][0]]=value;else if(key&&key!=='kcal'&&positive(value)&&unit===(key==='sodium'?'MG':'G'))n[key]=value}n.kcal=/branded/i.test(p.dataType||'')?(energy[1008]??energy[2048]??energy[2047]??energy[1062]):(energy[2048]??energy[1008]??energy[2047]??energy[1062]);return {id:String(p.fdcId),name:foodTitle(p.description||'Unnamed food'),basisUnit:'g',portions:fdcPortions(p),source:'USDA FoodData Central',reference:'https://fdc.nal.usda.gov/food-details/'+p.fdcId+'/nutrients',nutrients:normalize(n)}}

export const UNITS={kcal:'kcal',protein:'g',carbs:'g',fat:'g',fiber:'g',sugar:'g',saturatedFat:'g',sodium:'mg',calcium:'mg',iron:'mg',magnesium:'mg',potassium:'mg',zinc:'mg',vitaminC:'mg',vitaminD:'µg',vitaminB12:'µg',folate:'µg',addedSugar:'g',vitaminA:"µg",vitaminE:"mg",vitaminK:"µg",thiamin:"mg",riboflavin:"mg",niacin:"mg",pantothenicAcid:"mg",vitaminB6:"mg",biotin:"µg",phosphorus:"mg",copper:"mg",manganese:"mg",selenium:"µg",iodine:"µg",choline:"mg",water:"g",monounsaturatedFat:"g",polyunsaturatedFat:"g",transFat:"g",chloride:"mg",chromium:"µg",molybdenum:"µg",histidine:"g",isoleucine:"g",leucine:"g",lysine:"g",methionine:"g",phenylalanine:"g",threonine:"g",tryptophan:"g",valine:"g",linoleicAcid:"g",alphaLinolenicAcid:"g"};
export const QUALITY_KEYS=['protein','fiber','calcium','iron','magnesium','potassium','zinc','vitaminC','vitaminD','vitaminB12','folate'];
export function nutritionCoverage(entries,goals){const t=totals(entries);const dimensions=QUALITY_KEYS.filter(k=>positive(goals?.[k])&&goals[k]>0).map(k=>({key:k,amount:t[k].sum,target:goals[k],missing:t[k].missing,ratio:Math.min(1,t[k].sum/goals[k])}));const complete=dimensions.filter(x=>!x.missing);return {dimensions,score:complete.length===dimensions.length&&complete.length&&entries.length?Math.round(100*complete.reduce((s,x)=>s+x.ratio,0)/complete.length):null,coverage:dimensions.length?complete.length/dimensions.length:0}}
// Preserve measured energy; only quantize for presentation. Never treat an unknown food as zero.
export function tabLedger(entries,target,mode='whole'){
 const energy=totals(entries).kcal,scale=tabScale(mode),exact=energy.missing?null:tabs(energy.sum),allowanceExact=positive(target)&&target>0?tabs(target):null;
 const allowanceUnits=allowanceExact===null?null:roundUnits(allowanceExact*scale);
 const units=exact===null?null:roundUnits(exact*scale);
 const used=units===null?null:units/scale;
 return {exact,used,allowanceExact,allowance:allowanceUnits===null?null:allowanceUnits/scale,remaining:units===null||allowanceUnits===null?null:(allowanceUnits-units)/scale,remainingExact:exact===null||allowanceExact===null?null:allowanceExact-exact,calorieErrorMax:KCAL_PER_TAB/(2*scale)};
}
// Largest-remainder allocation minimizes item rounding error while preserving the daily sum.
// Stable entry IDs break ties independently of visual sort order. Portions remain unrounded.
export function distributeTabs(entries,target,mode='whole'){
 const scale=tabScale(mode),ledger=tabLedger(entries,target,mode);
 if(ledger.used===null)return entries.map(()=>null);
 const rows=entries.map((e,i)=>{
  const exact=tabs(e.nutrients.kcal,target)*scale,base=Math.floor(exact);
  return {i,id:String(e.id??i),base,fraction:exact-base};
 });
 const units=roundUnits(ledger.used*scale),floorSum=rows.reduce((sum,r)=>sum+r.base,0);
 const count=Math.max(0,Math.min(rows.length,units-floorSum));
 const result=rows.map(r=>r.base);
 rows.sort((a,b)=>b.fraction-a.fraction||(a.id<b.id?-1:a.id>b.id?1:a.i-b.i));
 for(let i=0;i<count;i++)result[rows[i].i]++;
 return result.map(n=>n/scale);
}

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

// Contextual contribution to user-selected nutrient targets. Missing inputs never
// become zero, and nutrient contributions never alter food energy or TAB cost.
export function nutrientFit(entries,goals,candidate){
 const t=totals(entries);
 return QUALITY_KEYS.flatMap(key=>{
  const goal=goals?.[key],amount=candidate?.[key];
  if(!positive(goal)||!goal||!positive(amount)||!amount||t[key].missing)return [];
  const gap=Math.max(0,goal-t[key].sum);
  if(!gap)return [];
  const contribution=Math.min(gap,amount);
  return [{key,contribution,gap,goal,fraction:contribution/gap}];
 }).sort((a,b)=>b.fraction-a.fraction||a.key.localeCompare(b.key));
}

export function foodUnits(food,system='metric'){
 const basis=food.basisUnit==='mL'?'mL':'g',source=foodPortions(food).filter(p=>p.kind!=='reference').map((p,i)=>({...p,key:'portion:'+i}));
 const mass=[['g','Gram (g)',1],['kg','Kilogram (kg)',1000],['mg','Milligram (mg)',.001],['oz','Ounce (oz)',28.349523125],['lb','Pound (lb)',453.59237]];
 const volume=[['ml','Milliliter (mL)',1],['l','Liter (L)',1000],['tsp-metric','Metric Teaspoon (5 mL)',5],['tbsp-metric','Metric Tablespoon (15 mL)',15],['cup-metric','Metric Cup (250 mL)',250],['floz','US Fluid Ounce (fl oz)',29.5735295625],['tsp','US Teaspoon',4.92892159375],['tbsp','US Tablespoon',14.78676478125],['cup','US Cup',236.5882365],['pt','US Pint',473.176473],['qt','US Quart',946.352946],['gal','US Gallon',3785.411784],['floz-uk','UK Fluid Ounce',28.4130625],['pt-uk','UK Pint',568.26125],['qt-uk','UK Quart',1136.5225],['gal-uk','UK Gallon',4546.09]];
 const units=[...mass.map(([key,label,amount],i)=>({key,label,amount,dimension:'g',system:i<3?'metric':'imperial'})),...volume.map(([key,label,amount],i)=>({key,label,amount,dimension:'mL',system:i<5?'metric':'imperial'}))].map(u=>{if(u.dimension===basis)return {...u,unit:basis,kind:'measurement'};const knownCup=basis==='g'&&u.key==='cup'?source.find(p=>/^1\s+cup(?:\s*\(.*\))?$/i.test(p.label)):null,knownTbsp=basis==='g'&&u.key==='tbsp'?source.find(p=>/^1\s+(?:tbsp|tablespoon)(?:\s*\(.*\))?$/i.test(p.label)):null,knownTsp=basis==='g'&&u.key==='tsp'?source.find(p=>/^1\s+(?:tsp|teaspoon)(?:\s*\(.*\))?$/i.test(p.label)):null,known=knownCup||knownTbsp||knownTsp;if(known)return {...u,amount:known.amount,unit:basis,kind:'measurement'};const density=typeof food.density==='number'&&Number.isFinite(food.density)&&food.density>0?food.density:null;return {...u,amount:density?(basis==='g'?u.amount*density:u.amount/density):null,unit:basis,kind:density?'measurement':'conversion-required'}});
 return [...source,...units.filter(x=>x.system===system&&x.amount!==null),...units.filter(x=>x.system!==system&&x.amount!==null),...units.filter(x=>x.amount===null&&x.system===system),...units.filter(x=>x.amount===null&&x.system!==system)];
}
// Source-specific servings (slice, item, package) remain available when they
// do not advertise an opposite-system measurement.
export function foodSearchUnits(food,system='metric'){
 const opposite=system==='imperial'?/(?:^|[^a-z])(?:mg|g|kg|ml|l|grams?|kilograms?|milligrams?|liters?|litres?|milliliters?|millilitres?|metric)(?![a-z])/i:/(?:^|[^a-z])(?:oz|lb|lbs|fl oz|ounces?|pounds?|us|uk|pints?|gallons?|quarts?)(?![a-z])/i;
 return foodUnits(food,system).filter(u=>u.system?u.system===system:!opposite.test(u.label)&&(system!=='metric'||/metric/i.test(u.label)||!/(?:^|[^a-z])(?:cups?|tbsp|tsp|tablespoons?|teaspoons?)(?![a-z])/i.test(u.label)));
}
export function displayFoodAmount(amount,basis,system='metric'){
 const unit=system==='imperial'?(basis==='mL'?'fl oz':'oz'):(basis==='mL'?'mL':'g'),factor=unit==='oz'?28.349523125:unit==='fl oz'?29.5735295625:1;
 return {value:amount/factor,unit,factor};
}
export function foodQuantity(food,count,key,system='metric',equivalent=null){
 const n=Number(count);let p=foodUnits(food,system).find(x=>x.key===key);if(p?.kind==='conversion-required'){const value=Number(equivalent);if(!Number.isFinite(value)||value<=0)throw Error('Enter the measured '+p.unit+' per '+p.label+'.');p={...p,amount:value,kind:'measured'}}
 if(!p||!Number.isFinite(n)||n<=0||!Number.isFinite(p.amount)||p.amount<=0||!Number.isFinite(n*p.amount)||n*p.amount>1e7)throw Error('Choose a valid positive food quantity.');
 return {amount:n*p.amount,portion:p,count:n};
}
