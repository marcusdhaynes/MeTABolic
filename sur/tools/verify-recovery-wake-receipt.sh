#!/usr/bin/env bash
# Protected main only. Read-only GitHub evidence; no token mint or POST.
set -euo pipefail
test "$GITHUB_REPOSITORY" = marcusdhaynes/MeTABolic
test "$GITHUB_REF" = refs/heads/main && test "$GITHUB_REF_PROTECTED" = true
[[ "$RECOVERY_RECEIPT_ID" =~ ^[1-9][0-9]{0,19}$ && "$RECOVERY_RUN_ID" =~ ^[1-9][0-9]{0,19}$ && "$ORIGIN_ID" =~ ^[1-9][0-9]{0,19}$ && "$ORIGIN_ATTEMPT" = 1 && "$SOURCE_SHA" =~ ^[a-f0-9]{40}$ ]]
test "$RECOVERY_RUN_ID" = "$GITHUB_RUN_ID" && test "$GITHUB_SHA" = "$SOURCE_SHA"
test "$(jq -r .workflow_run.head_sha "$GITHUB_EVENT_PATH")" = "$SOURCE_SHA"
test "$(jq -r .workflow_run.head_branch "$GITHUB_EVENT_PATH")" = main
test "$(jq -r .workflow_run.head_repository.full_name "$GITHUB_EVENT_PATH")" = "$GITHUB_REPOSITORY"
test "$(jq -r .workflow_run.event "$GITHUB_EVENT_PATH")" = push
test "$(jq -r .workflow_run.conclusion "$GITHUB_EVENT_PATH")" = failure
root="$RUNNER_TEMP/sur-recovery-wake-receipt"; mkdir -p "$root"
base="repos/$GITHUB_REPOSITORY"
gh api "$base/actions/artifacts/$RECOVERY_RECEIPT_ID" > "$root/artifact.json"
test "$(jq -r .id "$root/artifact.json")" = "$RECOVERY_RECEIPT_ID"
test "$(jq -r .name "$root/artifact.json")" = "sur-recovery-dispatched-$SOURCE_SHA-$ORIGIN_ID-$ORIGIN_ATTEMPT"
test "$(jq -r .workflow_run.id "$root/artifact.json")" = "$RECOVERY_RUN_ID"
test "$(jq -r .workflow_run.head_sha "$root/artifact.json")" = "$SOURCE_SHA"
test "$(jq -r .expired "$root/artifact.json")" = false
size="$(jq -r .size_in_bytes "$root/artifact.json")"; digest="$(jq -r .digest "$root/artifact.json")"
[[ "$size" =~ ^[1-9][0-9]{0,4}$ && "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
test "$size" -le 16384
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 30 --max-filesize 16384 --header "Authorization: Bearer $GH_TOKEN" --header 'Accept: application/vnd.github+json' "https://api.github.com/$base/actions/artifacts/$RECOVERY_RECEIPT_ID/zip" --output "$root/receipt.zip"
test "$(stat -c %s "$root/receipt.zip")" = "$size"
printf '%s  %s\n' "${digest#sha256:}" "$root/receipt.zip" | sha256sum -c -
python3 - "$root/receipt.zip" "$root/receipt.json" <<'PY'
import sys,zipfile,stat,json
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.namelist()==['receipt.json']
    e=z.getinfo('receipt.json')
    assert not stat.S_ISLNK(e.external_attr>>16) and 0<e.file_size<=4096
    data=z.read(e)
    parsed=json.loads(data)
    assert isinstance(parsed,dict)
    with open(sys.argv[2],'wb') as f:f.write(data)
PY
origin="$(jq -r .workflow_run.id "$GITHUB_EVENT_PATH")"
attempt="$(jq -r .workflow_run.run_attempt "$GITHUB_EVENT_PATH")"
[[ "$origin" =~ ^[1-9][0-9]{0,19}$ && "$attempt" =~ ^[1-9][0-9]{0,19}$ ]]
gh api "$base/actions/runs/$origin" > "$root/original.json"
gh api "$base/actions/runs/$RECOVERY_RUN_ID" > "$root/recovery.json"
gh api "$base/actions/runs/$ORIGIN_ID" > "$root/fresh.json"
gh api "$base/actions/workflows/release.yml/runs?branch=main&per_page=100" > "$root/release-runs.json"
gh api "$base/actions/artifacts?name=sur-recovery-reserved-$SOURCE_SHA&per_page=100" > "$root/recovery-reservation.json"
test "$(jq .total_count "$root/recovery-reservation.json")" = 1
head="$(gh api "$base/git/ref/heads/main" --jq .object.sha)"
jq -n --arg sha "$SOURCE_SHA" --arg head "$head" --arg caller "$GITHUB_RUN_ID" --arg callerAttempt "$GITHUB_RUN_ATTEMPT" --arg origin "$origin" --arg attempt "$attempt" --slurpfile receipt "$root/receipt.json" --slurpfile art "$root/artifact.json" --slurpfile original "$root/original.json" --slurpfile recovery "$root/recovery.json" --slurpfile fresh "$root/fresh.json" --slurpfile list "$root/release-runs.json" --slurpfile marker "$root/recovery-reservation.json" '{receipt:$receipt[0],artifact:$art[0],markers:$marker[0].artifacts,source:$sha,head:$head,origin:$original[0],recovery:$recovery[0],fresh:$fresh[0],latest:$list[0].workflow_runs[0],runs:$list[0].workflow_runs,totalCount:$list[0].total_count,callerRun:$caller,callerAttempt:$callerAttempt,originEventId:$origin,originEventAttempt:$attempt}' > "$root/evidence.json"
node --input-type=module -e 'import fs from "node:fs";import {validateRecoveryWake} from "./sur/tools/recovery-wake-policy.mjs";if(!validateRecoveryWake(JSON.parse(fs.readFileSync(process.argv[1]))))process.exit(1);console.log("Exact protected recovery wake receipt verified")' "$root/evidence.json"
