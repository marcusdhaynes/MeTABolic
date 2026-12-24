import json, os, pathlib, subprocess, tempfile, textwrap
from unittest.mock import patch
from contextlib import redirect_stdout
from io import StringIO
s=pathlib.Path('.github/workflows/recover-infrastructure.yml').read_text(); code=compile(textwrap.dedent(s.split("          python3 - <<'PY'\n",1)[1].split('\n          PY\n',1)[0]),'workflow','exec')
source='a'*40; repo='marcusdhaynes/MeTABolic'; base=f'repos/{repo}'; run={'id':123,'run_attempt':1,'event':'push','head_branch':'main','head_repository':{'full_name':repo},'head_sha':source,'name':'Release qualification and Pages','status':'completed','conclusion':'failure'}

def fixture(name, *, v2=True, recovery=True, reserved=False, latest=True, valid=True, protected=True, mac=False, stale=False, expected):
 with tempfile.TemporaryDirectory() as temp:
  t=pathlib.Path(temp); event=run.copy(); calls=[]
  if mac:event['name']='MeTABolic qualification'
  (t/'event').write_text(json.dumps({'workflow_run':event}));(t/'out').touch()
  job={'id':456,'name':'qualify (macos-latest)' if mac else 'Public delivery / www','conclusion':'cancelled' if mac else 'failure','steps':[] if mac else [{'name':'Verify actual public entry and published release'}]}
  def fake(args, **kw):
   method=args[3];path=args[-1];calls.append((method,path))
   if path==f'{base}/actions/runs/123': return json.dumps({**event,'run_attempt':2 if stale else 1})
   if path==f'{base}/git/ref/heads/main':return json.dumps({'object':{'sha':source}})
   if path==f'{base}/actions/runs/123/attempts/1/jobs?per_page=100':return json.dumps({'jobs':[job]})
   if path==f'{base}/actions/jobs/456/logs':return '\n'.join(f'Public launch verification {i}: HTTPS request https://www.somniel.com/metabolic/: '+('UND_ERR_CONNECT_TIMEOUT' if valid else 'TLS certificate mismatch') for i in range(1,7))
   if path==f'{base}/actions/workflows/release.yml/runs?branch=main&per_page=1':return json.dumps({'workflow_runs':[event if latest else {**event,'id':999}]})
   if path==f'{base}/actions/artifacts?name=sur-recovery-reserved-{source}&per_page=100':return json.dumps({'total_count':1 if reserved else 0,'artifacts':[{'name':'reservation'}] if reserved else []})
   if path==f'{base}/actions/jobs/456/rerun' and method=='POST':return ''
   raise AssertionError(args)
  env={'GITHUB_REPOSITORY':repo,'GITHUB_EVENT_PATH':str(t/'event'),'GITHUB_SHA':source,'GITHUB_REF':'refs/heads/main','GITHUB_REF_PROTECTED':str(protected).lower(),'RUNNER_TEMP':temp,'GITHUB_OUTPUT':str(t/'out'),'SUR_V2_ENABLED':str(v2).lower(),'SUR_RECOVERY_ENABLED':str(recovery).lower()}
  with patch.dict(os.environ,env,clear=True),patch.object(subprocess,'check_output',side_effect=fake),redirect_stdout(StringIO()):
   try:exec(code,{})
   except SystemExit:pass
  observed='fresh' if 'fresh=true' in (t/'out').read_text() else 'targeted' if any(m=='POST' for m,p in calls) else 'stop'
  assert observed==expected,(name,observed,expected,calls)
  if observed=='fresh':
   receipt=json.loads((t/'sur-infra-recovery/reservation.json').read_text());assert receipt['source_sha']==source and receipt['origin_run']=='123' and receipt['origin_attempt']=='1';assert not any(m=='POST' for m,p in calls)
  print('PASS',name)
fixture('SUR v2 exact network timeout reserves fresh release, no partial rerun',expected='fresh')
fixture('same source already reserved',reserved=True,expected='stop')
fixture('newer publish exists',latest=False,expected='stop')
fixture('recovery disabled',recovery=False,expected='stop')
fixture('other failure, not network',valid=False,expected='stop')
fixture('unprotected ref',protected=False,expected='stop')
fixture('stale attempt',stale=True,expected='stop')
fixture('non-SUR preserves legacy targeted retry',v2=False,expected='targeted')
fixture('SUR macOS qualification retains targeted recovery',mac=True,expected='targeted')
