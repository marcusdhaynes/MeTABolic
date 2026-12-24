#!/usr/bin/env python3
"""Exact one-time read-only audit. Never writes history, signs, or deploys."""
import concurrent.futures, hashlib, json, os, pathlib, re, shutil, subprocess, sys, tarfile, time, urllib.error, urllib.parse, urllib.request, zipfile
REPO='marcusdhaynes/MeTABolic'
SOURCE='bcd7426f2baccd4191696a5419422c31f300acbe'
HEAD='c98b1a9d66a70a8c52eef23820163d1beea4a92d'
RUN=51539508699
PUBLISH=159289332037
PACKAGE=159284752891
DEPLOY=159289001601
RELEASE='metabolic-dd340c0aa33838af-1000371'
CANDIDATE='183e678e94b1203e3b3c5e4a607c6f1f8a4077b5d3de61945bcf1638a94c100d'
PRIOR_RELEASE='metabolic-cfde8468df5918af-1000369'
PRIOR_BLOB='d413863bd5fa28dda088887f76f68a0356b95781'
PENDING=b'{"source":"bcd7426f2baccd4191696a5419422c31f300acbe","run":"51539508699","manifestSha256":"183e678e94b1203e3b3c5e4a607c6f1f8a4077b5d3de61945bcf1638a94c100d"}'
ARTIFACTS={
 'qualified':(17749331274,'metabolic-qualified-web',34427028,'18a7a0a097a73ab7f262d5e7588ad7215f17a2a858180d334a4c96d3f01c2c1d','metabolic-web.tar',128,PACKAGE),
 'ordinary':(17748647480,'github-pages',39741535,'802ded1f79148af59d9926c9d02a9c4594ca65db2c82ad373d73b0359bb6987f','artifact.tar',256,PACKAGE),
 'signed':(17750190151,'metabolic-sur-v2-qualified-pages',43652165,'712d51b7f634080dbcb829a7b819572ff5fae4c8d2b59789782c5f8fc865929e','artifact.tar',256,PUBLISH),
}
PIN='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q=='
MB=1024*1024
def need(ok,msg):
 if not ok: raise RuntimeError(msg)
def digest(b):return hashlib.sha256(b).hexdigest()
def file_digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for b in iter(lambda:f.read(MB),b''):h.update(b)
 return h.hexdigest()
def git(root,*args):return subprocess.check_output(['git','-C',str(root),*args])
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None
opener=urllib.request.build_opener(NoRedirect)
def api(path,allow404=False):
 url='https://api.github.com/repos/'+REPO+'/'+path
 req=urllib.request.Request(url,headers={'Accept':'application/vnd.github+json','User-Agent':'metabolic-journal-audit','X-GitHub-Api-Version':'2022-11-28'})
 req.add_unredirected_header('Authorization','Bearer '+os.environ['GH_TOKEN'])
 try:
  with opener.open(req,timeout=30) as r:
   b=r.read(2*MB+1);need(len(b)<=2*MB,'API JSON limit');return json.loads(b)
 except urllib.error.HTTPError as e:
  if allow404 and e.code==404:return None
  raise RuntimeError('GitHub API failed '+path+' HTTP '+str(e.code)) from None
def download(path,out,cap):
 # Curl strips Authorization on cross-origin redirects; no raw URLs or token printed.
 result=subprocess.run(['curl','--fail','--silent','--show-error','--location','--retry','2','--max-time','180','--max-filesize',str(cap),'-H','Authorization: Bearer '+os.environ['GH_TOKEN'],'-H','Accept: application/vnd.github+json','-o',str(out),'https://api.github.com/repos/'+REPO+'/'+path],capture_output=True)
 need(result.returncode==0 and out.stat().st_size<=cap,'bounded GitHub artifact/log download failed')
def verify_refs():
 main=api('branches/main');history=api('branches/sur-content-history-v2')
 need(main['commit']['sha']==SOURCE and main['protected'] is True,'main moved/unprotected')
 need(history['commit']['sha']==HEAD and history['protected'] is True,'pending history moved/unprotected')
 need(api('git/ref/heads/sur-content-history',allow404=True) is None,'legacy branch unexpectedly exists')
