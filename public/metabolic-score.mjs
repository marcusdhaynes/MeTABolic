// MeTABolic unified scoring — Marcus's spec (ChatGPT chats MeTABolic 010 and
// Cardiometabolic Health Calculation, Dec 2026):
//  * One metabolic score out of 100, from THREE factors only: Energy,
//    Recovery, Nourishment. The factors affect EACH OTHER FIRST (pairwise
//    interaction step in combineFactors) before they affect the score.
//  * The score is always provided: a missing factor is estimated from the
//    factors that are available, never shown blank for lack of one factor.
//  * QuickRead (Automatic, logs/self-answers only) and Precision (Manual,
//    adds wearable/doctor/clinical inputs) drive THIS SAME 3-factor system.
//  * Food Value Index (FVI): every food scored out of 100, individually,
//    covering vitamins, minerals, amino acids, quantity, quality and
//    composition. Ingredients interact FIRST: sugar + fat + salt together
//    are worse than the sum of their independent penalties (see
//    interactionModeration below).
import {totals} from './core.mjs';

export const clamp01=x=>Math.max(0,Math.min(1,x));
export const mean=a=>{const v=a.filter(Number.isFinite);return v.length?v.reduce((x,y)=>x+y,0)/v.length:null};

// Daily reference amounts for FVI adequacy. The original 33 references plus
// the nine essential amino acids (WHO/FAO mg-per-kg requirements, scaled by
// body weight) and water — nutrients the catalog schema already tracked but
// the FVI did not score.
export function fviReferences(p){
 const male=p?.sex!=='female',age=Number(p?.age)||30,weight=Math.max(1,Number(p?.weight)||70);
 const refs={protein:weight*.8,fiber:age>50?(male?30:21):(male?38:25),calcium:age>70||(!male&&age>50)?1200:1000,iron:male||age>50?8:18,magnesium:age<31?(male?400:310):(male?420:320),potassium:male?3400:2600,zinc:male?11:8,vitaminC:male?90:75,vitaminD:age>70?20:15,vitaminB12:2.4,folate:400,vitaminA:male?900:700,vitaminE:15,vitaminK:male?120:90,thiamin:male?1.2:1.1,riboflavin:male?1.3:1.1,niacin:male?16:14,pantothenicAcid:5,vitaminB6:age>50?(male?1.7:1.5):1.3,biotin:30,phosphorus:700,copper:.9,manganese:male?2.3:1.8,selenium:55,iodine:150,choline:male?550:425,fluoride:male?4000:3000,chloride:age>70?1800:age>50?2000:2300,chromium:age>50?(male?30:20):(male?35:25),molybdenum:45,linoleicAcid:age>50?(male?14:11):(male?17:12),alphaLinolenicAcid:male?1.6:1.1,water:2000,
 // Essential amino acids, g/day = WHO mg/kg/day x body weight / 1000.
 histidine:10*weight/1000,isoleucine:20*weight/1000,leucine:39*weight/1000,lysine:30*weight/1000,methionine:15*weight/1000,phenylalanine:25*weight/1000,threonine:15*weight/1000,tryptophan:4*weight/1000,valine:26*weight/1000};
 return refs;
}
export const FVI_LIMITS={sodium:2300,saturatedFat:2000*.1/9,addedSugar:2000*.1/4,transFat:2000*.01/9};

