export const scopes=['steps','sleep','restingHeartRate','weight'];
export function sleepHours(samples){
 const spans=samples.filter(s=>['asleep','deep','light','rem','core','asleepUnspecified','asleepCore','asleepDeep','asleepREM','sleeping'].includes(s.sleepState??s.sleepStage??s.stage)).map(s=>[Date.parse(s.startDate),Date.parse(s.endDate)]).filter(([a,b])=>Number.isFinite(a)&&b>a).sort((a,b)=>a[0]-b[0]);
 let total=0,end=-Infinity;for(const [a,b] of spans){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}return spans.length?Math.min(24,total/3600000):null;
}
export async function readDaily(health,date){
 const start=new Date(date+'T00:00:00'),end=new Date(start);end.setDate(end.getDate()+1);
 const range={startDate:start.toISOString(),endDate:new Date(Math.min(+end,Date.now())).toISOString()};
 const out={date};
 await Promise.all(scopes.map(async type=>{try{
 const result=type==='sleep'?await health.readSamples({...range,dataType:type,limit:1000}):await health.queryAggregated({...range,dataType:type,bucket:'day',aggregation:type==='steps'?'sum':'average'});
 const samples=result.samples||[];if(!samples.length)return;
 const value=type==='sleep'?sleepHours(samples):samples[0].value;
 if(Number.isFinite(value)&&value>=0)out[type==='sleep'?'sleep':type]=value;
 }catch{}}));return out;
}
export function mergeDaily(entries,row){
 const old=entries.find(x=>x.date===row.date);
 const fields=Object.keys(row).filter(k=>k!=='date');if(!fields.length)return false;
 const next={...(old||{id:'wearable:'+row.date,date:row.date}),wearable:{...old?.wearable}};
 for(const k of fields){if(next[k]===undefined||next[k]===next.wearable[k]){next[k]=row[k];next.wearable[k]=row[k]}}
 if(JSON.stringify(old)===JSON.stringify(next))return false;
 if(old)entries[entries.indexOf(old)]=next;else entries.push(next);return true;
}
