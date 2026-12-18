// The model runs locally; no meal images are uploaded. Similarity is relative
// to the supplied vocabulary, not a calibrated probability or measured weight.
import {normalize,portion,validEntry} from './core.mjs';
export const FOOD_LABELS=Object.freeze(('rice|fried rice|brown rice|white rice|rice and beans|rice with chicken|nasi goreng|nasi padang|nasi uduk|rendang|satay|gado gado|soto soup|bakso|mie goreng|ramen|pho|pad thai|biryani|curry|chicken curry|butter chicken|dal|naan|tandoori chicken|kebab|shawarma|falafel|hummus|tabbouleh|kofta|grilled chicken breast|fried chicken|roast chicken|grilled steak|beef stew|ground beef|pork chop|bacon|sausage|salmon|grilled fish|fried fish|shrimp|tuna|sushi|sashimi|fish and chips|scrambled eggs|fried egg|boiled egg|omelette|tofu|tempeh|beans|lentils|chickpeas|broccoli|cauliflower|carrots|green beans|peas|spinach|lettuce salad|cucumber|tomato|avocado|potato|mashed potatoes|french fries|sweet potato|corn|mushrooms|roasted vegetables|mixed vegetables|pasta|spaghetti bolognese|macaroni and cheese|lasagna|noodles|pizza|hamburger|cheeseburger|sandwich|grilled cheese sandwich|hot dog|tacos|burrito|quesadilla|nachos|enchiladas|spring rolls|dumplings|fried wontons|bread|toast|bagel|croissant|pancakes|waffles|oatmeal|cereal|yogurt|milk|cheese|fruit salad|apple|banana|orange|grapes|strawberries|watermelon|mango|pineapple|nuts|peanut butter|chocolate|cake|brownie|cookie|donut|ice cream|pudding|soup|lentil soup|tomato soup|chicken soup|salad|caesar salad|coleslaw|smoothie|coffee|tea|juice|water|soda|oil or dressing|sauce|empty plate|non-food object').split('|'));
export const COMPONENT_LABELS=Object.freeze(('white rice|brown rice|fried rice|grilled chicken breast|fried chicken|roast chicken|grilled steak|ground beef|pork chop|bacon|sausage|salmon|grilled fish|fried fish|shrimp|tuna|scrambled eggs|fried egg|boiled egg|tofu|tempeh|beans|lentils|chickpeas|broccoli|cauliflower|carrots|green beans|peas|spinach|lettuce salad|cucumber|tomato|avocado|potato|mashed potatoes|french fries|sweet potato|corn|mushrooms|roasted vegetables|pasta|noodles|bread|toast|cheese|apple|banana|orange|grapes|strawberries|watermelon|mango|pineapple|nuts|oil or dressing|sauce|empty plate|non-food object').split('|'));
const nonFood=new Set(['empty plate','non-food object']);
let loading;
async function loadModel(progress){
 if(!loading)loading=(async()=>{
  const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
  env.allowLocalModels=false;env.backends.onnx.wasm.numThreads=1;
  return pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{quantized:true,revision:'4c1807b705b1d015fb032789cc4d221b23025a6f',progress_callback:progress});
 })().catch(e=>{loading=null;throw e});
 return loading;
}
export function rankVisualMatches(predictions,limit=6){
 const best=new Map();
 for(const p of predictions||[]){if(typeof p?.label!=='string'||!FOOD_LABELS.includes(p.label)||!Number.isFinite(p.score)||p.score<0||p.score>1)continue;best.set(p.label,Math.max(best.get(p.label)||0,p.score))}
 const ranked=[...best].map(([label,score])=>({label,score})).sort((a,b)=>b.score-a.score||a.label.localeCompare(b.label));
 const food=ranked.filter(p=>!nonFood.has(p.label));
 const uncertain=!food.length||nonFood.has(ranked[0]?.label)||food[0].score<.55||food.length>1&&food[0].score-food[1].score<.2;
 return {candidates:food.slice(0,limit),uncertain,nonFood:nonFood.has(ranked[0]?.label)};
}
export async function recognizeMeal(file,progress=()=>{}){
 if(!file?.type?.startsWith('image/')||file.size>15*1024*1024)throw Error('Choose an image under 15 MB.');
 const classifier=await loadModel(progress);
 const url=URL.createObjectURL(file);
 try{
  progress({status:'analyzing',detail:'Recognizing the whole meal'});
  const result=rankVisualMatches(await classifier(url,FOOD_LABELS,{hypothesis_template:'a photograph of {}'}));
  // Independent, overlapping regions help surface multiple visible foods.
  // Crops are evidence for suggestions, not segmentation or portion measurement.
  const components=new Map();
  if(!result.nonFood&&typeof createImageBitmap==='function'){
   let bitmap;try{bitmap=await createImageBitmap(file);const w=bitmap.width,h=bitmap.height;
    if(w>=160&&h>=160){const canvas=document.createElement('canvas');canvas.width=canvas.height=224;const ctx=canvas.getContext('2d');
     const regions=[[0,0],[.4,0],[0,.4],[.4,.4]];
     for(let i=0;i<regions.length;i++){const [x,y]=regions[i];progress({status:'analyzing',detail:'Checking ingredient regions '+(i+1)+' / '+regions.length});
      ctx.drawImage(bitmap,Math.round(w*x),Math.round(h*y),Math.round(w*.6),Math.round(h*.6),0,0,224,224);
      const crop=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));if(!crop)continue;
      const cropURL=URL.createObjectURL(crop);
      try{const predictions=await classifier(cropURL,COMPONENT_LABELS,{hypothesis_template:'a close-up photograph of {}'});const ranked=rankVisualMatches(predictions,2);
       if(!ranked.nonFood&&ranked.candidates[0]?.score>=.23){for(const p of ranked.candidates.filter((p,i)=>i===0||ranked.candidates[0].score-p.score<.12)){const prior=components.get(p.label)||0;components.set(p.label,Math.max(prior,p.score))}}
      }finally{URL.revokeObjectURL(cropURL)}
     }
    }
   }catch{/* The whole-image prediction is still usable. */}finally{bitmap?.close()}
  }
  return {...result,components:[...components].map(([label,score])=>({label,score})).sort((a,b)=>b.score-a.score).slice(0,8)};
 }finally{URL.revokeObjectURL(url)}
}
export function resizeIngredient(item,amount){
 if(!validEntry(item)||!Number.isFinite(amount)||amount<=0)throw Error('Enter a positive quantity.');
 const ratio=amount/item.grams,nutrients=normalize(Object.fromEntries(Object.entries(item.nutrients).map(([k,v])=>[k,v==null?null:v*ratio])));
 return {...item,grams:amount,nutrients,servings:item.serving?.amount>0?amount/item.serving.amount:1};
}
export function replaceIngredient(item,food,amount){
 const unit=food.basisUnit==='mL'?'mL':'g';
 if(!Number.isFinite(amount)||amount<=0||!Number.isFinite(food.nutrients?.kcal))throw Error('Choose a catalog food and positive amount.');
 return {...item,name:food.name,source:food.source,reference:food.reference??'',brand:food.brand||'',restaurant:food.restaurant||'',otherSource:food.otherSource||'',stores:food.stores||[],storeTags:food.storeTags||[],brandTags:food.brandTags||[],countries:food.countries||[],market:food.market||'',barcode:food.barcode||'',aliases:food.aliases||[],estimated:!!food.estimated,grams:amount,basisUnit:unit,portions:food.portions||[],serving:{label:'Custom Portion',amount,unit,kind:'reference'},servings:1,nutrients:portion(food.nutrients,amount)};
}
export function ingredientSymbol(name){
 const n=String(name).toLowerCase();
 for(const [r,s] of [[/rice|nasi|biryani/,'🍚'],[/chicken|poultry/,'🍗'],[/beef|steak|pork|meat/,'🥩'],[/fish|salmon|tuna/,'🐟'],[/shrimp/,'🍤'],[/broccoli/,'🥦'],[/carrot/,'🥕'],[/egg/,'🥚'],[/bread|toast|naan/,'🍞'],[/pasta|noodle|spaghetti/,'🍝'],[/salad|lettuce|spinach/,'🥬'],[/tomato/,'🍅'],[/potato|fries/,'🥔'],[/cheese/,'🧀'],[/milk|yogurt/,'🥛'],[/apple/,'🍎'],[/banana/,'🍌'],[/beans|lentil/,'🫘'],[/oil|sauce|dressing/,'🫗']])if(r.test(n))return s;
 return '🍽️';
}