// INTERACTION TERM (ingredients affect each other first): when sugar, fat
// and salt are ALL in excess in the same food/meal, the moderation score is
// multiplied down by up to a further 25%, scaled by their average excess.
// Sugar alone, fat alone or salt alone only ever earns its own independent
// penalty — the combination is worse than the sum of its parts.
// FVI v2: weighted nutrient density, conservative missing-data estimates,
// independent excess penalties and explicit combined excess interaction.
const FVI_GROUPS=[
 [.22,['protein']], [.18,['fiber']], [.22,['vitaminC','vitaminD','vitaminB12','folate','vitaminA','vitaminE','vitaminK','thiamin','riboflavin','niacin','pantothenicAcid','vitaminB6','biotin','choline']],
 [.22,['calcium','iron','magnesium','potassium','zinc','phosphorus','copper','manganese','selenium','iodine','chloride','fluoride','chromium','molybdenum']],
 [.08,['linoleicAcid','alphaLinolenicAcid']], [.06,['histidine','isoleucine','leucine','lysine','methionine','phenylalanine','threonine','tryptophan','valine']], [.02,['water']]
];
function excesses(t,scale){
 const known=k=>t[k]&&!t[k].missing?t[k].sum:null;
 const sugar=known('addedSugar'),total=known('sugar');
 // Total sugar alone cannot distinguish fruit/milk sugars from added sugar.
 const proxy=sugar===null&&total!==null?Math.max(0,total-50*scale)*.5:null;
 return Object.fromEntries(Object.entries(FVI_LIMITS).map(([k,limit])=>{const v=k==='addedSugar'?(sugar??proxy):known(k);return [k,v===null?null:Math.max(0,v/(limit*scale)-1)]}));
}
export function interactionModeration(t,scale){
 const e=excesses(t,scale),v=[e.addedSugar,e.saturatedFat,e.sodium];
 return {factor:v.every(x=>x!==null&&x>0)?1-.25*Math.min(1,v.reduce((a,b)=>a+b,0)/3):1,excess:{sugar:v[0],fat:v[1],salt:v[2]}};
}
function moderationScore(t,scale){
 const e=excesses(t,scale),weights={addedSugar:.32,saturatedFat:.26,sodium:.24,transFat:.18};
 let penalty=0;
 for(const [k,w] of Object.entries(weights))penalty+=w*(e[k]===null?.10:1-Math.exp(-e[k]));
 return clamp01((1-penalty)*interactionModeration(t,scale).factor);
}
export function fviScore(items,p,daily=false){
 if(!items?.length)return {score:null,coverage:0,aspects:{}};
 const refs=fviReferences(p),t=totals(items),k=t.kcal.sum,scale=daily?1:k/2000;
 if(t.kcal.missing||!(scale>0))return {score:null,coverage:0,aspects:{}};
 const ratio=key=>t[key]&&!t[key].missing?clamp01(t[key].sum/(refs[key]*scale)):null;
 const vals=Object.keys(refs).map(ratio).filter(Number.isFinite),coverage=vals.length/Object.keys(refs).length;
 let adequacy=0;
 for(const [weight,keys] of FVI_GROUPS){
  const known=keys.map(ratio).filter(Number.isFinite),avg=mean(known);
  // Unknown is not zero, but cannot earn full credit. Protein can inform
  // missing amino-acid estimates without assuming complete protein quality.
  const prior=keys[0]==='histidine'?Math.min(.65,(ratio('protein')??.2)*.65):Math.min(.35,(avg??.2)*.6);
  adequacy+=weight*(known.reduce((a,b)=>a+b,0)+(keys.length-known.length)*prior)/keys.length;
 }
 const moderation=moderationScore(t,scale),interaction=interactionModeration(t,scale);
 const score=vals.length<3?null:Math.round(100*clamp01(adequacy)*moderation);
 return {score,coverage,interaction:interaction.factor,aspects:foodAspects(items,p,daily)};
}

// Aspect breakdown for the FVI dashboard: each aspect is the mean adequacy
// (0-100) of its nutrient group; Moderation is the excess-penalty aspect,
// including the sugar+fat+salt interaction term.
export function foodAspects(items,p,daily=false){
 if(!items?.length)return {};
 const refs=fviReferences(p),t=totals(items),k=t.kcal.sum,scale=daily?1:k/2000;
 if(t.kcal.missing||!(scale>0))return {};
 const ratio=key=>t[key]&&!t[key].missing?clamp01(t[key].sum/(refs[key]*scale)):null;
 const group=keys=>{const v=keys.map(ratio).filter(Number.isFinite);return v.length?Math.round(100*mean(v)):null};
 const moderation=moderationScore(t,scale);
 return {
  'Protein & Amino Acids':group(['protein','histidine','isoleucine','leucine','lysine','methionine','phenylalanine','threonine','tryptophan','valine']),
  'Fiber':group(['fiber']),
  'Vitamins':group(['vitaminC','vitaminD','vitaminB12','folate','vitaminA','vitaminE','vitaminK','thiamin','riboflavin','niacin','pantothenicAcid','vitaminB6','biotin','choline']),
  'Minerals':group(['calcium','iron','magnesium','potassium','zinc','phosphorus','copper','manganese','selenium','iodine','chloride','fluoride','chromium','molybdenum']),
  'Essential Fats':group(['linoleicAcid','alphaLinolenicAcid']),
  'Hydration':group(['water']),
  'Moderation':moderation===null?null:Math.round(100*moderation)};
}

