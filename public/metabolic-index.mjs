// MeTABolic MFI v2 — accessible self-assessment, not a clinical diagnosis.
// All weights, point mappings and grade boundaries are proposed product design, not validated risk predictions.
export const VERSION='mfi-2.0';
export const SOURCES=Object.freeze({
 waist:'https://www.nice.org.uk/guidance/ng246/chapter/identifying-and-assessing-overweight-obesity-and-central-adiposity',
 rfm:'https://pmc.ncbi.nlm.nih.gov/articles/PMC6054651/',
 activity:'https://www.cdc.gov/physical-activity-basics/guidelines/adults.html',
 sedentary:'https://www.who.int/publications/i/item/9789240015128',
 sleep:'https://www.cdc.gov/sleep/about/',
 diet:'https://odphp.health.gov/our-work/nutrition-physical-activity/dietary-guidelines/current-dietary-guidelines',
 bp:'https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure/'
});
export const WEIGHTS=Object.freeze({composition:30,movement:15,strength:10,sleep:15,nourishment:15,energy:10,function:5});
export const QUESTIONNAIRE=Object.freeze([
 {id:'age',title:'How old are you?',help:'We use age to select the appropriate questions and references.',number:true},
 {id:'movement',title:'In a typical week, how much do you move enough to breathe a little faster?',help:'Count walking, wheeling, cycling, dancing, chores or other movement suited to you. No gym needed.',options:[['none','Almost none'],['little','Less than 30 minutes total'],['some','30–89 minutes total'],['more','90–149 minutes total'],['regular','150 minutes or more total']]},
 {id:'breaks',title:'How often do you change position or move during long periods of sitting or lying down?',help:'Any safe movement or assisted position change counts. Skip if this does not apply to your circumstances.',options:[['rare','Rarely'],['sometimes','Sometimes'],['often','Often'],['regular','Regularly throughout my waking day']]},
 {id:'strength',title:'On how many days do you do something that challenges your muscles?',help:'Think carrying groceries, stairs, household work, chair exercises, or a workout tailored to you.',options:[['none','0 days'],['one','1 day'],['two','2 or more days']]},
 {id:'sleepDuration',title:'About how long do you actually sleep on a typical day?',help:'Estimate time asleep, not time spent in bed.',options:[['under5','Less than 5 hours'],['5to6','5 to less than 6 hours'],['6to7','6 to less than 7 hours'],['7to8','7 to less than 8 hours'],['8to9','8 to less than 9 hours'],['9plus','9 hours or more']]},
 {id:'sleepQuality',title:'How often do you wake up feeling reasonably rested?',help:'Consider your usual experience over the past two weeks.',options:[['rare','Rarely'],['sometimes','Sometimes'],['often','Often'],['regular','Most days']]},
 {id:'foodVariety',title:'How often do your meals include a variety of nourishing foods?',help:'Affordable foods count: beans, eggs, lentils, canned or frozen produce, rice and whole grains. Takeout can be part of a varied pattern.',options:[['rare','Rarely'],['sometimes','Some days'],['often','Most days'],['regular','Nearly every day']]},
 {id:'foodAdequacy',title:'How often are you able to eat enough and regularly enough to support your day?',help:'This is about access and nourishment, not calories, eating less or avoiding foods.',options:[['rare','Rarely'],['sometimes','Some days'],['often','Most days'],['regular','Nearly every day']]},
 {id:'energy',title:'How often do you have enough energy for the things you want or need to do?',help:'Think of your own normal day, not anyone else’s.',options:[['rare','Rarely'],['sometimes','Some days'],['often','Most days'],['regular','Nearly every day']]},
 {id:'function',title:'How often can you manage your usual daily routine comfortably?',help:'Consider self-care, school, work, chores or hobbies, with whatever accommodations or help you normally use. Skip if it does not describe your situation.',options:[['rare','Rarely'],['sometimes','Some days'],['often','Most days'],['regular','Nearly every day']]},
 {id:'waistBand',title:'Optional: how does your waist compare with your height?',help:'You can use a non-stretch cord or belt: compare its length around your waist with your height. Measure halfway between the bottom ribs and upper hips, after a normal breath out. Skip if uncomfortable, pregnant, or unsure. This is a rough central-fat proxy, not body-fat percentage.',options:[['below','Less than two-fifths of my height'],['lower','A little less than half (about 40–49%)'],['mid','About half to a little more (50–59%)'],['upper','Clearly more than half (60% or more)']]},
]);
const FREQ={rare:0,sometimes:40,often:75,regular:100};
export const FIELDS=Object.freeze({age:[2,120],heightCm:[40,260],waistCm:[25,300],weightKg:[5,500],bodyFatPct:[2,75],sleepHours:[0,24],moderateMinutes:[0,10080],vigorousMinutes:[0,10080],strengthDays:[0,7],systolic:[50,300],diastolic:[25,200],a1c:[2,25],fastingGlucose:[20,800],nonHdl:[0,600],totalChol:[1,800],hdl:[1,300],restingMetabolism:[100,10000],leanMassKg:[1,495],visceralFatArea:[1,1000],fastingInsulin:[.1,500],restingHeartRate:[20,250]});
export const CHOICES=Object.freeze({...Object.fromEntries(QUESTIONNAIRE.filter(q=>q.options).map(q=>[q.id,q.options.map(o=>o[0])])),sex:['female','male'],fatMethod:['DXA','BIA','Skinfold','Other','Unknown'],bodyFatAssessment:['within-reference','below-reference','above-reference'],pregnancy:['yes','no','not-applicable','unknown']});
const valid=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const round=v=>Math.round(v*10)/10;
const clamp=v=>Math.max(0,Math.min(100,v));
export function cleanInput(raw={}){
 if(!raw||typeof raw!=='object')return {};
 const out={};for(const [k,[lo,hi]] of Object.entries(FIELDS))if(valid(raw[k],lo,hi))out[k]=raw[k];
 for(const [k,opts] of Object.entries(CHOICES))if(opts.includes(raw[k]))out[k]=raw[k];return out;
}
export function relativeFatMass({age,sex,heightCm,waistCm,pregnancy}){
 if(!(age>=20)||!['female','male'].includes(sex)||!heightCm||!waistCm||pregnancy==='yes')return null;
 const x=64-20*heightCm/waistCm+(sex==='female'?12:0);return valid(x,2,75)?round(x):null;
}
const sleepTarget=age=>age<3?[11,14]:age<6?[10,13]:age<13?[9,12]:age<18?[8,10]:age<61?[7,9]:age<65?[7,9]:[7,8];
function sleepScore(hours,age){const [lo,hi]=sleepTarget(age);return hours>=lo&&hours<=hi?100:hours>hi?75:clamp(100-25*(lo-hours))}
const roughHours={under5:4,'5to6':5.5,'6to7':6.5,'7to8':7.5,'8to9':8.5,'9plus':9.5};
const activityScore=m=>clamp(m/150*100);
const movementBands={none:0,little:10,some:40,more:75,regular:100};
const strengthBands={none:0,one:50,two:100};
const waistBands={below:null,lower:100,mid:65,upper:30};
const ratioBand=r=>r<.4?'below':r<.5?'lower':r<.6?'mid':'upper';
const isKnown=v=>typeof v==='number'&&Number.isFinite(v);
export function evaluate(raw={},mode='QuickRead'){
 const p=cleanInput(raw),adult=p.age>=18,child=p.age>=2&&p.age<18,eligible=adult&&p.pregnancy!=='yes';
 const domains=[],alerts=[],notes=[];
 // Subweights preserve the denominator. A single answer cannot stand in for other unanswered aspects.
 function domain(id,parts,description,action){
  const fields=parts.map(([key,weight,value,source])=>({key,weight,value:isKnown(value)?round(value):null,source:isKnown(value)?source:'not provided'}));
  const coverage=fields.filter(x=>x.value!==null).reduce((s,x)=>s+x.weight,0),points=fields.reduce((s,x)=>s+(x.value??0)*x.weight/100,0);
  domains.push({id,weight:WEIGHTS[id],coverage,points,value:coverage?round(points*100/coverage):null,fields,description,action});
 }
 // Rough comparison and exact circumference are alternative observations of central adiposity.
 // No guessing from a photograph, clothing size, symptoms, or scale weight.
 const ratio=p.heightCm&&p.waistCm?p.waistCm/p.heightCm:null,band=ratio===null?p.waistBand:ratioBand(ratio);
 const waistValue=eligible?waistBands[band]??null:null;
 const measuredFat=eligible&&p.bodyFatPct!==undefined?p.bodyFatPct:null;
 const fatRef=measuredFat!==null&&p.bodyFatAssessment? (p.bodyFatAssessment==='within-reference'?100:40):null;
 // Composition can be estimated from the household measurement alone. A separately interpreted measured
 // fat assessment increases evidence specificity, but no raw percentage is classified by guessing.
 const composition=waistValue===null?fatRef:fatRef===null?waistValue:(2*waistValue+fatRef)/3;
 domain('composition',[['composition',30,composition,fatRef!==null?'Reported interpreted body-fat'+(waistValue!==null?' and waist':''):ratio!==null?'Circumference-based proxy':'Household waist comparison']],'Central adiposity and optional measured body composition; never body weight.','If you want more information, measure your waist and height privately; skip if uncomfortable.');
 const actualActivity=p.moderateMinutes!==undefined&&p.vigorousMinutes!==undefined?p.moderateMinutes+2*p.vigorousMinutes:null;
 domain('movement',[['activity',10,adult?(actualActivity!==null?activityScore(actualActivity):movementBands[p.movement]):null,actualActivity!==null?'Reported/imported minutes':'Everyday estimate'],['breaks',5,adult?FREQ[p.breaks]:null,'Everyday estimate']],'Moving in daily life and breaking up long periods of inactivity.','Try a little comfortable movement when it fits your day; small amounts count.');
 domain('strength',[['strength',10,adult?(p.strengthDays!==undefined?clamp(p.strengthDays/2*100):strengthBands[p.strength]):null,p.strengthDays!==undefined?'Reported/imported days':'Everyday estimate']],'Everyday muscle use, relevant to preserving physical capacity. This does not measure muscle mass.','Choose an activity suited to your abilities: household tasks, chair movement or other resistance.');
 domain('sleep',[['duration',8,adult?(p.sleepHours!==undefined?sleepScore(p.sleepHours,p.age):p.sleepDuration?sleepScore(roughHours[p.sleepDuration],p.age):null):null,p.sleepHours!==undefined?'Reported/imported hours':'Approximate sleep band'],['quality',7,adult?FREQ[p.sleepQuality]:null,'Self-reported restfulness']],'Typical duration and how rested you feel.','Choose a consistent opportunity for sleep; persistent sleep problems deserve support.');
 domain('nourishment',[['variety',8,adult?FREQ[p.foodVariety]:null,'Everyday estimate'],['adequacy',7,adult?FREQ[p.foodAdequacy]:null,'Self-reported access and adequacy']],'Food variety and adequate nourishment; no calorie restriction, food shaming or fasting.','When available, add an affordable nourishing food you enjoy; campus or community food support may help.');
 domain('energy',[['energy',10,adult?FREQ[p.energy]:null,'Self-reported wellbeing']],'Everyday energy relative to your own life; does not measure expenditure or hormones.','Notice when low energy affects daily life; seek support if it persists.');
 domain('function',[['function',5,adult?FREQ[p.function]:null,'Self-reported functioning']],'Daily routine relative to your own abilities, with accommodations.','Identify one routine you want support with; difficulty is not a personal failing.');
 if(eligible&&band==='below')notes.push('A very low waist comparison is outside the reference bands and is not rewarded as better.');
 if(p.pregnancy==='yes')notes.push('Body composition interpretation is skipped during pregnancy. Ordinary wellness feedback remains available.');
 if(eligible&&band!==undefined)notes.push('Waist-to-height is an indirect screening measure. NICE adult screening bands are intended for BMI below 35; this app does not infer BMI or apply a clinical diagnosis.');
 if(adult&&(p.systolic>180||p.diastolic>120))alerts.push('A reported blood pressure is very high. If chest pain, shortness of breath, weakness, vision changes or difficulty speaking are present, call local emergency services. Otherwise repeat after one minute and promptly contact a healthcare professional if still high.');
 if(adult&&(p.a1c>=6.5||p.fastingGlucose>=126))alerts.push('A reported glucose measurement merits medical review. The app cannot diagnose diabetes.');
 if(adult&&(p.energy==='rare'||p.function==='rare'||p.sleepQuality==='rare'))notes.push('Persistent difficulty with energy, daily functioning or sleep can have many causes. It is not evidence of a specific metabolic disorder; consider accessible healthcare or campus support.');
 const coverage=adult?domains.reduce((s,d)=>s+d.coverage,0):0,points=adult?domains.reduce((s,d)=>s+d.points,0):0;
 const score=coverage?round(points*100/coverage):null;
 const everyday=domains.filter(d=>d.id!=='composition'),habitCov=adult?everyday.reduce((s,d)=>s+d.coverage,0):0,habitPts=adult?everyday.reduce((s,d)=>s+d.points,0):0;
 const practical=habitCov?round(habitPts*100/habitCov):null;
 const contexts={waistHeightRatio:eligible&&ratio!==null?Math.round(ratio*1000)/1000:null,bodyFatPct:eligible?(measuredFat??relativeFatMass(p)):null,
 fatSource:eligible&&measuredFat!==null?(p.fatMethod||'Reported measurement'):eligible&&relativeFatMass(p)!==null?'RFM estimate (adults 20+)':null,
 leanMassKg:eligible?p.leanMassKg??(measuredFat!==null&&p.weightKg?round(p.weightKg*(1-measuredFat/100)):null):null,
 visceralFatArea:eligible?p.visceralFatArea??null:null,restingMetabolism:adult?p.restingMetabolism??null:null,fastingInsulin:adult?p.fastingInsulin??null:null,
 nonHdl:adult?(p.nonHdl??(p.totalChol!==undefined&&p.hdl!==undefined&&p.totalChol>=p.hdl?round(p.totalChol-p.hdl):null)):null,
 systolic:adult?p.systolic??null:null,diastolic:adult?p.diastolic??null:null,a1c:adult?p.a1c??null:null,fastingGlucose:adult?p.fastingGlucose??null:null,restingHeartRate:adult?p.restingHeartRate??null:null};
 const suggestions=everyday.filter(d=>d.value!==null&&d.value<75).sort((a,b)=>a.value-b.value).slice(0,2).map(d=>({id:d.id,text:d.action}));
 return {version:VERSION,mode:mode==='Precision'?'Precision':'QuickRead',score,coverage,bounds:coverage?[round(points),round(points+100-coverage)]:null,practical,habitCoverage:habitCov,domains,alerts,notes,contexts,suggestions,status:child?'youth':!adult?'age-needed':!coverage?'not-scored':coverage<100?'partial':'complete',youth:child?{sleepReference:sleepTarget(p.age),sleep:p.sleepDuration??null,rested:p.sleepQuality??null,food:p.foodVariety??null,energy:p.energy??null,activity:p.movement??null}:null};
}

