import {test} from 'node:test';import assert from 'node:assert/strict';import {recoveryDecision} from '../tools/recovery-policy.mjs';
test('only exact current normal verified pull timeout can cause one fresh run',()=>{
 const sha='a'.repeat(40),repo='marcusdhaynes/MeTABolic',origin={id:123,head_sha:sha,head_branch:'main',head_repository:{full_name:repo},path:'.github/workflows/release.yml',event:'push',status:'completed',conclusion:'failure',run_attempt:1,updated_at:'2026-12-23T00:00:00Z'};
 const jobs=['browser','package','live-catalog','deploy','Public delivery / apex','Public delivery / www'].map(name=>({name,conclusion:'success',run_attempt:1}));
 jobs.push({name:'Publish qualified MeTABolic app-scoped v2 content',conclusion:'failure',run_attempt:1,steps:[{name:'Read immutable signed result from protected central pull authority',conclusion:'failure'},{name:'Persist immutable objects and pending journal before Pages deployment',conclusion:'skipped'}]});
 const good={repo,origin,latest:origin,headSha:sha,liveSha:sha,jobs,timeoutMarker:true,historyVerified:true,pending:false,priorDispatched:false,now:Date.parse('2026-12-23T00:05:00Z')};
 assert.equal(recoveryDecision(good),'retry');
 for(const patch of [{headSha:'b'.repeat(40)},{liveSha:'b'.repeat(40)},{latest:{...origin,id:124}},{latest:{...origin,run_attempt:2}},{origin:{...origin,event:'pull_request'}},{origin:{...origin,status:'in_progress'}},{origin:{...origin,head_repository:{full_name:'other/repo'}}},{jobs:jobs.filter(j=>j.name!=='deploy')},{jobs:jobs.map(j=>j.name==='deploy'?{...j,run_attempt:2}:j)},{timeoutMarker:false},{historyVerified:false},{pending:true},{priorDispatched:true},{now:Date.parse('2026-12-24T00:05:00Z')}])assert.notEqual(recoveryDecision({...good,...patch}),'retry');
 const afterPending=structuredClone(jobs);afterPending[6].steps[1].conclusion='success';assert.notEqual(recoveryDecision({...good,jobs:afterPending}),'retry');
 console.log('PASS one bounded recovery, current main/live/normal gates and fresh attempt required; no retry on pending journal or non-timeout failure');
});
