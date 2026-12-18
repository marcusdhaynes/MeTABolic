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
// Match prepared dishes before their components; use a layered pictogram for
// mixed foods rather than pretending that every catalog entry is one ingredient.
const normalizedFoodName=name=>' '+String(name??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
const aliasPattern=words=>new RegExp('(?:^| )(?:'+words.split('|').map(w=>{
 const key=normalizedFoodName(w).trim();return key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+(/[a-z]$/.test(key)?'(?:s|es)?':'');
}).join('|')+')(?: |$)','u');
const iconRules=rows=>rows.map(([symbol,words,accent=''])=>({symbol,accent,pattern:aliasPattern(words)}));
// The priority list covers compound food names, branded foods and meaningful
// preparations even when labels insert a comma or use an inflected word.
const compoundIcons=iconRules([
 ['🥗','pasta salad|macaroni salad|noodle salad|spaghetti salad|orzo salad|salad pasta|salad macaroni|ensalada de pasta|salad makaroni|salad pasta fusilli','🍝'],
 ['🥗','potato salad|salad potato|kartoffelsalat|salad kentang|olivier salad|russian salad','🥔'],
 ['🥗','fruit salad|salad fruit|ensalada de frutas|salad buah|macedonia de frutas','🍓'],
 ['🥗','chicken salad|salad chicken|caesar salad|salad ayam','🍗'],
 ['🥗','tuna salad|salad tuna|salmon salad|seafood salad|salad ikan','🐟'],
 ['🥗','egg salad|salad egg|salad telur','🥚'],
 ['🥗','bean salad|salad bean|chickpea salad|lentil salad','🫘'],
 ['🥗','rice salad|salad rice|quinoa salad|couscous salad','🍚'],
 ['🥗','greek salad|caprese salad|tomato salad|salad tomato|fattoush','🍅'],
 ['🥗','coleslaw|cole slaw|cabbage salad|salad cabbage|krautsalat','🥬'],
 ['🫗','salad dressing|dressing salad|ranch dressing|caesar dressing|vinaigrette|italian dressing|thousand island|pasta sauce|pizza sauce|tomato sauce|pesto sauce|marinara|gravy|fish sauce|soy sauce|hot sauce|chili sauce|teriyaki sauce|oyster sauce|barbecue sauce|bbq sauce'],
 ['🥪','salad sandwich|chicken salad sandwich|tuna salad sandwich|egg salad sandwich|club sandwich|blt|grilled cheese|cheese sandwich|peanut butter sandwich|pbj|pb and j','🧀'],
 ['🥪','chicken sandwich|fried chicken sandwich|chicken sub|chicken panini','🍗'],
 ['🥪','tuna sandwich|fish sandwich|salmon sandwich','🐟'],
 ['🍔','big mac|whopper|double cheeseburger|double hamburger|quarter pounder|cheeseburger|hamburger|slider'],
 ['🍔','veggie burger|plant based burger|bean burger|vegan burger','🥬'],
 ['🍔','chicken burger|chicken sandwich burger','🍗'],
 ['🍕','pepperoni pizza|sausage pizza|meat pizza','🥩'],
 ['🍕','cheese pizza|margherita pizza|four cheese pizza','🧀'],
 ['🍕','vegetable pizza|veggie pizza|mushroom pizza','🍄'],
 ['🍝','mac and cheese|macaroni and cheese|macaroni cheese|cheese pasta|fettuccine alfredo|pasta alfredo','🧀'],
 ['🍝','spaghetti bolognese|spaghetti meatballs|spaghetti with meatballs|pasta meat sauce|lasagna|bolognese','🥩'],
 ['🍜','chicken noodle soup|chicken ramen|chicken pho|chicken noodle','🍗'],
 ['🍜','beef noodle soup|beef ramen|beef pho|mie bakso','🥩'],
 ['🍜','seafood noodle|seafood ramen|shrimp noodle|shrimp ramen|pad thai','🍤'],
 ['🥣','tomato soup|soup tomato|gazpacho','🍅'],
 ['🥣','chicken soup|soup chicken|chicken broth|soto ayam','🍗'],
 ['🥣','mushroom soup|cream of mushroom','🍄'],
 ['🥣','vegetable soup|minestrone|vegetable broth','🥕'],
 ['🥣','lentil soup|split pea soup|bean soup','🫘'],
 ['🍚','fried rice|rice fried|nasi goreng|nasi goreng ayam|chicken fried rice|arroz frito','🍳'],
 ['🍚','chicken rice|rice with chicken|hainanese chicken rice|arroz con pollo|nasi ayam|chicken biryani','🍗'],
 ['🍚','rice and beans|beans and rice|rice with beans|arroz con frijoles','🫘'],
 ['🍚','coconut rice|nasi uduk|nasi lemak','🥥'],
 ['🍛','chicken curry|butter chicken|chicken tikka masala|tandoori chicken|kari ayam','🍗'],
 ['🍛','beef curry|beef rendang|rendang sapi','🥩'],
 ['🍛','vegetable curry|chana masala|dal makhani','🫘'],
 ['🍱','fish and chips|fried fish with fries','🍟'],
 ['🍤','shrimp fried|fried shrimp|tempura shrimp|ebi tempura'],
 ['🍗','fried chicken|chicken nuggets|chicken tenders|chicken wings|rotisserie chicken|grilled chicken|ayam goreng|ayam bakar|kfc'],
 ['🥩','meatball|meatballs|beef patty|beef jerky|roast beef|corned beef|meatloaf|roast pork'],
 ['🥓','pork belly|crispy bacon|bacon bits'],
 ['🥚','egg white|egg yolk|boiled egg|hard boiled egg|soft boiled egg'],
 ['🍳','fried egg|omelette|omelet|scrambled egg|eggs benedict|shakshuka'],
 ['🍠','sweet potato|sweet potatoes|ubi jalar|batata|kamote'],
 ['🥔','mashed potato|mashed potatoes|potato wedges|hash brown|baked potato|potato chip|potato crisp'],
 ['🥜','peanut butter|almond butter|cashew butter|nut butter'],
 ['🧈','butter spread|salted butter|unsalted butter|ghee'],
 ['🧀','cream cheese|cottage cheese|cheese spread|cheese curds'],
 ['🥛','chocolate milk|milk chocolate drink|cocoa milk|chocolate shake','🍫'],
 ['🥛','strawberry milk|strawberry shake|strawberry yogurt','🍓'],
 ['🥛','banana milk|banana shake|banana smoothie','🍌'],
 ['🥛','soy milk|soymilk|almond milk|oat milk|rice milk|plant milk','🌾'],
 ['🥥','coconut milk|coconut cream|santan'],
 ['🍦','ice cream|icecream|frozen yogurt|gelato|sorbet|soft serve',''],
 ['🍰','cheesecake|cheese cake|tiramisu|pound cake|sponge cake|layer cake'],
 ['🧁','cupcake|muffin|fairy cake'],
 ['🍫','milk chocolate|dark chocolate|white chocolate|chocolate bar|kit kat|kitkat|snickers|toblerone|twix'],
 ['🍪','chocolate chip cookie|chocolate biscuit|oreo|cookie dough'],
 ['🍩','doughnut|donut|krispy kreme'],
 ['🍮','creme brulee|caramel custard|rice pudding|flan|panna cotta'],
 ['🥧','apple pie|apple tart','🍎'],
 ['🥧','pumpkin pie|pumpkin tart','🎃'],
 ['🥞','french toast|pancake|crepe|blini',''],
 ['🥣','overnight oats|oatmeal|rolled oats|porridge|congee|bubur ayam|granola bowl','🌾'],
 ['🧋','bubble tea|milk tea|boba tea|boba|thai tea|teh tarik'],
 ['☕','iced coffee|coffee latte|cafe latte|cappuccino|espresso|mocha|cold brew|americano|macchiato'],
 ['🍵','green tea|matcha latte|black tea|herbal tea|iced tea|tea drink'],
 ['🧃','orange juice|juice orange|jus jeruk','🍊'],
 ['🧃','apple juice|juice apple','🍎'],
 ['🧃','grape juice|juice grape','🍇'],
 ['🧃','mango juice|mango smoothie|jus mangga','🥭'],
 ['🥤','energy drink|sport drink|sports drink|red bull|monster energy|coca cola|coke zero|diet coke|pepsi|sprite|fanta|root beer'],
 ['💧','coconut water|sparkling water|mineral water|air mineral|seltzer'],
 ['🧂','baking soda|baking powder|sea salt|table salt|garlic salt|onion powder'],
 ['🍯','maple syrup|golden syrup|agave syrup|corn syrup|honey'],
 ['🫗','olive oil|vegetable oil|canola oil|sesame oil|coconut oil|sunflower oil|avocado oil|cooking oil|fish oil'],
 ['🍮','protein pudding|custard pudding'],
 ['🥤','protein shake|whey protein|protein powder|meal replacement|electrolyte drink'],
 ['🍫','protein bar|granola bar|cereal bar|energy bar'],
 ['🍿','popcorn|caramel corn'],
]);
const dishIcons=iconRules([
 ['🥪','sandwich|submarine|panini|toastie|bánh mì|banh mi|po boy|baguette sandwich'],
 ['🍕','pizza|pide|calzone|lahmacun|بيتزا|پیتزا'],
 ['🍔','burger|hamburger|cheeseburger|hamburguesa|برغر|برجر|همبرگر'],
 ['🌭','hot dog|frankfurter|corn dog|bratwurst'],
 ['🌮','taco|quesadilla|tostada|nachos|chalupa'],
 ['🌯','burrito|shawarma|wrap|enchilada|fajita|durum|doner|شاورما|دونر'],
 ['🥗','salad|gado gado|tabbouleh|ensalada|salade|salata|سلطة|سالاد|サラダ'],
 ['🥘','paella|risotto|jambalaya|tagine|ratatouille|casserole|hotpot|hot pot|pot pie|moussaka|goulash'],
 ['🍲','soup|soto|broth|bouillon|stew|chowder|borscht|sup|sop|شوربة|آش|سوپ|sopa|potage|汤|スープ'],
 ['🍛','curry|rendang|tikka|dal|dahl|korma|vindaloo|masala|gul ai|gulai|kari|kare|カレー'],
 ['🍣','sushi|sashimi|maki|nigiri|temaki|kimbap|gimbap|寿司|すし|김밥'],
 ['🍱','bento|obento|nasi kotak|dosirak|弁当'],
 ['🥟','dumpling|gyoza|wonton|pierogi|samosa|momo|dim sum|siomay|pangsit|baozi|bao bun|餃子|饺子|만두'],
 ['🍜','ramen|pho|mie|mi goreng|noodle|laksa|bakso|udon|soba|lo mein|chow mein|bihun|vermicelli|kwetiau|japchae|ramyeon|jjajangmyeon|ラーメン|うどん|面条|拉面|라면'],
 ['🍝','pasta|spaghetti|macaroni|penne|fettuccine|ravioli|linguine|fusilli|rigatoni|gnocchi|tortellini|tagliatelle|makaroni|spageti|ماکارونی|معكرونة'],
 ['🍙','onigiri|rice ball|おにぎり'],
 ['🍚','rice|nasi|biryani|beras|arroz|pilaf|pilau|pulao|polow|tahdig|kabsa|mandi|bibimbap|bibim bap|رز|ارز|أرز|برنج|米饭|ご飯|밥'],
 ['🍢','satay|sate|kebab|kofta|skewer|yakitori|souvlaki|shish|کباب|كباب'],
 ['🧆','falafel|hummus|houmous|fritter|perkedel|فلافل|حمص'],
 ['🥣','porridge|cereal|muesli|granola|oats|bubur|grits|cream of wheat'],
 ['🥞','pancake|crepe|blini|martabak manis|apam balik'],
 ['🧇','waffle|stroopwafel'],
 ['🥐','croissant|danish|pain au chocolat|pastry|puff pastry'],
 ['🥯','bagel'],
 ['🥨','pretzel|breadstick|cracker'],
 ['🥖','baguette|ciabatta|focaccia|french bread|sourdough'],
 ['🫓','naan|pita|flatbread|tortilla|roti|chapati|paratha|lavash|injera|pappadam|poppadom|arepa|pupusa|tostada|نان|خبز'],
 ['🍞','bread|toast|bun|loaf|roll|brioche|roti tawar|pan|pain'],
 ['🍟','french fries|fries|frites|chips|crisps|keripik|kentang goreng'],
 ['🍩','doughnut|donut|churro|beignet'],
 ['🥧','pie|tart|galette|empanada|pastel'],
 ['🍰','cake|brownie|baklava|brownies|kue|bika ambon|mud cake'],
 ['🍪','cookie|biscuit|shortbread|biscotti|nastar|wafer'],
 ['🍦','ice cream|gelato|sorbet|popsicle|es krim|es lilin'],
 ['🍧','shaved ice|snow cone|bingsu|kakigori|es campur|es teler|cendol'],
 ['🍮','pudding|custard|flan|jelly dessert|agar agar|puding'],
 ['🍬','candy|caramel|toffee|gummy|marshmallow|permen|licorice|fudge|lollipop'],
 ['🍫','chocolate|cocoa|cacao|cokelat|coklat|شوكولاتة'],
 ['🍯','honey|syrup|jam|jelly|marmalade|preserves|madu'],
 ['🧋','boba|bubble tea|milk tea'],
 ['☕','coffee|espresso|latte|cappuccino|kopi|قهوة|قهوه|咖啡'],
 ['🍵','tea|matcha|teh|chai|چای|شاي|茶'],
 ['🧃','juice|smoothie|nectar|jus|zumo|jugo|عصير|آبمیوه'],
 ['🥤','soda|cola|soft drink|lemonade|iced drink|sarsaparilla|tonic|milkshake'],
 ['💧','water|eau|agua|آب|ماء|水'],
 ['🍺','beer|lager|ale|stout|pilsner'],
 ['🍷','wine|merlot|cabernet|chardonnay'],
 ['🍸','cocktail|martini|margarita|mojito'],
 ['🍶','sake|soju|rice wine'],
 ['🍳','omelette|omelet|scrambled egg|frittata|quiche'],
 ['🥚','egg|telur|huevo|œuf|oeuf|بيض|تخم مرغ|卵'],
 ['🥓','bacon|pancetta|prosciutto|ham'],
 ['🌭','sausage|bratwurst|chorizo|salami|pepperoni|sosis|kielbasa'],
 ['🍗','chicken|poultry|ayam|turkey|duck|goose|quail|pollo|poulet|دجاج|مرغ|鸡肉|닭고기'],
 ['🥩','beef|steak|pork|meat|lamb|mutton|veal|venison|bison|daging|carne|bœuf|boeuf|لحم|گوشت|牛肉'],
 ['🍤','shrimp|prawn|udang|camaron|gamba|crevette|虾|えび'],
 ['🦞','lobster|crayfish|crawfish|langoustine'],
 ['🦀','crab|kepiting|surimi'],
 ['🦪','oyster|mussel|clam|scallop|cockle|kerang'],
 ['🦑','squid|calamari|octopus|cuttlefish|cumi|gurita'],
 ['🐟','fish|salmon|tuna|ikan|cod|tilapia|sardine|mackerel|trout|herring|anchovy|snapper|halibut|catfish|eel|barramundi|lele|tenggiri|tongkol|pescado|poisson|سمك|ماهی|鱼'],
 ['🧈','butter|margarine|ghee|mentega'],
 ['🧀','cheese|keju|cheddar|mozzarella|parmesan|feta|brie|gouda|ricotta|halloumi|paneer|gruyere|manchego|queso|fromage|جبن|پنیر'],
 ['🥛','milk|yogurt|yoghurt|kefir|susu|cream|buttermilk|lait|leche|حليب|شیر'],
 ['🫘','bean|lentil|chickpea|tofu|tempeh|tempe|tahu|black bean|mung bean|kidney bean|adzuki|kacang merah|kacang hijau|legume|frijol|عدس|لوبیا'],
 ['🥜','peanut|nut|almond|cashew|walnut|pistachio|pecan|hazelnut|macadamia|brazil nut|kacang tanah|kacang mete'],
 ['🌰','chestnut|acorn'],
 ['🌾','wheat|flour|barley|rye|quinoa|bulgur|buckwheat|millet|semolina|couscous|sorghum|grain|tepung|gandum'],
 ['🌽','corn|maize|jagung|polenta|sweetcorn'],
 ['🥦','broccoli|cauliflower|romanesco|broccolini|kembang kol'],
 ['🥕','carrot|wortel|parsnip|turnip|radish|daikon|rutabaga|beetroot|beet'],
 ['🥬','lettuce|spinach|cabbage|kale|greens|bok choy|pak choi|chard|collard|arugula|watercress|sawi|bayam|kangkung|selada|kimchi'],
 ['🥒','cucumber|zucchini|courgette|pickle|gherkin|timun|mentimun'],
 ['🍅','tomato|tomat|tomate|tomatillo'],
 ['🥔','potato|kentang|tater|papa'],
 ['🍠','yam|cassava|taro|plantain|singkong|talas|ubi'],
 ['🍆','eggplant|aubergine|terong|brinjal'],
 ['🫑','bell pepper|capsicum|paprika|sweet pepper'],
 ['🌶️','chili|chilli|jalapeno|habanero|serrano|sambal|cabai|cabe|cayenne'],
 ['🧅','onion|shallot|leek|scallion|bawang merah'],
 ['🧄','garlic|bawang putih'],
 ['🍄','mushroom|jamur|shiitake|portobello|enoki|chanterelle|truffle'],
 ['🫛','pea|edamame|snap pea|snow pea|green pea|kacang polong'],
 ['🥑','avocado|alpukat|guacamole|aguacate'],
 ['🫒','olive|zaitun'],
 ['🎃','pumpkin|squash|butternut|kabocha|labu'],
 ['🍎','apple|apel|manzana|pomme|تفاح|سیب|苹果'],
 ['🍐','pear|pir|pera|poire'],
 ['🍌','banana|pisang|plantain|platano|موز'],
 ['🍊','orange|mandarin|tangerine|jeruk|clementine|grapefruit|pomelo|naranja'],
 ['🍋','lemon|lime|calamansi|yuzu|jeruk nipis|limon'],
 ['🍇','grape|anggur|raisin|currant|sultana|uva'],
 ['🍓','strawberry|strawberries|stroberi|fresa|fraise'],
 ['🫐','blueberry|blueberries|blackberry|blackberries|raspberry|raspberries|berry|berries|cranberry|cranberries|mulberry|goji|acai'],
 ['🍉','watermelon|semangka|sandia'],
 ['🍈','melon|cantaloupe|honeydew|rockmelon'],
 ['🥭','mango|mangga|papaya|pepaya|passion fruit|markisa'],
 ['🍍','pineapple|nanas|pina|ananas'],
 ['🥥','coconut|kelapa'],
 ['🍑','peach|nectarine|apricot|plum|prune|persik'],
 ['🍒','cherry|cherries|ceri|pomegranate|delima'],
 ['🥝','kiwi|kiwifruit|guava|jambu|feijoa'],
 ['🍅','persimmon|kaki'],
 ['🍈','durian|jackfruit|nangka|breadfruit|soursop|sirsak|lychee|longan|rambutan|mangosteen|manggis|dragon fruit|pitaya'],
 ['🧂','salt|seasoning|spice|pepper|cumin|turmeric|cinnamon|nutmeg|coriander|oregano|basil|parsley|ginger|garam|merica|kunyit|jahe'],
 ['🫗','oil|sauce|dressing|vinegar|ketchup|mustard|mayonnaise|mayo|tahini|paste|minyak|saus|kecap'],
 ['🌱','seaweed|nori|wakame|kelp|herb|mint|cilantro|rosemary|thyme|lemongrass|pandan'],
 ['🍽️','meal|entree|main course|food|dish']
]);
export function ingredientIcon(name){
 const n=normalizedFoodName(name);
 // A salad sandwich is a sandwich, a salad dressing is a condiment, but pasta
 // salad is never simply pasta. Catch inverted database descriptions too.
 if(/(?: sandwich | sub | panini | wrap )/.test(n)&&/ salad /.test(n))return {symbol:'🥪',accent:'🥗'};
 if(/(?: salad dressing | dressing salad | vinaigrette )/.test(n))return {symbol:'🫗',accent:''};
 if(/ salad /.test(n)){
  if(/(?: pasta | macaroni | noodles? | spaghetti | orzo | fusilli | penne )/.test(n))return {symbol:'🥗',accent:'🍝'};
  const specific=compoundIcons.find(x=>x.symbol==='🥗'&&x.pattern.test(n));
  if(specific)return {symbol:specific.symbol,accent:specific.accent};
  return {symbol:'🥗',accent:''};
 }
 const match=compoundIcons.find(x=>x.pattern.test(n))||dishIcons.find(x=>x.pattern.test(n));
 return match?{symbol:match.symbol,accent:match.accent}:{symbol:'🍽️',accent:''};
}
export function ingredientSymbol(name){return ingredientIcon(name).symbol}
// Both glyphs are controlled constants, never food-name HTML. A single visual
// footprint is retained even for composite food illustrations.
export function ingredientIconHTML(name){
 const {symbol,accent}=ingredientIcon(name);
 return '<span class="food-illustration'+(accent?' food-illustration-composite':'')+'" aria-hidden="true"><i class="food-illustration-base">'+symbol+'</i>'+(accent?'<i class="food-illustration-accent">'+accent+'</i>':'')+'</span>';
}
