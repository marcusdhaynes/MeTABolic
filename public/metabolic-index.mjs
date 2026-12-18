// MeTABolic Metabolic Function Index (MFI), experimental wellness composite.
// Not a diagnostic tool, official LE8 score, or validated disease-risk model.
export const VERSION='mfi-1.0';
export const WEIGHTS=Object.freeze({composition:15,bodyFat:10,glucose:15,pressure:15,lipids:10,activity:10,sleep:10,diet:10,nicotine:5});
export const SOURCES=Object.freeze({
 aha:'https://doi.org/10.1161/CIR.0000000000001078',
 waist:'https://www.nice.org.uk/guidance/ng246/chapter/identifying-and-assessing-overweight-obesity-and-central-adiposity',
 rfm:'https://pmc.ncbi.nlm.nih.gov/articles/PMC6054651/',
 fat:'https://pubmed.ncbi.nlm.nih.gov/10966886/',
 sleep:'https://www.cdc.gov/sleep/about/',
 bp:'https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure/'
});
const n=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
const enumOf=(v,options)=>options.includes(v)?v:null;
const rounded=v=>Math.round(v*10)/10;
const thresholds=(x,rows)=>rows.find(([cap])=>x<cap)?.[1]??0;
export const FIELDS=Object.freeze({
 age:[2,120],heightCm:[40,260],waistCm:[25,300],weightKg:[5,500],bodyFatPct:[2,75],sleepHours:[0,24],
 moderateMinutes:[0,10080],vigorousMinutes:[0,10080],systolic:[50,300],diastolic:[25,200],
 a1c:[2,25],fastingGlucose:[20,800],nonHdl:[0,600],totalChol:[1,800],hdl:[1,300],
 restingMetabolism:[100,10000],leanMassKg:[1,495],visceralFatArea:[1,1000],fastingInsulin:[.1,500]
});
export const CHOICES=Object.freeze({sex:['female','male'],bodyFatAssessment:['within-reference','below-reference','above-reference'],fatMethod:['DXA','BIA','Skinfold','Other','Unknown'],pregnancy:['yes','no','not-applicable','unknown'],
 diabetes:['yes','no','unknown'],bpTreatment:['yes','no','unknown'],lipidTreatment:['yes','no','unknown'],
 nicotine:['never','former5','former1','recent','current'],secondhand:['yes','no','unknown'],
 diet:['usually','sometimes','rarely'],activityDaily:['yes','sometimes','no']});
export function cleanInput(raw={}){
 const out={};for(const [k,[lo,hi]] of Object.entries(FIELDS)){const v=n(raw[k],lo,hi);if(v!==null)out[k]=v}
 for(const [k,opts] of Object.entries(CHOICES)){const v=enumOf(raw[k],opts);if(v!==null)out[k]=v}
 return out;
}
export function relativeFatMass({age,sex,heightCm,waistCm,pregnancy}){
 if(!(age>=20)||!['female','male'].includes(sex)||!heightCm||!waistCm||pregnancy==='yes')return null;
 const x=64-20*heightCm/waistCm+(sex==='female'?12:0);return n(x,2,75)===null?null:rounded(x);
}
export function activityScore(minutes){return thresholds(minutes,[[1,0],[30,20],[60,40],[90,60],[120,80],[150,90],[Infinity,100]])}
export function adultSleepScore(h){return h<4?0:h<5?20:h<6?40:h<7?70:h<9?100:h<10?90:40}
function sleepReference(age){return age<3?[11,14]:age<6?[10,13]:age<13?[9,12]:age<18?[8,10]:age<20?[8,10]:null}
function glucoseScore(p){
 if(p.diabetes==='yes'){if(p.a1c===undefined)return null;return thresholds(p.a1c,[[7,40],[8,30],[9,20],[10,10],[Infinity,0]])}
 if(p.diabetes!=='no')return null;
 const a=p.a1c===undefined?null:p.a1c<5.7?100:p.a1c<6.5?60:null;
 const f=p.fastingGlucose===undefined?null:p.fastingGlucose<100?100:p.fastingGlucose<126?60:null;
 if((p.a1c!==undefined&&a===null)||(p.fastingGlucose!==undefined&&f===null))return null;
 return a===null?f:f===null?a:Math.min(a,f);
}
function pressureScore(p){if(!p.systolic||!p.diastolic||p.diastolic>=p.systolic||!['yes','no'].includes(p.bpTreatment))return null;
 return Math.max(0,Math.min(thresholds(p.systolic,[[120,100],[130,75],[140,50],[160,25]]),thresholds(p.diastolic,[[80,100],[90,50],[100,25]]))-(p.bpTreatment==='yes'?20:0))}
