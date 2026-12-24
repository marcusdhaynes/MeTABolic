// Pure fail-closed gate for the event-driven, non-signing wakeup.
const ID=/^[1-9][0-9]{0,19}$/, SHA=/^[0-9a-f]{40}$/, DIGEST=/^sha256:[0-9a-f]{64}$/;
const NAME='Publish qualified MeTABolic app-scoped v2 content';
const GATES=['browser','package','live-catalog','deploy','Public delivery / apex','Public delivery / www'];
const equalId=(a,b)=>String(a)===String(b);
export function wakeDecision({run,attempt,id,sha,head,latest,jobs,artifacts,reserved}){
 if(!ID.test(String(id))||!ID.test(String(attempt))||!SHA.test(sha)||head!==sha||!run||!latest||!equalId(run.id,id)||!equalId(run.run_attempt,attempt)||run.head_sha!==sha||run.head_branch!=='main'||run.path!=='.github/workflows/release.yml'||run.repository?.full_name!=='marcusdhaynes/MeTABolic'||run.head_repository?.full_name!=='marcusdhaynes/MeTABolic'||!['push','workflow_dispatch'].includes(run.event)||!equalId(latest.id,id)||!equalId(latest.run_attempt,attempt))return 'stop';
 if(run.status!=='in_progress'||reserved===true)return 'stop';
 if(!Array.isArray(jobs)||!Array.isArray(artifacts))return 'stop';
 const named=n=>jobs.filter(j=>j.name===n);
 if(GATES.some(n=>named(n).length>1))return 'stop';
 if(GATES.some(n=>named(n).some(j=>j.status==='completed'&&j.conclusion!=='success')))return 'stop';
 if(GATES.some(n=>named(n).length!==1||named(n)[0].conclusion!=='success'))return 'wait';
 const publishers=named(NAME);if(publishers.length>1)return 'stop';if(publishers.length===0)return 'wait';
 const publisher=publishers[0];if(publisher.status==='completed')return 'stop';if(publisher.status!=='in_progress')return 'wait';
 const waitSteps=publisher.steps?.filter(s=>s.name==='Read immutable signed result from protected central pull authority')||[];
 if(waitSteps.length>1)return 'stop';if(waitSteps[0]?.status!=='in_progress')return 'wait';
 const matching=artifacts.filter(a=>a.name==='sur-sign-request-'+attempt&&!a.expired);
 if(matching.length!==1)return matching.length>1?'stop':'wait';
 const art=matching[0];
 if(!ID.test(String(art.id))||!DIGEST.test(art.digest)||!equalId(art.workflow_run?.id,id)||art.workflow_run?.head_sha!==sha)return 'stop';
 return 'dispatch';
}
