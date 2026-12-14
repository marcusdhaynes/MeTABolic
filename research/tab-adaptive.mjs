// Research prototype, not connected to production or automatic goal adjustments.
// DRI 2023 Table 5-5: https://www.nationalacademies.org/read/26818/chapter/7
const DRI={
 male:{inactive:[753.07,-10.83,6.50,14.10],low:[581.47,-10.83,8.30,14.94],active:[1004.82,-10.83,6.52,15.91],very:[-517.88,-10.83,15.61,19.11]},
 female:{inactive:[584.90,-7.01,5.72,11.71],low:[575.77,-7.01,6.60,12.14],active:[710.25,-7.01,6.54,12.34],very:[511.83,-7.01,9.07,12.56]}
};
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const day=86400000;
const index=date=>{if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;const t=Date.parse(date+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date?t/day:null};
const median=values=>{const a=[...values].sort((x,y)=>x-y),m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
export function initialMaintenance(p){
 if(!p||p.eligibleAdult!==true||!Object.hasOwn(DRI,p.sex)||!finite(p.age,19,100)||!finite(p.height,100,250)||!finite(p.weight,30,350)||!Object.hasOwn(DRI[p.sex],p.activity))return null;
 const [a,b,c,d]=DRI[p.sex][p.activity],kcal=a+b*p.age+c*p.height+d*p.weight;
 return kcal>0&&Number.isFinite(kcal)?{kcal,model:'DRI-2023',populationRMSE:p.sex==='male'?339:246,estimated:true}:null;
}
// Experimental acceptance rules, not clinically established thresholds. Adult eligibility
// must be independently checked, including pregnancy/lactation and conditions affecting weight.
// A confirmed diary can still systematically underreport intake. Never interpret as measured TDEE.
export function observedMaintenance(p,records,endDate){
 const prior=initialMaintenance(p),end=index(endDate),fail=reason=>({status:'insufficient-evidence',reason,prior,observation:null});
 if(!prior||end===null||!Array.isArray(records))return fail('invalid-profile-or-window');
 const start=end-41,byDay=new Map();
 for(const r of records){const d=index(r?.date);if(d===null||d<start||d>end)continue;if(byDay.has(d))return fail('duplicate-day');byDay.set(d,r)}
 const weights=[];let energy=0;
 for(let d=start;d<=end;d++){
  const r=byDay.get(d);
  if(!r||r.complete!==true||!finite(r.kcal,0,15000))return fail('incomplete-intake');
  if(r.kcal===0&&r.confirmedZero!==true)return fail('unconfirmed-zero');
  energy+=r.kcal;
  if(finite(r.weightKg,30,350))weights.push({d,w:r.weightKg});
 }
 if(weights.length<28||weights[0].d>start+4||weights.at(-1).d<end-4)return fail('insufficient-weight-coverage');
 const slopes=[];
 for(let i=0;i<weights.length;i++)for(let j=i+1;j<weights.length;j++)if(weights[j].d-weights[i].d>=14)slopes.push((weights[j].w-weights[i].w)/(weights[j].d-weights[i].d));
 if(!slopes.length)return fail('insufficient-trend-span');
 const typical=median(weights.map(x=>x.w)),weeklyPercent=100*7*median(slopes)/typical;
 const first=median(weights.filter(x=>x.d<start+14).map(x=>x.w));
 const last=median(weights.filter(x=>x.d>end-14).map(x=>x.w));
 const middle=median(weights.filter(x=>x.d>=start+14&&x.d<=end-14).map(x=>x.w));
 if(![first,middle,last].every(Number.isFinite))return fail('insufficient-phase-coverage');
 if(Math.abs(weeklyPercent)>.1||Math.max(Math.abs(first-middle),Math.abs(middle-last),Math.abs(first-last))/typical>.004)return fail('weight-not-stable');
 const mean=energy/42;
 if(!finite(mean,1,15000))return fail('invalid-observed-intake');
 return {status:'reviewable-estimate',prior,observation:{kcal:mean,days:42,weightDays:weights.length,weeklyPercent,method:'confirmed-intake-during-near-stable-weight',differenceFromPrior:mean-prior.kcal},automaticAdjustment:false};
}
// A proposed display unit, not a metabolic formula. No fixed allowance.
export function referenceTabs(kcal){return finite(kcal,0,Number.MAX_SAFE_INTEGER)?kcal/100:null}