// --- Unified 3-factor system (Marcus's spec) -------------------------------
// QuickRead and Precision drive THIS system, not a separate score. The
// questionnaire answers and the Precision measurements are mapped into the
// same three factors the dashboard uses — Energy, Recovery, Nourishment —
// and combined with the same pairwise-interaction step. Precision-only
// inputs feed the factors they belong to: sleep hours/quality -> Recovery,
// activity minutes and measured resting expenditure -> Energy, body-fat
// interpretation and glucose context -> Nourishment.
import {combineFactors} from './metabolic-score.mjs';
export function evaluateThreeFactor(raw={},mode='QuickRead'){
 const p=cleanInput(raw),precision=mode==='Precision';
 const activityMinutes=precision&&p.moderateMinutes!==undefined&&p.vigorousMinutes!==undefined?p.moderateMinutes+2*p.vigorousMinutes:null;
 const energyParts=[
  adultScore(p,activityMinutes!==null?activityScore(activityMinutes):movementBands[p.movement]),
  adultScore(p,p.strengthDays!==undefined&&precision?clamp(p.strengthDays/2*100):strengthBands[p.strength]),
  adultScore(p,FREQ[p.energy]),
  // Measured resting expenditure only refines Energy in Precision: its mere
  // presence adds a neutral-to-positive evidence component, never a guess.
  precision&&p.restingMetabolism!==undefined?75:null];
 const sleepHours=precision&&p.sleepHours!==undefined?p.sleepHours:(p.sleepDuration?roughHours[p.sleepDuration]:undefined);
 const durationScore=sleepHours!==undefined?sleepScore(sleepHours,p.age):null;
 const qualityScore=p.sleepQuality!==undefined?FREQ[p.sleepQuality]:null;
 // Recovery here is sleep duration + sleep quality (hydration lives in the
 // dashboard logs version of Recovery, via recoveryScore in metabolic-score).
 const recoveryDirect=(()=>{const parts=[durationScore,qualityScore].filter(isKnown);return parts.length?Math.round(parts.reduce((a,b)=>a+b,0)/parts.length):null})();
 const glucose=precision?(p.a1c!==undefined?(p.a1c<5.7?100:p.a1c<6.5?60:30):p.fastingGlucose!==undefined?(p.fastingGlucose<100?100:p.fastingGlucose<126?60:30):null):null;
 const fatAdj=precision&&p.bodyFatAssessment?(p.bodyFatAssessment==='within-reference'?100:p.bodyFatAssessment==='below-reference'?75:55):null;
 const nourishmentParts=[adultScore(p,FREQ[p.foodVariety]),adultScore(p,FREQ[p.foodAdequacy]),glucose,fatAdj].filter(isKnown);
 const rawFactors={
  energy:(()=>{const v=energyParts.filter(isKnown);return v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length):null})(),
  recovery:recoveryDirect,
  nourishment:nourishmentParts.length?Math.round(nourishmentParts.reduce((a,b)=>a+b,0)/nourishmentParts.length):null};
 const combined=combineFactors({energy:rawFactors.energy===null?NaN:rawFactors.energy/100,recovery:rawFactors.recovery===null?NaN:rawFactors.recovery/100,nourishment:rawFactors.nourishment===null?NaN:rawFactors.nourishment/100});
 return {version:'metabolic-score-1.0',mode:precision?'Precision':'QuickRead',score:combined.score,factors:combined.factors,rawFactors,estimated:combined.estimated};
}
function adultScore(p,v){return p.age>=18&&isKnown(v)?v:null}
