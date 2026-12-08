// Planning estimates only. No measured expenditure is inferred from missing logs.
export const ROUTINE={sedentary:.15,light:.25,moderate:.40,high:.60};
export const INTENSITY={light:3,moderate:5,vigorous:8};
export function metabolicPlan(p,exercise=null,intake=null){
 if(!p||!['male','female'].includes(p.sex)||![p.age,p.height,p.weight].every(x=>x!==null&&x!==''&&Number.isFinite(+x))||+p.age<18||+p.age>100||+p.height<100||+p.height>250||+p.weight<30||+p.weight>350||!Object.hasOwn(ROUTINE,p.routine)||!['lose','maintain','gain'].includes(p.goal))return null;
 const bmr=10*+p.weight+6.25*+p.height-5*+p.age+(p.sex==='male'?5:-161);
 const neat=bmr*ROUTINE[p.routine]; // heuristic excludes deliberate exercise
 const net=(minutes,met)=>Math.max(0,met-1)*3.5*+p.weight*minutes/200;
 const typical=net(Math.max(0,Math.min(180,+p.exerciseMinutes||0)),INTENSITY[p.intensity]||5);
 const eat=exercise===null?typical:exercise.reduce((n,x)=>n+net(Math.max(0,Math.min(1440,+x.minutes||0)),INTENSITY[x.intensity]||5),0);
 const maintenance=(bmr+neat+typical)/.9;
 const tef=intake===null?(bmr+neat+eat)/9:Math.max(0,intake)*.1;
 const parts=[bmr,neat,eat,tef].map(Math.round);
 const tdee=parts.reduce((a,b)=>a+b,0);
 return {bmr:parts[0],neat:parts[1],eat:parts[2],tef:parts[3],tdee,maintenance:Math.round(maintenance),kcalPerTab:maintenance/20,estimated:true};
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