def exact_job(j,id,name,conclusion):
 need(j['id']==id and j['run_id']==RUN and j['head_sha']==SOURCE and j['name']==name and j['status']=='completed' and j['conclusion']==conclusion,'job provenance mismatch '+name)
def run_evidence(root):
 r=api('actions/runs/'+str(RUN))
 need(r['id']==RUN and r['head_sha']==SOURCE and r['head_branch']=='main' and r['run_attempt']==1 and r['event']=='push' and r['path']=='.github/workflows/release.yml' and r['status']=='completed' and r['conclusion']=='failure','original run provenance mismatch')
 jobs={i:api('actions/jobs/'+str(i)) for i in [PACKAGE,DEPLOY,PUBLISH]}
 exact_job(jobs[PACKAGE],PACKAGE,'package','success');exact_job(jobs[DEPLOY],DEPLOY,'deploy','success');exact_job(jobs[PUBLISH],PUBLISH,'Publish qualified MeTABolic app-scoped v2 content','failure')
 steps={s['number']:s for s in jobs[PUBLISH]['steps']}
 required={6:'Check exact successful normal web release and existing history',7:'Create immutable app-scoped request for protected pull signer',8:'Publish immutable SUR signing request',9:'Read immutable signed result from protected central pull authority',10:'Persist immutable objects and pending journal before Pages deployment',12:'Run actions/upload-pages-artifact@v4',13:'Recheck current main and exact live normal bytes before atomic overlay',14:'Run actions/deploy-pages@v4'}
 need(all(steps[n]['name']==name and steps[n]['conclusion']=='success' for n,name in required.items()),'original stage/deploy evidence not successful')
 need(steps[15]['name']=='Verify exact published feed, referenced objects, and unchanged normal web' and steps[15]['conclusion']=='failure' and steps[16]['name']=='Commit the verified stable pointer; clear pending journal' and steps[16]['conclusion']=='skipped' and [s['number'] for s in steps.values() if s['conclusion']=='failure']==[15],'not exact postdeploy-only failure')
 log=root/'publisher.log';download('actions/jobs/'+str(PUBLISH)+'/logs',log,16*MB)
 raw=log.read_bytes();need(b'Error: live content digest mismatch sur-v2/stable.json' in raw and b'c98b1a9' in raw and b'Created deployment for '+SOURCE.encode() in raw,'exact CDN failure/staging/deploy log evidence absent')
 log.unlink()
 need(api('pages/deployments/'+SOURCE).get('status')=='succeed','Pages deployment not successful')
 listing=api('actions/runs/'+str(RUN)+'/artifacts?per_page=100')
 need(listing['total_count']==len(listing['artifacts'])<=100,'artifact inventory ambiguous')
 for key,(id,name,size,sha,member,cap,job) in ARTIFACTS.items():
  matches=[a for a in listing['artifacts'] if a['name']==name and a['expired'] is False]
  need(len(matches)==1 and matches[0]['id']==id,'exact artifact name/id mismatch '+name)
  a=api('actions/artifacts/'+str(id));w=a['workflow_run']
  need(a['id']==id and a['name']==name and a['expired'] is False and a['size_in_bytes']==size and a['digest']=='sha256:'+sha and w['id']==RUN and w['head_sha']==SOURCE and w['repository_id']==1485984160 and w['head_repository_id']==1485984160,'artifact provenance/digest mismatch '+name)
  need(jobs[job]['started_at']<=a['created_at']<=jobs[job]['completed_at'],'artifact outside exact successful job time')
  z=root/(key+'.zip');download('actions/artifacts/'+str(id)+'/zip',z,size)
  need(z.stat().st_size==size and file_digest(z)==sha,'artifact ZIP digest mismatch '+name)
  extract(z,root/key,member,cap);z.unlink()
 print('PASS exact run, postdeploy-only failure, immutable qualified/ordinary/signed Pages archives')
