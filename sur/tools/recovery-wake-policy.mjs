// Pure fail-closed provenance for the recovery -> existing event-wake path.
// No API calls, secrets, artifact execution, or signing capability.
const REPO='marcusdhaynes/MeTABolic', RELEASE='.github/workflows/release.yml', RECOVER='.github/workflows/recover-infrastructure.yml';
const ID=/^[1-9][0-9]{0,19}$/, SHA=/^[a-f0-9]{40}$/, DIGEST=/^sha256:[a-f0-9]{64}$/;
const eq=(a,b)=>String(a)===String(b), id=x=>ID.test(String(x)), date=x=>Date.parse(x);
const same=(r,s,path)=>r&&r.repository?.full_name===REPO&&r.head_repository?.full_name===REPO&&r.head_branch==='main'&&r.head_sha===s&&r.path===path&&id(r.id)&&id(r.run_attempt);
const validMarker=(a,name,run,source)=>a&&a.name===name&&a.expired===false&&id(a.id)&&DIGEST.test(a.digest)&&eq(a.workflow_run?.id,run)&&a.workflow_run?.head_sha===source;
export function freshRecoveryDecision({source,head,origin,recovery,latest,runs,totalCount,markers,startedAt,accepted,now=Date.now()}){
 if(!SHA.test(source)||head!==source||accepted!==204||!same(origin,source,RELEASE)||origin.event!=='push'||origin.status!=='completed'||origin.conclusion!=='failure'||Number(origin.run_attempt)>=3||!same(recovery,source,RECOVER)||recovery.event!=='workflow_run'||recovery.status!=='in_progress'||!id(recovery.run_attempt)||!id(origin.workflow_id))return {decision:'stop'};
 const start=date(startedAt),rStart=date(recovery.created_at),originEnd=date(origin.updated_at);
 if(![start,rStart,originEnd,now].every(Number.isFinite)||start<originEnd||start<rStart||start>now||now-start>20*60_000)return {decision:'stop'};
 if(!Array.isArray(markers)||markers.length!==1||!validMarker(markers[0],'sur-recovery-reserved-'+source,recovery.id,source))return {decision:'stop'};
 if(!Array.isArray(runs)||runs.length<1||runs.length>100||!Number.isSafeInteger(totalCount)||totalCount<runs.length||!latest)return {decision:'stop'};
 const dates=runs.map(r=>date(r.created_at));
 if(dates.some((v,i)=>!Number.isFinite(v)||(i>0&&v>dates[i-1])))return {decision:'stop'};
 if(!eq(latest.id,runs[0].id)||!eq(latest.run_attempt,runs[0].run_attempt)||latest.head_sha!==runs[0].head_sha)return {decision:'stop'};
 // If pagination could omit concurrent successor candidates at the dispatch
 // boundary, deny rather than trust an incomplete observation.
 if(totalCount>runs.length&&dates[dates.length-1]>=start)return {decision:'stop'};
 const after=runs.filter(r=>date(r.created_at)>=start&&!eq(r.id,origin.id));
 if(after.length===0&&eq(latest.id,origin.id)&&eq(latest.run_attempt,origin.run_attempt))return {decision:'wait'};
 if(after.length!==1)return {decision:'stop'};
 const fresh=after[0];
 if(!same(fresh,source,RELEASE)||!eq(fresh.id,latest.id)||!eq(fresh.run_attempt,1)||!eq(fresh.workflow_id,origin.workflow_id)||fresh.event!=='workflow_dispatch'||fresh.actor?.login!=='github-actions[bot]'||fresh.triggering_actor?.login!=='github-actions[bot]'||date(fresh.created_at)>now||!['queued','in_progress'].includes(fresh.status))return {decision:'stop'};
 return {decision:'observe',receipt:{schemaVersion:1,source_sha:source,origin_run:String(origin.id),origin_attempt:String(origin.run_attempt),recovery_run:String(recovery.id),recovery_attempt:String(recovery.run_attempt),fresh_run:String(fresh.id),fresh_attempt:'1',reservation_id:String(markers[0].id),reservation_digest:markers[0].digest,dispatch_status:204,dispatch_started_at:startedAt,fresh_created_at:fresh.created_at}};
}
export function validateRecoveryWake({receipt,artifact,markers,source,head,origin,recovery,fresh,latest,runs,totalCount,callerRun,callerAttempt,originEventId,originEventAttempt,now=Date.now()}){
 if(!receipt||!SHA.test(source)||head!==source||receipt.schemaVersion!==1||receipt.source_sha!==source||receipt.dispatch_status!==204||!id(receipt.origin_run)||!id(receipt.origin_attempt)||!id(receipt.recovery_run)||!id(receipt.recovery_attempt)||!id(receipt.fresh_run)||receipt.fresh_attempt!=='1'||!id(receipt.reservation_id)||!DIGEST.test(receipt.reservation_digest))return false;
 if(!eq(receipt.recovery_run,callerRun)||!eq(receipt.recovery_attempt,callerAttempt)||!eq(receipt.origin_run,originEventId)||!eq(receipt.origin_attempt,originEventAttempt))return false;
 if(!same(origin,source,RELEASE)||!eq(origin.id,receipt.origin_run)||!eq(origin.run_attempt,receipt.origin_attempt)||origin.event!=='push'||origin.status!=='completed'||origin.conclusion!=='failure'||Number(origin.run_attempt)>=3)return false;
 if(!same(recovery,source,RECOVER)||!eq(recovery.id,receipt.recovery_run)||!eq(recovery.run_attempt,receipt.recovery_attempt)||recovery.event!=='workflow_run'||recovery.status!=='in_progress')return false;
 if(!same(fresh,source,RELEASE)||!eq(fresh.id,receipt.fresh_run)||!eq(fresh.run_attempt,1)||!eq(fresh.workflow_id,origin.workflow_id)||fresh.event!=='workflow_dispatch'||fresh.actor?.login!=='github-actions[bot]'||fresh.triggering_actor?.login!=='github-actions[bot]'||!['queued','in_progress'].includes(fresh.status)||!eq(latest?.id,fresh.id)||!eq(latest?.run_attempt,1)||latest?.head_sha!==source)return false;
 if(!Array.isArray(markers)||markers.length!==1||!validMarker(markers[0],'sur-recovery-reserved-'+source,recovery.id,source)||!eq(markers[0].id,receipt.reservation_id)||markers[0].digest!==receipt.reservation_digest)return false;
 if(!validMarker(artifact,'sur-recovery-dispatched-'+source+'-'+receipt.fresh_run+'-1',recovery.id,source))return false;
 const reconstructed=freshRecoveryDecision({source,head,origin,recovery,latest,runs,totalCount,markers,startedAt:receipt.dispatch_started_at,accepted:receipt.dispatch_status,now});
 return reconstructed.decision==='observe'&&Object.keys(receipt).length===Object.keys(reconstructed.receipt).length&&Object.entries(reconstructed.receipt).every(([k,v])=>receipt[k]===v)&&receipt.fresh_created_at===fresh.created_at;
}
