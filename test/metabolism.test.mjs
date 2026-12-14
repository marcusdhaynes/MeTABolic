import test from 'node:test';import assert from 'node:assert/strict';import {metabolicPlan,FRUITS} from '../public/metabolism.mjs';import {tabs} from '../public/core.mjs';
const p={sex:'female',age:28,height:165,weight:62,routine:'moderate',goal:'maintain',exerciseMinutes:30,intensity:'moderate'};
test('resting formula and additive estimate',()=>{const x=metabolicPlan(p);assert.equal(x.bmr,1350);assert.equal(x.tdee,x.bmr+x.neat+x.eat+x.tef);assert.ok(x.eat>0);assert.equal(tabs(x.maintenance,x.maintenance),x.maintenance/100)});
test('exercise excludes resting component and TEF uses actual intake when supplied',()=>{const x=metabolicPlan(p,[{minutes:30,intensity:'moderate'}],1800);assert.equal(x.eat,130);assert.equal(x.tef,180);assert.equal(metabolicPlan(p,[],0).eat,0)});
test('invalid adult profile not invented',()=>{assert.equal(metabolicPlan(null),null);assert.equal(metabolicPlan({...p,age:15}),null);assert.equal(metabolicPlan({...p,routine:'invalid'}),null)});
test('circle plus ten unique fruit outlines',()=>{assert.equal(Object.keys(FRUITS).length,11);assert.equal(new Set(Object.values(FRUITS)).size,11)});
