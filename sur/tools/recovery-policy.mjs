// Held same-repo recovery decision. No API side effects in this module.
const SHA=/^[a-f0-9]{40}$/;
const NORMAL=['browser','package','live-catalog','deploy','Public delivery / apex','Public delivery / www'];
const PUBLISH='Publish qualified MeTABolic app-scoped v2 content';
const WAIT='Read immutable signed result from protected central pull authority';
export function recoveryDecision({repo,origin,latest,headSha,liveSha,jobs,timeoutMarker,historyVerified,pending,priorDispatched,now=Date.now()}){
 if(repo!=='marcusdhaynes/MeTABolic'||origin?.head_branch!=='main'||origin?.head_repository?.full_name!==repo||origin?.path!=='.github/workflows/release.yml'||!['push','workflow_dispatch'].includes(origin?.event)||origin?.status!=='completed'||origin?.conclusion!=='failure')return 'not approved normal main failure';
 if(!SHA.test(origin.head_sha)||origin.head_sha!==headSha||origin.head_sha!==liveSha||latest?.id!==origin.id||latest?.run_attempt!==origin.run_attempt)return 'stale or newer normal release';
 if(!Number.isSafeInteger(origin.run_attempt)||origin.run_attempt<1)return 'invalid run attempt';
 const ended=Date.parse(origin.updated_at);if(!Number.isFinite(ended)||now<ended||now-ended>12*60*60*1000)return 'outside recovery window';
 if(!Array.isArray(jobs)||!NORMAL.every(n=>jobs.filter(j=>j.name===n&&j.conclusion==='success'&&j.run_attempt===origin.run_attempt).length===1))return 'normal gates not green in current attempt';
 const p=jobs.filter(j=>j.name===PUBLISH&&j.run_attempt===origin.run_attempt);
 if(p.length!==1||p[0].conclusion!=='failure'||p[0].steps?.filter(s=>s.name===WAIT&&s.conclusion==='failure').length!==1||p[0].steps?.some(s=>s.name==='Persist immutable objects and pending journal before Pages deployment'&&s.conclusion==='success'))return 'not pre-history signer wait failure';
 if(!timeoutMarker)return 'not exact bounded pull timeout';
 if(!historyVerified||pending)return 'history unsafe or unresolved pending';
 if(priorDispatched)return 'bounded retry already dispatched';
 return 'retry';
}
