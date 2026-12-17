import test from 'node:test';import assert from 'node:assert/strict';import {workoutPrescription,effectiveSetCredit,workoutScoreLabel,exerciseScores,overallExerciseScore,exerciseCost,exerciseManageability,workoutScore,excluded,targetFit,projectedSelections} from '../public/exercise-score.mjs';import {applyAnatomySelection} from '../public/fitness-anatomy.mjs';
const press={id:'p',name:'Press',category:'strength',mechanic:'compound',level:'beginner',primaryMuscles:['chest'],secondaryMuscles:['triceps','shoulders']},curl={id:'c',name:'Curl',category:'strength',mechanic:'isolation',level:'beginner',primaryMuscles:['biceps'],secondaryMuscles:['forearms']};
test('role counts and scores, multiple categories',()=>{const r=exerciseScores(press);assert.deepEqual(r.types,['Upper','Arms','Chest']);assert.equal(r.primary[0].score,8);assert.equal(r.secondary.length,2);assert.equal(r.secondary[0].score,5)});
test('secondary vs primary and permanent exclusion',()=>{assert.ok(targetFit(press,{triceps:'light'})>targetFit(curl,{triceps:'light'}));assert.equal(excluded(press,{triceps:'eliminate'}),true);assert.equal(excluded(curl,{triceps:'eliminate'}),false);assert.equal(excluded({name:'unknown'},{triceps:'avoid'}),true)});
test('unplanned duplicate and unrelated movements do not change accumulated chest credit',()=>{const a=workoutScore([press],'Chest');assert.ok(a.score>0&&a.score<=7);assert.equal(workoutScore([press,press],'Chest').score,a.score);assert.equal(workoutScore([press,curl],'Chest').score,a.score);assert.equal(workoutScore([press],'Chest',{chest:'eliminate'}).score,null)});
test('permanent selection protected from normal modes',()=>{const s={'biceps|left':'eliminate'};assert.deepEqual(applyAnatomySelection(s,['biceps|left'],'target'),s);assert.deepEqual(applyAnatomySelection(s,['biceps|left'],'eliminate'),{});assert.equal(projectedSelections({...s,'biceps|right':'avoid'}).biceps,'eliminate')});
test('category and rating bounds',()=>{for(const category of ['strength','stretching','cardio','plyometrics','strongman'])for(const mechanic of ['compound','isolation','']){const r=exerciseScores({...press,category,mechanic});assert.ok([...r.primary,...r.secondary].every(x=>Number.isInteger(x.score)&&x.score>=0&&x.score<=10));assert.ok(workoutScore([{...press,category,mechanic}]).score<=7)}});

test('overall contribution is bounded, category-aware and rewards documented distinct targets',()=>{
 const r=exerciseScores(press),none=exerciseScores({...press,secondaryMuscles:[]}),one=exerciseScores({...press,secondaryMuscles:['triceps']});
 assert.ok(r.overall>=one.overall&&one.overall>=none.overall&&r.overall>none.overall);
 assert.equal(exerciseScores({...press,primaryMuscles:['chest','chest'],secondaryMuscles:['triceps','shoulders','chest','triceps']}).overall,r.overall);
 assert.ok(exerciseScores({...press,primaryMuscles:['chest','shoulders'],secondaryMuscles:[]}).overall>none.overall);
 assert.notEqual(exerciseScores({...press,category:'stretching'}).overall,r.overall);
 assert.equal(exerciseScores({name:'Missing data'}).overall,null);
 for(const category of ['strength','stretching','cardio','plyometrics','strongman'])for(const mechanic of ['compound','isolation','']){const n=exerciseScores({...press,category,mechanic}).overall;assert.ok(Number.isInteger(n)&&n>=1&&n<=7)}
});


