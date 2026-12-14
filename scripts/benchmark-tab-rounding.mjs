// Synthetic rounding benchmark; no real users or competitor outputs.
import {tabs,tabLedger,distributeTabs} from '../public/core.mjs';
let seed=20261214;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const stats=Object.fromEntries(['independent','cumulative','balanced'].map(k=>[k,{dailyAbs:0,itemAbs:0,maxDaily:0,disagree:0}]));
let items=0;const days=10000;
for(let i=0;i<days;i++){
 const target=1500+rand()*1500,n=5+Math.floor(rand()*16);
 const rows=Array.from({length:n},(_,j)=>({id:String(j),nutrients:{kcal:Math.round(rand()*rand()*600*10)/10}}));
 const exact=rows.map(e=>tabs(e.nutrients.kcal,target)),total=exact.reduce((a,b)=>a+b,0);
 let acc=0,prior=0;
 const schemes={independent:exact.map(Math.round),cumulative:exact.map(v=>{acc+=v;const next=Math.round(acc),out=next-prior;prior=next;return out}),balanced:distributeTabs(rows,target)};
 items+=n;
 for(const [key,values] of Object.entries(schemes)){
  const displayed=values.reduce((a,b)=>a+b,0),delta=Math.abs(displayed-total)*target/20,s=stats[key];
  s.dailyAbs+=delta;s.maxDaily=Math.max(s.maxDaily,delta);s.itemAbs+=values.reduce((a,b,j)=>a+Math.abs(b-exact[j]),0);
  if(displayed!==tabLedger(rows,target).used)s.disagree++;
 }
}
console.log(JSON.stringify({days,items,stats:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,{meanDailyKcalError:v.dailyAbs/days,maxDailyKcalError:v.maxDaily,meanItemTabError:v.itemAbs/items,daysMismatch:v.disagree}]))},null,2));
