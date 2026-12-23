const lists=new Set(['foods','intakeConfirmations','moves','water','weights','meals','wellness','plans','boardSlots','workoutCards','exercisePool','weekPlans','scheduleDays','scheduleRepeats','foodFavorites','exerciseNotes']);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const copy=x=>JSON.parse(JSON.stringify(x));
export function mergeJournal(base,local,remote){
 const result={...remote};base=base||{};
 for(const key of Object.keys(local)){
  const b=base[key],l=local[key],r=remote[key];if(same(l,b))continue;
  if(lists.has(key)&&Array.isArray(l)&&(Array.isArray(r)||r==null)){
   const keyOf=x=>key==='wellness'?x.date:x.id;
   const old=new Map((b||[]).map(x=>[keyOf(x),x])),next=new Map(l.map(x=>[keyOf(x),x])),cloud=new Map((r||[]).map(x=>[keyOf(x),x]));
   for(const id of old.keys())if(!next.has(id))cloud.delete(id);
   for(const [id,value] of next)if(!same(value,old.get(id)))cloud.set(id,value);
   result[key]=[...cloud.values()];
  }else result[key]=l;
 }return result;
}
export class JournalSync{
 constructor(identity,id,get,apply,status,storage=localStorage){Object.assign(this,{identity,id,get,apply,status,storage});this.key='metabolic-sync:'+id;this.closed=false;this.busy=null;this.cache={base:null,local:null};try{const x=JSON.parse(storage.getItem(this.key)||'null');if(x)this.cache=x}catch{}}
 persist(){try{this.storage.setItem(this.key,JSON.stringify(this.cache));return true}catch{this.status('Local storage unavailable — export a backup');return false}}
 changed(){if(this.closed)return;this.cache.local=copy(this.get());this.persist();this.status('Changes waiting to sync');clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(),600)}
 async start(remote,guest,defaults,importGuest){if(this.closed)return;const existing=this.cache.local;
 const data=existing?mergeJournal(this.cache.base||defaults,existing,remote.journal||defaults):remote.journal|| (importGuest?guest:defaults);
 this.cache={base:copy(remote.journal||{}),local:copy(data)};this.persist();this.apply(data);await this.run();if(!this.closed)this.interval=setInterval(()=>this.run(),15000)}
 async run(){if(this.closed)return;if(this.busy)return this.busy;
 this.busy=(async()=>{try{this.status('Syncing…');for(let attempt=0;attempt<4;attempt++){
 if(this.closed)return;const local=copy(this.get()),remote=await this.identity.rpc('metabolic_read');if(this.closed)return;
 const merged=mergeJournal(this.cache.base||{},local,remote.journal||{});
 if(!same(merged,remote.journal)){const saved=await this.identity.rpc('metabolic_write',{expected_revision:remote.revision,payload:merged});if(this.closed)return;if(!saved.saved)continue}
 const current=copy(this.get()),next=mergeJournal(local,current,merged);
 this.cache={base:copy(merged),local:copy(next)};this.persist();if(!same(current,next))this.apply(next);
 if(!same(next,merged))continue;this.status('Synced');return
 }this.status('Changes pending — retrying automatically')}catch(e){if(!this.closed)this.status('Offline or sync unavailable — changes saved locally')}finally{this.busy=null}})();return this.busy}
 close(){this.closed=true;clearInterval(this.interval);clearTimeout(this.timer)}
}