def safe(name):
 return bool(name) and len(name)<=512 and not name.startswith('/') and '\\' not in name and not any(ord(x)<32 or ord(x)==127 for x in name) and all(p and not p.startswith('.') for p in name.split('/'))
def extract(z,dest,member,cap):
 dest.mkdir()
 with zipfile.ZipFile(z) as archive:
  entries=archive.infolist();need(len(entries)==1 and entries[0].filename==member and not entries[0].is_dir() and entries[0].file_size<=(cap+8)*MB and entries[0].compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED) and entries[0].flag_bits&~0x808==0,'ZIP single expected bounded member')
  with archive.open(entries[0]) as stream,tarfile.open(fileobj=stream,mode='r|') as tar:
   seen=set();total=0;count=0
   for item in tar:
    name=item.name
    if name.startswith('./'):name=name[2:]
    if item.isdir() and name in ('','.'):continue
    name=name.rstrip('/') if item.isdir() else name
    need(safe(name) and name.lower() not in seen and len(seen)<8192,'unsafe/duplicate TAR path');seen.add(name.lower())
    need(item.isdir() or item.isreg(),'non-regular TAR member')
    p=dest.joinpath(*name.split('/'))
    if item.isdir():need(item.size==0,'directory content');p.mkdir(parents=True,exist_ok=True);continue
    need(0<=item.size<=25*MB and total+item.size<=cap*MB and count<4096,'TAR size/count cap')
    total+=item.size;count+=1;p.parent.mkdir(parents=True,exist_ok=True)
    with tar.extractfile(item) as src,p.open('xb') as out:shutil.copyfileobj(src,out,MB)
    need(p.stat().st_size==item.size,'truncated TAR member')
   need(count>0,'empty TAR')
  # ZIP CRC verification consumes complete member; tar stream may stop at end markers.
  with archive.open(entries[0]) as check:
   while check.read(MB):pass
def files(root):
 out={}
 for f in root.rglob('*'):
  need(not f.is_symlink(),'unexpected symlink')
  if f.is_file():
   n=f.relative_to(root).as_posix();need(safe(n) and f.stat().st_size<=25*MB,'unsafe file')
   out[n]=(f.stat().st_size,file_digest(f))
 return out
def compare(root,hist):
 need(git(hist,'rev-parse','HEAD').decode().strip()==HEAD and git(hist,'status','--porcelain')==b'','history checkout moved/dirty')
 need((hist/'pending.json').read_bytes()==PENDING,'pending journal changed')
 parents=git(hist,'rev-list','--parents','-n','1','HEAD').decode().split();need(len(parents)==2 and parents[0]==HEAD,'stage commit parent mismatch')
 parent=parents[1]
 changes=git(hist,'diff','--name-status',parent,HEAD).decode().splitlines()
 need(all(x.startswith('A\t') and (x=='A\tpending.json' or x=='A\tfeed/releases/'+RELEASE+'.json' or re.fullmatch(r'A\tfeed/objects/[a-f0-9]{64}',x)) for x in changes),'staging changed prior history')
 need('A\tpending.json' in changes and 'A\tfeed/releases/'+RELEASE+'.json' in changes,'stage inventory mismatch')
 prior=(hist/'feed/stable.json').read_bytes()
 need(git(hist,'rev-parse','HEAD:feed/stable.json').decode().strip()==PRIOR_BLOB and git(hist,'show',parent+':feed/stable.json')==prior and json.loads(prior)['releaseId']==PRIOR_RELEASE,'prior stable changed')
 candidate=(hist/'feed/releases'/ (RELEASE+'.json')).read_bytes()
 need(digest(candidate)==CANDIDATE and json.loads(candidate)['releaseId']==RELEASE and json.loads(candidate)['buildNumber']==1000371,'exact signed archive mismatch')
 need((root/'signed/sur-v2/stable.json').read_bytes()==candidate and (root/'ordinary/sur-v2/stable.json').read_bytes()==prior,'Pages pointer/history mismatch')
 qualified=files(root/'qualified');ordinary=files(root/'ordinary');signed=files(root/'signed');history=files(hist/'feed')
 normal=lambda m:{p:b for p,b in m.items() if not p.startswith(('sur/','sur-v2/'))}
 need(qualified==normal(ordinary)==normal(signed),'normal qualified/Pages files differ')
 need(not any(p.startswith('sur/') for p in signed) and not any(p.startswith('sur/') for p in ordinary),'unexpected legacy feed')
 old_names={p[5:] for p in git(hist,'ls-tree','-r','--name-only',parent,'feed').decode().splitlines()}
 old_history={p:b for p,b in history.items() if p in old_names}
 need(set(old_history)==old_names and old_history=={p[7:]:b for p,b in ordinary.items() if p.startswith('sur-v2/')},'prior historical object/archive inventory changed')
 new_history=dict(history);new_history['stable.json']=(len(candidate),CANDIDATE)
 need(new_history=={p[7:]:b for p,b in signed.items() if p.startswith('sur-v2/')},'signed Pages archive differs from exact journal tree')
 need(('name="metabolic-build" content="'+SOURCE+'"').encode() in (root/'qualified/index.html').read_bytes(),'wrong normal source marker')
 need(qualified['catalog.json'][1]=='ee93e96a2dbd25815692abb96ad9c431deb11f1656e9d727b7e167a1b8351166','catalog bytes mismatch')
 print('PASS exact normal inventory, prior stable parent unchanged, all old historical objects and new archived signed candidate preserved')
 return signed
