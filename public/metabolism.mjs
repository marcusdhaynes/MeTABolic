// Planning estimates only. No measured expenditure is inferred from missing logs.
// Evidence-gated maintenance estimates. No automatic goal changes.
// DRI 2023 Table 5-16: https://www.nationalacademies.org/read/26818/chapter/7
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


export function intakeSignature(foods,date){
 const rows=(Array.isArray(foods)?foods:[]).filter(x=>x?.date===date);
 if(!rows.length||rows.some(x=>typeof x.id!=='string'||!finite(x.nutrients?.kcal,0,15000)))return null;
 const pairs=rows.map(x=>[x.id,x.nutrients.kcal]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 if(new Set(pairs.map(x=>x[0])).size!==pairs.length)return null;
 return JSON.stringify(pairs);
}
export function journalMaintenance(profile,journal,endDate){
 const end=index(endDate);if(end===null)return observedMaintenance(profile,[],endDate);
 const records=Array.from({length:42},(_,i)=>{
  const date=new Date((end-41+i)*day).toISOString().slice(0,10);
  const signature=intakeSignature(journal.foods,date),confirmation=(journal.intakeConfirmations||[]).find(x=>x.id===date);
  const kcal=(journal.foods||[]).filter(x=>x.date===date).reduce((n,x)=>n+(x.nutrients?.kcal??0),0);
  const weights=(journal.weights||[]).filter(x=>x.date===date&&finite(x.kg,30,350)).map(x=>x.kg);
  return {date,kcal,complete:signature!==null&&confirmation?.signature===signature,weightKg:weights.length?median(weights):null};
 });
 return observedMaintenance(profile,records,endDate);
}
export function maintenanceAtWeight(profile,kg){return initialMaintenance({...profile,weight:kg})}

export const ROUTINE={sedentary:.15,light:.25,moderate:.40,high:.60};
export const INTENSITY={light:3,moderate:5,vigorous:8};
export function metabolicPlan(p,exercise=null,intake=null){
 if(!p||!['male','female'].includes(p.sex)||![p.age,p.height,p.weight].every(x=>x!==null&&x!==''&&Number.isFinite(+x))||+p.age<18||+p.age>100||+p.height<100||+p.height>250||+p.weight<30||+p.weight>350||!Object.hasOwn(ROUTINE,p.routine)||!['lose','maintain','gain'].includes(p.goal))return null;
 const bmr=10*+p.weight+6.25*+p.height-5*+p.age+(p.sex==='male'?5:-161);
 const neat=bmr*ROUTINE[p.routine]; // heuristic excludes deliberate exercise
 const net=(minutes,met)=>Math.max(0,met-1)*3.5*+p.weight*minutes/200;
 const typical=net(Math.max(0,Math.min(180,+p.exerciseMinutes||0)),INTENSITY[p.intensity]||5);
 const eat=exercise===null?typical:exercise.reduce((n,x)=>n+net(Math.max(0,Math.min(1440,+x.minutes||0)),INTENSITY[x.intensity]||5),0);
 const dri=initialMaintenance({...p,eligibleAdult:p.eligibleAdult===true||p.eligibleAdult==='yes'});
 const maintenance=dri?.kcal??(bmr+neat+typical)/.9;
 const tef=intake===null?(bmr+neat+eat)/9:Math.max(0,intake)*.1;
 const parts=[bmr,neat,eat,tef].map(Math.round);
 const tdee=parts.reduce((a,b)=>a+b,0);
 return {bmr:parts[0],neat:parts[1],eat:parts[2],tef:parts[3],tdee,maintenance:Math.round(maintenance),kcalPerTab:100,maintenanceModel:dri?'DRI-2023':'legacy-component-estimate',populationRMSE:dri?.populationRMSE??null,estimated:true};
}
export const FRUITS=Object.freeze({
 circle:'M120 21 A99 99 0 1 1 119.99 21 Z',
 apple:'M120 47 C91 22 42 35 29 75 C10 128 49 204 88 216 C103 221 112 210 120 210 C131 210 145 224 163 215 C202 194 230 128 211 78 C197 38 151 26 120 47 Z',
 orange:'M120 35 C174 27 218 68 219 124 C221 181 179 220 120 220 C61 220 20 178 21 124 C22 70 66 31 120 35 Z',
 pear:'M120 27 C88 27 82 64 69 89 C51 116 24 145 36 180 C51 220 89 226 120 226 C151 226 189 220 204 180 C216 145 189 116 171 89 C158 64 152 27 120 27 Z',
 peach:'M120 50 C92 11 37 31 26 80 C11 137 54 193 120 224 C186 193 229 137 214 80 C203 31 148 11 120 50 Z',
 strawberry:'M120 45 C74 17 24 44 28 99 C32 153 91 224 120 226 C149 224 208 153 212 99 C216 44 166 17 120 45 Z',
 pineapple:'M120 57 C69 57 45 88 44 143 C43 198 77 225 120 225 C163 225 197 198 196 143 C195 88 171 57 120 57 Z',
 kiwi:'M120 30 C178 30 218 66 218 125 C218 183 177 218 120 218 C63 218 22 183 22 125 C22 66 62 30 120 30 Z',
 lemon:'M120 42 C163 17 204 51 210 97 C234 121 204 169 177 193 C143 224 101 217 76 207 C40 192 25 150 35 114 C43 78 79 48 120 42 Z',
 watermelon:'M28 108 Q120 83 212 108 C215 164 177 218 120 218 C63 218 25 164 28 108 Z',
 mango:'M120 30 C173 22 212 59 212 117 C212 185 159 223 108 221 C56 219 27 184 27 140 C27 83 63 41 120 30 Z'
});
export const shapeName=k=>k[0].toUpperCase()+k.slice(1);

// Recalculate predicted maintenance using recent median weight, not a linear
// weight-loss forecast. Three distinct recent measurement days are required.
export function recentMaintenance(profile,weights,endDate){
 const end=index(endDate);if(end===null||!Array.isArray(weights))return null;
 const byDate=new Map();
 for(const r of weights){const d=index(r?.date);if(d===null||d<end-13||d>end||!finite(r.kg,30,350))continue;
 const group=byDate.get(d)||[];group.push(r.kg);byDate.set(d,group)}
 if(byDate.size<3)return null;
 const weight=median([...byDate.values()].map(median));
 const estimate=maintenanceAtWeight(profile,weight);
 return estimate?{...estimate,weight,weightDays:byDate.size}:null;
}
