import test from 'node:test';import assert from 'node:assert/strict';import {exerciseScores,overallExerciseScore,workoutScore,excluded,targetFit,projectedSelections} from '../public/exercise-score.mjs';import {applyAnatomySelection} from '../public/fitness-anatomy.mjs';
const press={id:'p',name:'Press',category:'strength',mechanic:'compound',primaryMuscles:['chest'],secondaryMuscles:['triceps','shoulders']},curl={id:'c',name:'Curl',category:'strength',mechanic:'isolation',primaryMuscles:['biceps'],secondaryMuscles:['forearms']};
test('role counts and scores, multiple categories',()=>{const r=exerciseScores(press);assert.deepEqual(r.types,['Upper','Arms','Chest']);assert.equal(r.primary[0].score,8);assert.equal(r.secondary.length,2);assert.equal(r.secondary[0].score,5)});
test('secondary vs primary and permanent exclusion',()=>{assert.ok(targetFit(press,{triceps:'light'})>targetFit(curl,{triceps:'light'}));assert.equal(excluded(press,{triceps:'eliminate'}),true);assert.equal(excluded(curl,{triceps:'eliminate'}),false);assert.equal(excluded({name:'unknown'},{triceps:'avoid'}),true)});
test('duplicate and unrelated movements cannot inflate a chest deck',()=>{const a=workoutScore([press],'Chest');assert.ok(a.score>0&&a.score<=10);assert.ok(workoutScore([press,press],'Chest').score<=a.score);assert.ok(workoutScore([press,curl],'Chest').score<a.score);assert.equal(workoutScore([press],'Chest',{chest:'eliminate'}).score,null)});
test('permanent selection protected from normal modes',()=>{const s={'biceps|left':'eliminate'};assert.deepEqual(applyAnatomySelection(s,['biceps|left'],'target'),s);assert.deepEqual(applyAnatomySelection(s,['biceps|left'],'eliminate'),{});assert.equal(projectedSelections({...s,'biceps|right':'avoid'}).biceps,'eliminate')});
test('category and rating bounds',()=>{for(const category of ['strength','stretching','cardio','plyometrics','strongman'])for(const mechanic of ['compound','isolation','']){const r=exerciseScores({...press,category,mechanic});assert.ok([...r.primary,...r.secondary].every(x=>Number.isInteger(x.score)&&x.score>=0&&x.score<=10));assert.ok(workoutScore([{...press,category,mechanic}]).score<=10)}});

test('overall contribution is bounded, category-aware and rewards documented distinct targets',()=>{
 const r=exerciseScores(press),none=exerciseScores({...press,secondaryMuscles:[]}),one=exerciseScores({...press,secondaryMuscles:['triceps']});
 assert.ok(r.overall>one.overall&&one.overall>none.overall);
 assert.equal(exerciseScores({...press,primaryMuscles:['chest','chest'],secondaryMuscles:['triceps','shoulders','chest','triceps']}).overall,r.overall);
 assert.ok(exerciseScores({...press,primaryMuscles:['chest','shoulders'],secondaryMuscles:[]}).overall>none.overall);
 assert.notEqual(exerciseScores({...press,category:'stretching'}).overall,r.overall);
 assert.equal(exerciseScores({name:'Missing data'}).overall,null);
 for(const category of ['strength','stretching','cardio','plyometrics','strongman'])for(const mechanic of ['compound','isolation','']){const n=exerciseScores({...press,category,mechanic}).overall;assert.ok(Number.isInteger(n)&&n>=0&&n<=10)}
});

test('absolute scale supports all whole numbers without manufacturing weak catalog entries',()=>{
 const rating=(score,muscle='chest')=>({score,muscle,role:'primary'});
 const narrow=score=>overallExerciseScore({known:true,kind:'strength',types:['Upper','Chest'],primary:[rating(score)],secondary:[]});
 assert.equal(narrow(0),0);assert.equal(narrow(4),1);assert.equal(narrow(6),2);assert.equal(narrow(8),3);
 const broad=overallExerciseScore({known:true,kind:'strength',types:['Full'],primary:[rating(10)],secondary:Array.from({length:6},(_,i)=>rating(10,'secondary-'+i))});
 assert.equal(broad,10);
 const values=Array.from({length:11},(_,i)=>narrow(i));assert.ok(values.every((v,i)=>Number.isInteger(v)&&(!i||v>=values[i-1])));
 const deck=workoutScore([press,curl],'Upper');assert.ok(Number.isInteger(deck.score));
});
