import test from 'node:test';
import assert from 'node:assert/strict';
import {freshRecoveryDecision,validateRecoveryWake} from './recovery-wake-policy.mjs';
import {wakeDecision} from './signer-wake-policy.mjs';
const source='6e2cf327a4fe61c3a2d48b83d25b666e013088c1', REPO='marcusdhaynes/MeTABolic';
const iso=n=>new Date(Date.UTC(2026,11,24,5,14,n)).toISOString();
const base={repository:{full_name:REPO},head_repository:{full_name:REPO},head_branch:'main',head_sha:source,run_attempt:1};
const original={...base,id:51514197012,workflow_id:1234,path:'.github/workflows/release.yml',event:'push',status:'completed',conclusion:'failure',created_at:iso(0),updated_at:iso(40)};
const recovery={...base,id:51515952941,path:'.github/workflows/recover-infrastructure.yml',event:'workflow_run',status:'in_progress',created_at:iso(45)};
const successor={...base,id:51515981955,workflow_id:1234,path:'.github/workflows/release.yml',event:'workflow_dispatch',actor:{login:'github-actions[bot]'},triggering_actor:{login:'github-actions[bot]'},status:'in_progress',created_at:iso(56)};
const reservation={id:17738900001,name:'sur-recovery-reserved-'+source,expired:false,digest:'sha256:'+'a'.repeat(64),workflow_run:{id:recovery.id,head_sha:source}};
const evidence=()=>structuredClone({source,head:source,origin:original,recovery,latest:successor,runs:[successor,original],totalCount:2,markers:[reservation],startedAt:iso(55),accepted:204,now:Date.parse(iso(58))});
const good=freshRecoveryDecision(evidence());const receipt=good.receipt;
const got={id:17738900002,name:'sur-recovery-dispatched-'+source+'-'+successor.id+'-1',expired:false,digest:'sha256:'+'b'.repeat(64),workflow_run:{id:recovery.id,head_sha:source}};
const provenance=()=>structuredClone({receipt,artifact:got,markers:[reservation],source,head:source,origin:original,recovery,fresh:successor,latest:successor,runs:[successor,original],totalCount:2,callerRun:String(recovery.id),callerAttempt:'1',originEventId:String(original.id),originEventAttempt:'1',now:Date.parse(iso(59))});
test('exact observed accepted recovery successor produces one immutable receipt',()=>{assert.equal(good.decision,'observe');assert.equal(receipt.fresh_run,String(successor.id));assert.equal(receipt.fresh_attempt,'1');assert.ok(validateRecoveryWake(provenance()));});
test('still exact origin latest means only bounded waiting; no dispatch',()=>{let e=evidence();e.latest=original;e.runs=[original];e.totalCount=1;assert.equal(freshRecoveryDecision(e).decision,'wait')});
for(const [name,mutate] of Object.entries({
 'ambiguous non-204 dispatch':e=>e.accepted=0,
 'newer protected main':e=>e.head='f'.repeat(40),
 'wrong origin path':e=>e.origin.path='.github/workflows/other.yml',
 'unrelated origin actor event':e=>e.origin.event='workflow_dispatch',
 'duplicate recovery reservation':e=>e.markers.push({...reservation,id:3}),
 'reservation from other run':e=>e.markers[0].workflow_run.id=3,
 'expired reservation':e=>e.markers[0].expired=true,
 'unverified reservation hash':e=>e.markers[0].digest=null,
 'second concurrent dispatch':e=>{const x={...successor,id:51515981956,created_at:iso(57)};e.runs.unshift(x);e.latest=x;e.totalCount++},
 'incomplete pagination at dispatch boundary':e=>{e.runs=[successor];e.totalCount=101;},
 'human successor dispatch':e=>{e.runs[0].actor.login='marcusdhaynes';e.latest.actor.login='marcusdhaynes'},
 'rerun successor':e=>{e.runs[0].run_attempt=2;e.latest.run_attempt=2},
 'wrong source':e=>{e.runs[0].head_sha='f'.repeat(40);e.latest.head_sha='f'.repeat(40)},
 'successor no longer latest':e=>{e.latest=original},
 'old dispatch':e=>e.startedAt=iso(20),
 'expired observation window':e=>e.now+=21*60_000,
 'completed successor':e=>{e.runs[0].status='completed';e.latest.status='completed'},
 'wrong recovery workflow':e=>e.recovery.path='.github/workflows/wrong.yml'
}))test('fresh gate rejects '+name,()=>{const e=evidence();mutate(e);assert.equal(freshRecoveryDecision(e).decision,'stop')});
for(const [name,mutate] of Object.entries({
 'wrong caller run':e=>e.callerRun='42',
 'rerun caller':e=>e.callerAttempt='2',
 'wrong original event':e=>e.originEventId='42',
 'wrong original attempt':e=>e.originEventAttempt='2',
 'receipt status not accepted':e=>e.receipt.dispatch_status=0,
 'wrong source':e=>e.head='f'.repeat(40),
 'receipt from other workflow run':e=>e.artifact.workflow_run.id=5,
 'receipt digest missing':e=>e.artifact.digest=null,
 'fresh run changed':e=>e.fresh.id=5,
 'signature request run rerun':e=>e.fresh.run_attempt=2,
 'fresh no longer latest':e=>e.latest.id=5,
 'changed reservation digest':e=>e.markers[0].digest='sha256:'+'f'.repeat(64),
 'reservation ambiguity':e=>e.markers.push({...reservation,id:7}),
 'completed recovery caller':e=>e.recovery.status='completed',
 'expired wake window':e=>e.now+=21*60_000,
 'changed receipt date':e=>e.receipt.fresh_created_at=iso(57),
 'another late observed dispatch':e=>{const other={...successor,id:51515981956,created_at:iso(57)};e.runs.unshift(other);e.latest=other;e.totalCount++},
 'unexpected extra receipt field':e=>e.receipt.untrusted='x'
}))test('protected wake provenance rejects '+name,()=>{const e=provenance();mutate(e);assert.equal(validateRecoveryWake(e),false)});
test('unchanged exact wakeDecision still requires active publisher + gates + immutable request and refuses prior reservation',()=>{
 const names=['browser','package','live-catalog','deploy','Public delivery / apex','Public delivery / www'];
 const e={run:successor,attempt:'1',id:String(successor.id),sha:source,head:source,latest:successor,jobs:names.map(name=>({name,status:'completed',conclusion:'success'})),artifacts:[],reserved:false};
 assert.equal(wakeDecision(e),'wait');
 e.jobs.push({name:'Publish qualified MeTABolic app-scoped v2 content',status:'in_progress',steps:[{name:'Read immutable signed result from protected central pull authority',status:'in_progress'}]});
 assert.equal(wakeDecision(e),'wait');
 e.artifacts.push({id:17738918996,name:'sur-sign-request-1',expired:false,digest:'sha256:'+'c'.repeat(64),workflow_run:{id:successor.id,head_sha:source}});
 assert.equal(wakeDecision(e),'dispatch');
 e.reserved=true;assert.equal(wakeDecision(e),'stop');
});