function lipidsScore(p,nonHdl){return nonHdl===null||!['yes','no'].includes(p.lipidTreatment)?null:Math.max(0,thresholds(nonHdl,[[130,100],[160,60],[190,40],[220,20]])-(p.lipidTreatment==='yes'?20:0))}
export function evaluate(raw={},mode='QuickRead'){
 const p=cleanInput(raw),adult=p.age>=20,child=p.age>=2&&p.age<20,excluded=p.pregnancy==='yes',domains=[],alerts=[];
 const add=(id,value,basis,quality='reported')=>domains.push({id,weight:WEIGHTS[id],value,basis,quality:value===null?'missing':quality});
 const ratio=p.heightCm&&p.waistCm?p.waistCm/p.heightCm:null;
 const bf=adult&&!excluded?(p.bodyFatPct??relativeFatMass(p)):null;
 const fatSource=bf===null?null:p.bodyFatPct!==undefined?(p.fatMethod||'Method not specified'):'RFM estimate (waist/height)';
 const nonHdl=p.nonHdl??(p.totalChol!==undefined&&p.hdl!==undefined&&p.totalChol>=p.hdl?rounded(p.totalChol-p.hdl):null);
 // Waist bands are evidence-informed; numerical mapping and composite weights are product-defined.
 // Do not score very low waist ratios or pregnancy, nor use adult body grading for youth.
 const waistScore=adult&&!excluded&&ratio!==null&&ratio>=.4?(ratio<.5?100:ratio<.6?60:20):null;
 add('composition',waistScore,'Waist-to-height ratio; not a direct visceral-fat measurement.','proxy');
 add('bodyFat',adult&&!excluded&&p.bodyFatPct!==undefined&&p.bodyFatAssessment? (p.bodyFatAssessment==='within-reference'?100:40):null,'Body-fat measurement with clinician-interpreted reference; no benefit for lower-than-reference values.','reported');
 add('glucose',adult&&!excluded?glucoseScore(p):null,'Laboratory glucose/HbA1c and diabetes history','reported');
 add('pressure',adult&&!excluded?pressureScore(p):null,'Reported blood pressure and treatment','reported');
 add('lipids',adult&&!excluded?lipidsScore(p,nonHdl):null,'Non-HDL cholesterol and treatment','reported');
 const mv=p.moderateMinutes!==undefined&&p.vigorousMinutes!==undefined?p.moderateMinutes+2*p.vigorousMinutes:null;
 add('activity',adult&&mv!==null?activityScore(mv):null,'Moderate-equivalent minutes per typical week');
 add('sleep',adult&&p.sleepHours!==undefined?adultSleepScore(p.sleepHours):null,'Typical nightly duration; not sleep quality');
 add('diet',adult&&p.diet?({usually:100,sometimes:50,rarely:0})[p.diet]:null,'Simple self-report; experimental proxy, not formal dietary assessment','proxy');
 add('nicotine',adult&&p.nicotine&&['yes','no'].includes(p.secondhand)?Math.max(0,({never:100,former5:75,former1:50,recent:25,current:0})[p.nicotine]-(p.secondhand==='yes'?20:0)):null,'Nicotine exposure and secondhand exposure');
 if(adult&&(p.systolic>180||p.diastolic>120))alerts.push('Very high blood pressure: repeat after one minute. If chest pain, shortness of breath, weakness, vision changes or difficulty speaking, call emergency services now; otherwise contact a healthcare professional promptly if still elevated.');
 if(adult&&p.diabetes==='no'&&(p.a1c>=6.5||p.fastingGlucose>=126))alerts.push('A reported glucose result is outside the expected range for the selected history. Discuss it with a clinician; the glucose domain is not scored.');
 if(p.systolic!==undefined&&p.diastolic!==undefined&&p.diastolic>=p.systolic)alerts.push('Check the blood pressure entries: the systolic reading must exceed diastolic.');
 if(ratio!==null&&ratio<.4&&adult)alerts.push('A very low waist-to-height ratio is outside the scoring reference. It is not rewarded as better.');
 if(excluded)alerts.push('Pregnancy changes interpretation; the adult composite is not calculated.');
 const known=domains.filter(d=>d.value!==null),coverage=known.reduce((s,d)=>s+d.weight,0),points=known.reduce((s,d)=>s+d.weight*d.value/100,0);
 // A missing-data interval is deterministic, not a confidence interval.
 const score=adult&&!excluded&&coverage>0?rounded(points*100/coverage):null;
 const bounds=score===null?null:[rounded(points),rounded(points+100-coverage)];
 const youth=child?{sleep:p.sleepHours===undefined?null:{hours:p.sleepHours,reference:sleepReference(p.age)},activity:p.activityDaily??null}:null;
 return {version:VERSION,mode:mode==='Precision'?'Precision':'QuickRead',score,coverage:adult&&!excluded?coverage:0,bounds,
 status:score===null?'not-scored':coverage<100?'partial':'complete',domains,alerts,youth,
 context:{waistHeightRatio:adult&&!excluded&&ratio!==null?Math.round(ratio*1000)/1000:null,bodyFatPct:bf,fatSource,
 fatMassKg:bf!==null&&p.weightKg&&p.bodyFatPct!==undefined?rounded(p.weightKg*bf/100):null,
 leanMassKg:adult&&!excluded?(p.leanMassKg??(p.bodyFatPct!==undefined&&p.weightKg?rounded(p.weightKg*(1-p.bodyFatPct/100)):null)):null,
 visceralFatArea:adult&&!excluded?p.visceralFatArea??null:null,restingMetabolism:adult?p.restingMetabolism??null:null,
 fastingInsulin:adult?p.fastingInsulin??null:null,nonHdl:adult?nonHdl:null}};
}
