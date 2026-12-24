import test from 'node:test';
import assert from 'node:assert/strict';
import {wakeDecision} from './signer-wake-policy.mjs';
const id='123',attempt='1',sha='a'.repeat(40),repo='marcusdhaynes/MeTABolic';
function base(){return {id,attempt,sha,head:sha,run:{id,run_attempt:1,head_sha:sha,head_branch:'main',path:'.github/workflows/release.yml',repository:{full_name:repo},head_repository:{full_name:repo},event:'push',status:'in_progress'},latest:{id,run_attempt:1},jobs:[...['browser','package','live-catalog','deploy','Public delivery / apex','Public delivery / www'].map(name=>({name,status:'completed',conclusion:'success'})),{name:'Publish qualified MeTABolic app-scoped v2 content',status:'in_progress',steps:[{name:'Read immutable signed result from protected central pull authority',status:'in_progress'}]}],artifacts:[{id:456,name:'sur-sign-request-1',expired:false,digest:'sha256:'+'b'.repeat(64),workflow_run:{id,head_sha:sha}}],reserved:false};}
test('only independently identified current active request wakes signer',()=>assert.equal(wakeDecision(base()),'dispatch'));
test('reject stale, fork, wrong workflow, duplicate or failed jobs, bad digest, reserved, finished caller',()=>{
 for(const mutate of [e=>e.head='c'.repeat(40),e=>e.run.head_repository.full_name='other/MeTABolic',e=>e.run.path='.github/workflows/other.yml',e=>e.latest.id=999,e=>e.jobs.push(e.jobs[0]),e=>e.jobs[0].conclusion='failure',e=>e.artifacts.push(e.artifacts[0]),e=>e.artifacts[0].digest='invalid',e=>e.reserved=true,e=>e.run.status='completed',e=>e.jobs.at(-1).status='completed']){const v=base();mutate(v);assert.equal(wakeDecision(v),'stop');}
});
test('wait when normal gates or immutable request not ready',()=>{
 for(const mutate of [e=>e.jobs[0].status='in_progress'&& (e.jobs[0].conclusion=null),e=>e.artifacts=[],e=>e.jobs.at(-1).steps[0].status='pending']){const v=base();mutate(v);assert.equal(wakeDecision(v),'wait');}
});