def live_all(root,signed):
 base='https://marcusdhaynes.github.io/MeTABolic/'
 def check(item):
  p,(size,sha)=item;need(safe(p),'unsafe live asset')
  for attempt in range(4):
   url=base+'/'.join(urllib.parse.quote(part,safe='') for part in p.split('/'))+'?reconcile='+SOURCE+'-'+str(attempt)+'-'+str(int(time.time()))
   req=urllib.request.Request(url,headers={'Cache-Control':'no-cache','User-Agent':'metabolic-journal-reconcile'})
   try:
    h=hashlib.sha256();total=0
    with opener.open(req,timeout=40) as r:
     need(r.status==200 and r.geturl()==url,'live origin/status')
     for b in iter(lambda:r.read(MB),b''):
      total+=len(b);need(total<=size,'live file too large');h.update(b)
    need(total==size and h.hexdigest()==sha,'live byte mismatch')
    return
   except Exception:
    if attempt==3:raise RuntimeError('Exact CDN verification failed: '+p) from None
    time.sleep(2)
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(check,signed.items()))
 print('PASS all '+str(len(signed))+' actual CDN normal/immutable history/feed files byte-identical')
def main():
 need(os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/verify/reconcile-1000371-held','held repository/branch only')
 root=pathlib.Path(sys.argv[1]);hist=pathlib.Path(sys.argv[2]);source=pathlib.Path(sys.argv[3]);need(not root.exists(),'audit output already exists');root.mkdir(parents=True)
 need(git(source,'rev-parse','HEAD').decode().strip()==SOURCE,'verifier source mismatch')
 verify_refs();run_evidence(root);signed=compare(root,hist)
 env={**os.environ,'GITHUB_SHA':SOURCE,'METABOLIC_SUR_V2_PUBLIC_KEY_B64':PIN};env.pop('GH_TOKEN',None)
 subprocess.run(['node',str(source/'sur/tools/verify-content-v2-live.mjs'),'after',str(root/'qualified'),str(root/'signed/sur-v2')],env=env,check=True)
 subprocess.run(['node',str(source/'sur/tools/verify-content-live.mjs'),'history-only','-',str(root/'absent-legacy')],env=env,check=True)
 live_all(root,signed);verify_refs();compare(root,hist)
 receipt={'source':SOURCE,'run':str(RUN),'historyHead':HEAD,'pendingSha256':digest(PENDING),'candidateSha256':CANDIDATE,'release':RELEASE,'liveFiles':len(signed),'verified':True}
 (root/'audit-receipt.json').write_text(json.dumps(receipt,sort_keys=True))
 print('PASS exact read-only reconciliation audit; history untouched')
if __name__=='__main__':main()