test('whole-number anchors distinguish low return from excellent manageable coverage',()=>{
 const rating=(score,muscle='chest')=>({score,muscle,role:'primary'});
 const weak={known:true,kind:'strength',primary:[rating(2)],secondary:[rating(1,'triceps')],difficulty:10,demand:10};
 const ideal={known:true,kind:'strength',primary:[rating(10),rating(10,'shoulders')],secondary:[rating(9,'triceps'),rating(8,'forearms'),rating(8,'middle back')],difficulty:2,demand:3};
 assert.equal(overallExerciseScore(weak),1);
 assert.equal(overallExerciseScore(ideal),7);
 assert.equal(overallExerciseScore({...weak,primary:[rating(0)],secondary:[]}),1);
 const hard={...ideal,difficulty:9},demanding={...ideal,demand:9};
 assert.ok(overallExerciseScore(hard)<=overallExerciseScore(ideal));
 assert.ok(overallExerciseScore(demanding)<=overallExerciseScore(ideal));
 assert.ok(overallExerciseScore({...hard,demand:9})<overallExerciseScore(hard));
 const narrow=score=>overallExerciseScore({known:true,kind:'strength',primary:[rating(score)],secondary:[],difficulty:2,demand:3});
 const values=Array.from({length:11},(_,i)=>narrow(i));assert.ok(values.every((v,i)=>Number.isInteger(v)&&(!i||v>=values[i-1])));
});
test('difficulty and physical demand independently lower the same movement score',()=>{
 const easy={...press,level:'beginner',equipment:'machine'},hard={...easy,level:'expert'},demanding={...easy,category:'powerlifting'};
 assert.ok(exerciseScores(easy).overall>=exerciseScores(hard).overall);
 assert.ok(exerciseScores(easy).overall>=exerciseScores(demanding).overall);
 assert.ok(exerciseScores(easy).overall>exerciseScores({...easy,secondaryMuscles:[]}).overall);
 assert.equal(exerciseScores(easy).primary[0].score,exerciseScores(hard).primary[0].score);
 assert.ok(exerciseCost(hard).difficulty>exerciseCost(easy).difficulty);
 assert.ok(exerciseCost(demanding).demand>exerciseCost(easy).demand);
 assert.ok(exerciseManageability(exerciseCost(easy))>exerciseManageability(exerciseCost(hard)));
 assert.equal(workoutScore([easy],'Chest').score,workoutScore([hard],'Chest').score);
 assert.ok(Number.isFinite(workoutScore([press,curl],'Upper').score));
});

test('calibration anchors: realistic compound strength, band-only loading, and demanding Olympic lifting',()=>{
 const squat={category:'strength',mechanic:'compound',level:'beginner',equipment:'barbell',primaryMuscles:['quadriceps'],secondaryMuscles:['calves','glutes','hamstrings','lower back']};
 assert.equal(exerciseScores(squat).overall,7);
 assert.equal(exerciseScores({...squat,equipment:'machine'}).overall,7);
 assert.equal(exerciseScores({...squat,equipment:'bands'}).overall,6);
 assert.equal(exerciseScores({...squat,equipment:'body only',secondaryMuscles:['glutes','hamstrings']}).overall,5);
 const clean={category:'olympic weightlifting',mechanic:'compound',level:'expert',equipment:'barbell',primaryMuscles:['shoulders'],secondaryMuscles:['abdominals','glutes','hamstrings','lower back','quadriceps','traps','triceps']};
 assert.equal(exerciseScores(clean).overall,5);
 assert.equal(exerciseScores(curl).overall,3);
});

