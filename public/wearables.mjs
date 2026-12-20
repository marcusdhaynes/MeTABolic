export const scopes=['steps','sleep','restingHeartRate','weight','calories','heartRateVariability','bodyFat','oxygenSaturation','workouts'];
export function sleepHours(samples){
 const spans=samples.filter(s=>['asleep','deep','light','rem','core','asleepUnspecified','asleepCore','asleepDeep','asleepREM','sleeping'].includes(s.sleepState??s.sleepStage??s.stage)).map(s=>[Date.parse(s.startDate),Date.parse(s.endDate)]).filter(([a,b])=>Number.isFinite(a)&&b>a).sort((a,b)=>a[0]-b[0]);
 let total=0,end=-Infinity;for(const [a,b] of spans){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}return spans.length?Math.min(24,total/3600000):null;
}
export async function readDaily(health,date){
 const start=new Date(date+'T00:00:00'),end=new Date(start);end.setDate(end.getDate()+1);
 const range={startDate:start.toISOString(),endDate:new Date(Math.min(+end,Date.now())).toISOString()};
 const out={date};
 await Promise.all(scopes.map(async type=>{try{
 if(type==='workouts'){const result=await health.queryWorkouts({...range,limit:1000});const rows=result.workouts||[];const unique=new Map();for(const w of rows){const a=Date.parse(w.startDate),b=Date.parse(w.endDate);if(b>a)unique.set(a+':'+b,{startDate:w.startDate,endDate:w.endDate,type:String(w.workoutType||w.type||'other')})}if(unique.size)out.workouts=[...unique.values()].sort((a,b)=>a.startDate.localeCompare(b.startDate));return}
 const raw=['sleep','heartRateVariability','bodyFat','oxygenSaturation'].includes(type);
 const result=raw?await health.readSamples({...range,dataType:type,limit:1000}):await health.queryAggregated({...range,dataType:type,bucket:'day',aggregation:['steps','calories'].includes(type)?'sum':'average'});
 const samples=result.samples||[];if(!samples.length)return;
 if(type==='sleep'){const segments=samples.flatMap(s=>s.sleepStages?.length?s.sleepStages:[s]);for(const stage of ['deep','light','rem','awake','inBed']){const selected=segments.filter(s=>(s.sleepState??s.stage)===stage);const hours=unionHours(selected);if(hours!==null)out['sleep'+stage[0].toUpperCase()+stage.slice(1)+'Hours']=hours}}
 const values=samples.filter(s=>Number.isFinite(s.value)&&s.value>=0);
 const value=type==='sleep'?sleepHours(samples.flatMap(s=>s.sleepStages?.length?s.sleepStages:[s])):raw?(values.length?values.reduce((n,s)=>n+s.value,0)/values.length:null):samples[0].value;
 if(Number.isFinite(value)&&value>=0)out[type==='sleep'?'sleep':type==='calories'?'activeCalories':type]=value;
 }catch{}}));return out;
}
export function mergeDaily(entries,row){
 const old=entries.find(x=>x.date===row.date);
 const fields=Object.keys(row).filter(k=>k!=='date');if(!fields.length)return false;
 const next={...(old||{id:'wearable:'+row.date,date:row.date}),wearable:{...old?.wearable}};
 for(const k of fields){if(next[k]===undefined||JSON.stringify(next[k])===JSON.stringify(next.wearable[k])){next[k]=row[k];next.wearable[k]=row[k]}}
 if(JSON.stringify(old)===JSON.stringify(next))return false;
 if(old)entries[entries.indexOf(old)]=next;else entries.push(next);return true;
}

function unionHours(samples){const spans=samples.map(s=>[Date.parse(s.startDate),Date.parse(s.endDate)]).filter(([a,b])=>Number.isFinite(a)&&b>a).sort((a,b)=>a[0]-b[0]);let total=0,end=-Infinity;for(const [a,b] of spans){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}return spans.length?Math.min(24,total/3600000):null}
