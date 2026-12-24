#!/usr/bin/env bash
set -euo pipefail
base="repos/$GITHUB_REPOSITORY"
mkdir -p sur/dist "$RUNNER_TEMP/mac-held"
gh api "$base/actions/artifacts/17759484098" > "$RUNNER_TEMP/mac-held/input.json"
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 90 --max-filesize 8134199 --header "Authorization: Bearer $GH_TOKEN" --header 'Accept: application/vnd.github+json' "https://api.github.com/$base/actions/artifacts/17759484098/zip" --output "$RUNNER_TEMP/mac-held/input.zip"
python3 - <<'PY'
import os,pathlib,json,hashlib,zipfile,io
p=pathlib.Path(os.environ['RUNNER_TEMP'])/'mac-held';a=json.loads((p/'input.json').read_text());b=(p/'input.zip').read_bytes()
assert a['id']==17759484098 and a['workflow_run']['id']==51566268070 and a['workflow_run']['head_sha']=='fc4f66b10a321da868cd198573a097855b0b3ffb' and not a['expired'] and a['size_in_bytes']==len(b)==8134199
assert a['digest']=='sha256:b8d5cb76f6edbe950a2fb4e5bf705efadac1eece1a16e3ec27f7d752729c512c'=='sha256:'+hashlib.sha256(b).hexdigest()
with zipfile.ZipFile(io.BytesIO(b)) as z:
 assert set(z.namelist())=={'sur-bundle.tar.gz','genuine-delta-evidence.json'}
 for n in z.namelist():(pathlib.Path('sur/dist')/n).write_bytes(z.read(n))
e=json.loads(pathlib.Path('sur/dist/genuine-delta-evidence.json').read_text())
assert e['priorId']=='metabolic-565bfc102809e99e-1000376' and e['priorRawSha']=='26ed9bd9551b7edda0e83e23be23021a0f04bea1d7677f9e2cbb75fd777cb610' and e['targetId']=='metabolic-2595e1d50cd4b9b9-1000379' and e['targetSha']=='988317af74ee59931f4b559c3aabb306847847397583caa050b32e1437bd3ac0' and e['delta']==12637 and len(e['missing'])==1
print('PASS exact original verified signed factory input ZIP reused, no target objects')
PY
