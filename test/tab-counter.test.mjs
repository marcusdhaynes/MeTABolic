import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayCounterTabs,counterPreferences,resetDailyTabs,tabLedger} from '../public/core.mjs';
test('daily counter keeps trailing zero, tenths, negative balances and unknowns',()=>{
 for(const [value,label] of [[20,'20.0'],[19.26,'19.3'],[0,'0.0'],[-1.2,'-1.2'],[-0,'0.0'],[null,'—']])assert.equal(displayCounterTabs(value),label);
 assert.equal(displayCounterTabs(19,'whole'),'19');
 assert.equal(displayCounterTabs(tabLedger([{nutrients:{kcal:165}}],2000,'decimal').remaining),'18.3');
});
test('existing and new users get decimal and reset by default, explicit new settings persist',()=>{
 assert.deepEqual(counterPreferences(),{tabCounterVersion:1,tabMode:'decimal',showDailyReset:true});
 assert.deepEqual(counterPreferences({tabMode:'whole'}),counterPreferences());
 assert.deepEqual(counterPreferences({tabCounterVersion:1,tabMode:'whole',showDailyReset:false}),{tabCounterVersion:1,tabMode:'whole',showDailyReset:false});
});
test('daily reset removes only foods and intake confirmation for selected day',()=>{
 const earlier='2026-12-17',date='2026-12-18',journal={foods:[{id:'a',date,nutrients:{kcal:50}},{id:'b',date:earlier,nutrients:{kcal:100}},{id:'c',date,nutrients:{kcal:75}}],intakeConfirmations:[{id:earlier},{id:date}],boardSlots:[{id:'meal',date}],meals:[{id:'saved'}],moves:[{id:'workout',date}],water:[{id:'water',date}],target:2000};
 const expected=structuredClone(journal);
 assert.equal(resetDailyTabs(journal,'bad'),0);assert.deepEqual(journal,expected);
 assert.equal(resetDailyTabs(journal,date),2);
 assert.deepEqual(journal.foods,[expected.foods[1]]);assert.deepEqual(journal.intakeConfirmations,[expected.intakeConfirmations[0]]);
 for(const key of ['boardSlots','meals','moves','water','target'])assert.deepEqual(journal[key],expected[key]);
 assert.equal(tabLedger(journal.foods.filter(item=>item.date===date),journal.target,'decimal').remaining,20);
 assert.equal(resetDailyTabs(journal,date),0);
});