// Recovery for one day: sleep duration + sleep quality + hydration, with
// hydration INSIDE Recovery. Sleep quality is a self-answer (0-100); when it
// was not answered, it falls back to the duration score so Automatic mode
// still always produces a Recovery value whenever sleep or water is logged.
export function recoveryScore({sleepHours,sleepQuality,hydration}={}){
 const duration=Number.isFinite(sleepHours)?clamp01(sleepHours/7):null;
 const quality=Number.isFinite(sleepQuality)?clamp01(sleepQuality/100):duration;
 return mean([duration,quality,Number.isFinite(hydration)?clamp01(hydration):null]);
}

// PAIRWISE INTERACTION + ALWAYS-PROVIDED COMBINATION.
// Step 1 (factors affect each other first): every known factor is pulled
// toward the mean of the other two — adjusted = raw x (0.7 + 0.3 x mean of
// the other two). A factor therefore scores lower when the other two are
// low, and is supported when they are high.
// Step 2 (always provided): a missing factor is estimated as the mean of
// the adjusted known factors and flagged in `estimated`; the score is the
// geometric mean of the three (estimated included). The score is null
// only when no factor has any data at all.
export function combineFactors(raw={}){
 const names=['energy','recovery','nourishment'];
 const known=names.filter(n=>Number.isFinite(raw[n]));
 if(!known.length)return {score:null,factors:{energy:null,recovery:null,nourishment:null},estimated:[]};
 const adjusted={};
 for(const n of names){
  if(!Number.isFinite(raw[n]))continue;
  const others=names.filter(x=>x!==n&&Number.isFinite(raw[x])).map(x=>clamp01(raw[x]));
  adjusted[n]=others.length?clamp01(raw[n])*(.7+.3*mean(others)):clamp01(raw[n]);
 }
 const estimated=[];
 const estimate=mean(Object.values(adjusted));
 for(const n of names)if(!(n in adjusted)){adjusted[n]=estimate;estimated.push(n)}
 const score=Math.round(100*Math.pow(adjusted.energy*adjusted.recovery*adjusted.nourishment,1/3));
 return {score,factors:{energy:Math.round(100*adjusted.energy),recovery:Math.round(100*adjusted.recovery),nourishment:Math.round(100*adjusted.nourishment)},estimated};
}

// --- TABs ring food-quality lights -------------------------------------
// One light per food logged for the selected day, drawn inside the TABs
// ring (the 240x240 hero viewBox, centre 120,120). A food's Food Value
// Index score (0-100) drives BOTH encodings the same way, so position and
// colour always agree:
//   position — the light sits on an inner circle at angle
//     theta = -90deg + (score/100) * 360deg, i.e. it starts at the top of
//     the ring (score 0) and travels clockwise along the ring's arc as the
//     score rises, ending back at the top at score 100 — the same path
//     the ring's own progress arc takes.
//   colour — hue travels the ROYGBIV spectrum in REVERSE: hue =
//     (score/100) * 275, so score 0 is red (0deg, worst) and score 100 is
//     violet (275deg, best), passing orange/yellow/green/blue/indigo in
//     order between.
// Foods whose FVI score is null ("FVI —") get no light. When several
// foods share a rounded score, later ones step inward (radius 76, 65,
// 54, ...) so they stay individually visible instead of stacking into a
// single dot.
export function foodLight(score,occurrence=0){
 if(score===null||score===undefined||!Number.isFinite(score))return null;
 const s=Math.max(0,Math.min(100,score));
 const angleDeg=-90+(s/100)*360,rad=angleDeg*Math.PI/180,radius=76-(occurrence%3)*11;
 return {score:s,angleDeg,hue:(s/100)*275,radius,x:120+radius*Math.cos(rad),y:120+radius*Math.sin(rad)};
}
export function foodLights(scores){
 const seen=new Map(),out=[];
 for(const score of scores){
  if(score===null||score===undefined||!Number.isFinite(score))continue;
  const key=Math.round(score),n=seen.get(key)||0;seen.set(key,n+1);
  out.push(foodLight(score,n));
 }
 return out;
}
