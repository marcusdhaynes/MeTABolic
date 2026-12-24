// Static scope contract; no secret values, API calls or privileged workflow runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const child=read('sur-content-v2-event-wake.yml');
const caller=read('recover-infrastructure.yml');
const wakeCaller=caller.split('\n  wake-recovered-release:\n')[1];
const [wait,wake]=child.split('\n  wake:\n');

test('recovery forwards exactly the named environment secret; no inheritance, OIDC or extra token scope',()=>{
 assert.match(child,/^  workflow_call:\n    secrets:\n      SUR_WAKE_APP_PRIVATE_KEY: \{required: true\}\n    inputs:/m);
 assert.match(wakeCaller,/^    permissions:\n      contents: read\n      actions: read\n    uses: \.\/\.github\/workflows\/sur-content-v2-event-wake\.yml\n    secrets:\n      SUR_WAKE_APP_PRIVATE_KEY: \$\{\{ secrets\.SUR_WAKE_APP_PRIVATE_KEY \}\}\n    with:/m);
 assert.equal((wakeCaller.match(/secrets\.[A-Z_]+/g)||[]).join(','),'secrets.SUR_WAKE_APP_PRIVATE_KEY');
 assert.equal((child.match(/secrets\.[A-Z_]+/g)||[]).join(','),'secrets.SUR_WAKE_APP_PRIVATE_KEY');
 assert.doesNotMatch(child+wakeCaller,/secrets:\s*inherit|id-token:\s*write/);
 assert.doesNotMatch(wakeCaller,/environment:|permission-actions:|private-key:/);
});

test('protected child owns the one wake-only credential and no other job receives it',()=>{
 assert.match(child,/^permissions:\n  contents: read\n  actions: read\nconcurrency:/m);
 assert.doesNotMatch(wait,/secrets\.|environment:|create-github-app-token|permission-actions:/);
 assert.match(wake,/^    environment: sur-dispatch-metabolic$/m);
 assert.match(wake,/^        uses: actions\/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e\n        with:\n          app-id: \$\{\{ vars\.SUR_WAKE_APP_ID \}\}\n          private-key: \$\{\{ secrets\.SUR_WAKE_APP_PRIVATE_KEY \}\}\n          owner: marcusdhaynes\n          repositories: Somniel-SUR-Signer\n          permission-actions: write$/m);
 assert.equal((child.match(/create-github-app-token@/g)||[]).length,1);
 assert.equal((wake.match(/gh api --method POST/g)||[]).length,1);
 assert.match(wake,/gh api --method POST --include repos\/marcusdhaynes\/Somniel-SUR-Signer\/actions\/workflows\/sur-sign\.yml\/dispatches -f ref=main/);
});

test('direct push wake remains independent and protected recovery provenance and reservation precede token mint',()=>{
 assert.match(child,/^  workflow_run:\n    workflows: \["Release qualification and Pages"\]\n    types: \[in_progress\]\n    branches: \[main\]\n  workflow_call:$/m);
 assert.match(child,/group: metabolic-signer-wakeup-\$\{\{ inputs\.fresh_id \|\| github\.event\.workflow_run\.id \}\}-\$\{\{ inputs\.fresh_attempt \|\| github\.event\.workflow_run\.run_attempt \}\}\n  cancel-in-progress: false/);
 for(const section of [wait,wake,wakeCaller]){
  for(const guard of ["github.repository == 'marcusdhaynes/MeTABolic'","github.ref == 'refs/heads/main'","github.ref_protected","vars.SUR_CONTENT_V2_ENABLED == 'true'","vars.SUR_CONTENT_V2_EVENT_WAKE_ENABLED == 'true'"])assert.ok(section.includes(guard),guard);
 }
 assert.match(wait,/if: inputs\.recovery_receipt_id != ''\n        run: bash sur\/tools\/verify-recovery-wake-receipt\.sh/);
 assert.match(wake,/if: inputs\.recovery_receipt_id != ''\n        run: bash sur\/tools\/verify-recovery-wake-receipt\.sh/);
 assert.match(wakeCaller,/recovery_receipt_id: \$\{\{ needs\.recover\.outputs\.receipt_id \}\}/);
 assert.match(wakeCaller,/recovery_run_id: \$\{\{ github\.run_id \}\}/);
 assert.match(wakeCaller,/fresh_id: \$\{\{ needs\.recover\.outputs\.fresh_id \}\}/);
 assert.match(wait,/Persist exact request wake reservation/);
 const mint=wake.indexOf('Mint scoped central wake-only App token');
 for(const check of ['verify-recovery-wake-receipt.sh','global-reservation-list.json','test "$GITHUB_SHA" = "$SOURCE_SHA"','wakeDecision(JSON.parse'])assert.ok(wake.indexOf(check)>=0&&wake.indexOf(check)<mint,check);
});