test('workout dose is additive, capped, order-independent and not an exercise average',()=>{
 const plan=(exercise,sets,intensity='moderate')=>({exercise,sets,intensity});
 const chest=sets=>workoutScore([plan(press,sets)],'Chest');
 assert.equal(workoutScore([],'Chest').score,0);
 assert.equal(chest(1).score,7/3);assert.equal(chest(2).score,14/3);assert.equal(chest(3).score,7);assert.equal(chest(4).score,7);assert.equal(chest(40).score,7);
 assert.equal(workoutScore([plan(press,2),plan(press,2)],'Chest').score,7);
 assert.equal(workoutScore([plan(press,3),plan(curl,20)],'Chest').score,chest(3).score);
 assert.ok(Math.abs(workoutScore([plan(press,3,'light')],'Chest').score-3.85)<1e-9);
 assert.equal(workoutScore([{exercise:press,minutes:8,sets:0}],'Chest').score,chest(3).score);
 assert.equal(workoutScore([plan(press,2),plan(curl,2)],'Upper').score,workoutScore([plan(curl,2),plan(press,2)],'Upper').score);
 const both={biceps:'target',chest:'target'},partial=workoutScore([plan(press,100)],'Upper',both);
 assert.ok(partial.score<7);assert.equal(partial.muscleDose.chest.earned,3);assert.equal(partial.muscleDose.biceps.earned,0);
 assert.equal(workoutScore([plan(press,100),plan(curl,100)],'Upper',both).score,7);
 assert.equal(workoutScore([{exercise:press,sets:4}],'Chest',{chest:'avoid'}).score,null);
 assert.equal(workoutScore([{name:'Unknown'}],'Chest').score,null);
 for(let n=1;n<25;n++)assert.ok(chest(n).score>=chest(n-1||1).score);
});
test('time-based modalities accumulate their own planning budget',()=>{
 const run={...press,category:'cardio'},stretch={...press,category:'stretching'};
 assert.equal(workoutScore([{exercise:run,minutes:10}],'Cardio').score,3.5);
 assert.equal(workoutScore([{exercise:run,minutes:20}],'Cardio').score,7);
 assert.equal(workoutScore([{exercise:stretch,minutes:10}],'Stretch').score,7);
 assert.equal(workoutScore([{exercise:run,minutes:100}],'Chest').score,0);
});

test('minimum effective planning credit uses editable default 3×10 resistance prescriptions',()=>{
 assert.deepEqual(workoutPrescription({},press),{sets:3,reps:10,minutes:10,intensity:'moderate',timeBased:false});
 assert.equal(workoutScore([{exercise:press}],'Chest').score,7);
 assert.ok(Math.abs(workoutScore([{exercise:press,sets:3,reps:5}],'Chest').score-6.3)<1e-9);
 assert.equal(workoutScore([{exercise:press,sets:3,reps:30}],'Chest').score,7);
 assert.equal(workoutScore([{exercise:press,sets:1,reps:10}],'Chest').score,7/3);
 assert.equal(workoutScore([{exercise:press,sets:3,reps:10}],'Upper',{triceps:'target'}).score,3.5);
 assert.equal(workoutPrescription({},{...press,category:'cardio'}).sets,0);
 assert.equal(workoutPrescription({},{...press,category:'stretching'}).reps,0);
});

test('fractional progress, RIR, indirect work, excess volume and target completion',()=>{
 const plan=(exercise,sets=3,reps=10,rir=3)=>({exercise,sets,reps,rir});
 const target={chest:'target',biceps:'target'};
 const a=workoutScore([plan(press,1)],'Upper',target),b=workoutScore([plan(press,2)],'Upper',target);
 assert.ok(b.score>a.score);assert.notEqual(workoutScoreLabel(a.score),workoutScoreLabel(b.score));
 assert.equal(workoutScore([plan(press)],'Chest').score,7);
 assert.equal(workoutScore([plan(press,10)],'Chest').excess,7);
 assert.equal(workoutScore([plan(press,10)],'Upper',target).score,3.5);
 assert.equal(workoutScore([plan(press,10),plan(curl,3)],'Upper',target).score,7);
 assert.equal(workoutScore([plan(press)],'Upper',{triceps:'target'}).muscleDose.triceps.earned,1.5);
 assert.ok(workoutScore([plan(press,3,10,7)],'Chest').score<7);
 assert.equal(workoutScore([plan(press,3,10,0)],'Chest').score,workoutScore([plan(press,3,10,3)],'Chest').score);
 assert.equal(workoutScoreLabel(6.99999),'6.99');assert.equal(workoutScoreLabel(7),'7');
 for(const kind of ['Chest','Upper','Full','Arms','Lower'])for(let reps=1;reps<=30;reps++)for(let sets=1;sets<=12;sets++){
   const current=workoutScore([plan(press,sets,reps)],kind),next=workoutScore([plan(press,sets+1,reps)],kind);
   assert.ok(current.score>=0&&current.score<=7&&next.score>=current.score);
   assert.ok(current.earned<=current.required&&current.remaining>=0);
   assert.equal(current.score===7,current.required>0&&current.remaining<1e-9);
 }
});
