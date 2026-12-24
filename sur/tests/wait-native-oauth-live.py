#!/usr/bin/env python3
import urllib.request, json, hashlib, os, time, pathlib, re
BASE='https://marcusdhaynes.github.io/MeTABolic/'
SOURCE='6e2cf327a4fe61c3a2d48b83d25b666e013088c1'
TARGETS=['somniel.mjs','somniel-native-oauth.mjs','somniel-identity.mjs','updates.mjs']
OLD='metabolic-51f72f9c6eceedfb-1000358'
def get(name): return urllib.request.urlopen(BASE+name+'?verify='+SOURCE+'&check='+str(int(time.time())),timeout=15).read()
def digest(b): return hashlib.sha256(b).hexdigest()
names={p.name for p in pathlib.Path('public').iterdir() if p.suffix in ('.mjs','.css')}
def rewrite(name,version):
    src=(pathlib.Path('public')/name).read_bytes().decode('utf-8')
    def sub(m):
        q,prefix,n=m.group(1),m.group(2) or '',m.group(3)
        if n not in names:return m.group(0)
        return q+prefix+re.sub(r'(\.[^.]+)$','-release-'+version+r'\1',n)+q
    return re.sub(r'''(["'])(\./)?([A-Za-z0-9_-]+\.(?:mjs|css))\1''',sub,src).encode('utf-8')
deadline=time.monotonic()+1200
last=''
while time.monotonic()<deadline:
    try:
        raw=get('sur-v2/stable.json'); m=json.loads(raw)
        if m.get('appId')!='metabolic' or m.get('channel')!='stable' or m.get('signature',{}).get('keyId')!='metabolic-sur-2026-1' or m.get('releaseId')==OLD or m.get('buildNumber',0)<=1000358:raise ValueError('waiting for genuine newer signed feed')
        index=get('index.html')
        if ('<meta name="metabolic-build" content="'+SOURCE+'"').encode() not in index:raise ValueError('ordinary live web does not yet advertise approved main source')
        hit=re.search(rb'app-release-([a-f0-9]{16})\.mjs',index)
        if not hit:raise ValueError('versioned live entry missing')
        version=hit.group(1).decode()
        files={f['path']:f for f in m['files']}
        def verify(name,body):
            f=files.get(name)
            if f is None or f['sizeBytes']!=len(body) or f['sha256']!=digest(body):raise ValueError('signed manifest does not match exact live '+name)
        verify('index.html',index)
        for target in TARGETS:
            name=target.replace('.mjs','-release-'+version+'.mjs')
            body=get(name)
            if body!=rewrite(target,version):raise ValueError('live versioned module differs from exact frozen approved source '+name)
            verify(name,body)
        h=digest(raw)
        print('Exact approved main source, genuine signed feed, index and four versioned modules verified:',m['releaseId'],h,flush=True)
        with open(os.environ['GITHUB_ENV'],'a') as out:out.write('SUR_EXPECTED_RELEASE_ID='+m['releaseId']+'\nSUR_EXPECTED_MANIFEST_SHA256='+h+'\n')
        pathlib.Path(os.environ['RUNNER_TEMP'],'approved-native-oauth-manifest.json').write_bytes(raw)
        break
    except Exception as e:
        message=type(e).__name__+': '+str(e)
        if message!=last:print(message,flush=True);last=message
        time.sleep(8)
else:raise SystemExit('Timed out waiting for exact genuine signed public release matching approved source; no acceptance or publication.')
