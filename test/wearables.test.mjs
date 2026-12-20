import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeDaily,sleepHours,readDaily} from '../public/wearables.mjs';
test('daily imports are idempotent and preserve manual fields',()=>{
 const entries=[{id:'manual',date:'2026-12-19',sleep:7}];
 assert.equal(mergeDaily(entries,{date:'2026-12-19',sleep:8,steps:100}),true);
 assert.equal(entries[0].sleep,7);
 assert.equal(mergeDaily(entries,{date:'2026-12-19',sleep:8,steps:100}),false);
 mergeDaily(entries,{date:'2026-12-19',steps:200});
 assert.equal(entries[0].steps,200);assert.equal(entries.length,1);
});
test('overlapping sleep stages are not counted twice',()=>{
 const s=(a,b,stage)=>({startDate:'2026-12-19T'+a+':00Z',endDate:'2026-12-19T'+b+':00Z',stage});
 assert.equal(sleepHours([s('01:00','04:00','asleep'),s('02:00','05:00','deep'),s('05:00','06:00','awake')]),4);
});
test('partial permission failure does not fabricate data',async()=>{
 const health={readSamples:async()=>({samples:[]}),queryAggregated:async({dataType})=>{if(dataType!=='steps')throw Error('denied');return {samples:[{value:42}]}}};
 assert.deepEqual(await readDaily(health,'2026-12-19'),{date:'2026-12-19',steps:42});
});
