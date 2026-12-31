#!/usr/bin/env python3
"""One exact app-only Caddy route change; dry run by default.
This script is HELD, not an authorization to change the production gateway.
Run --apply only with explicit owner approval. No gateway restart, DNS,
provider, keys, cert, Docker network, unrelated Caddy routes, or other apps.
Rollback --rollback uses this script's own exact verified local backup.
"""
import argparse,contextlib,copy,fcntl,hashlib,json,os,re,signal,stat,subprocess,tempfile,time
from pathlib import Path
# Keep pure transform/validator inline for a one-file pinned deployment.
HOST='metabolic.somniel.com'; PATH='/desktop-oauth-callback.html'
MATCH='metabolic_desktop_oauth_callback'
HEADERS={'Cache-Control':['no-store'],'Referrer-Policy':['no-referrer'],'Content-Security-Policy':["frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"],'X-Content-Type-Options':['nosniff']}
CALLBACK_SHA='e709fdd96dc6fff0c6c4b875f3e5e7f55049dabf4b343025f8c5032c17ee0364'
GATEWAY='shellagram-v2-gateway-1'; MOUNT='/etc/caddy/Caddyfile'
HOSTFILE=Path('/opt/shellagram/repo/rebuild/deploy/Caddyfile.owner')
BACKUP=Path('/var/backups/metabolic-desktop-oauth-caddy-v1')
def require(cond,msg):
    if not cond:raise RuntimeError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def run(args,data=None,timeout=30):
    p=subprocess.run(args,input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    require(p.returncode==0,'Command failed: '+args[0]+' '+args[1]+' (exit '+str(p.returncode)+')')
    return p.stdout
def inspect(fmt):
    return run(['docker','inspect','--format',fmt,GATEWAY]).decode().strip()
def adapt(raw):
    return json.loads(run(['docker','exec','-i',GATEWAY,'caddy','adapt','--config','-','--adapter','caddyfile','--validate'],raw))
def preflight():
    require(os.geteuid()==0 and run(['hostname']).decode().strip()=='vmi3880390','Wrong server or account; hold')
    require(inspect('{{.Name}}')=='/'+GATEWAY and inspect('{{.State.Running}}')=='true','Unexpected gateway; hold')
    version=run(['docker','exec',GATEWAY,'caddy','version']).decode().strip()
    require(version=='v2.11.9 h1:bhZtcRKQOq0fuLvEgCdPYvUxXyGn9kzjG4lh2332DTE=','Unexpected Caddy binary; hold')
    mounts=json.loads(inspect('{{json .Mounts}}'))
    matches=[m for m in mounts if m.get('Destination')==MOUNT]
    require(len(matches)==1 and matches[0].get('Type')=='bind' and matches[0].get('Source')==str(HOSTFILE) and matches[0].get('RW') is False,'Exact current config bind mount not confirmed; hold')
    st=HOSTFILE.lstat();require(stat.S_ISREG(st.st_mode) and st.st_uid==0 and st.st_size<=1024*1024,'Unexpected config file; hold')
    pid=int(inspect('{{.State.Pid}}'));require(pid>1,'Invalid running gateway PID')
    return pid
def api(pid,method,path,body=None,etag=None):
    f=tempfile.NamedTemporaryFile(prefix='metabolic-caddy-header-',dir='/run',delete=False);f.close()
    try:
        args=['nsenter','-t',str(pid),'-n','curl','--noproxy','127.0.0.1','-fsS','--max-time','25','-D',f.name,'-X',method,'http://127.0.0.1:2019'+path]
        if body is not None:args+=['-H','Content-Type: application/json','--data-binary','@-']
        if etag:args+=['-H','If-Match: '+etag]
        raw=run(args,json.dumps(body,separators=(',',':')).encode() if body is not None else None,timeout=30)
        header=Path(f.name).read_text();tag=re.search(r'^etag:\s*(.+)$',header,re.I|re.M)
        return (json.loads(raw) if raw else None,tag.group(1).strip() if tag else None)
    finally:os.unlink(f.name)
def site(config):
    found=[]
    for name,serv in config['apps']['http']['servers'].items():
        require(re.fullmatch(r'[A-Za-z0-9_-]+',name),'Unexpected server identifier')
        for i,r in enumerate(serv.get('routes',[])):
            if r.get('match')==[{'host':[HOST]}]:found.append((name,i,r))
    require(len(found)==1,'One exact independent MeTABolic HTTPS site route required; hold')
    name,i,r=found[0]
    h=r.get('handle');require(isinstance(h,list) and len(h)==1 and h[0].get('handler')=='subroute','Exact site route shape unsupported; hold')
    require(any(re.search(r':443$',x) for x in config['apps']['http']['servers'][name].get('listen',[])),'Exact host route is not HTTPS; hold')
    return '/config/apps/http/servers/'+name+'/routes/'+str(i)+'/handle/0/routes',h[0]['routes']
def pure_prepare(raw):
    text=raw.decode()
    require(MATCH not in text,'Already configured or naming collision; hold')
    m=list(re.finditer(r'(?m)^(?:https://)?'+re.escape(HOST)+r'\s*\{[ \t]*\r?\n',text))
    require(len(m)==1,'Exact independent MeTABolic Caddyfile block not found; hold')
    lines=[f'    @{MATCH} path {PATH}',f'    header @{MATCH} {{','        defer']
    lines += [f'        {key} "{values[0]}"' for key,values in HEADERS.items()]
    lines += ['    }',f'    log_skip @{MATCH}',f'    rewrite @{MATCH} {PATH}?']
    nl='\r\n' if '\r\n' in text else '\n';p=m[0].end()
    return (text[:p]+nl.join(lines)+nl+text[p:]).encode()
def remove_verified(config):
    candidate=copy.deepcopy(config);_,routes=site(candidate);headers=rewrite=skip=0
    wanted_header={'handler':'headers','response':{'deferred':True,'set':HEADERS}}
    wanted_skip={'handler':'vars','log_skip':True}
    wanted_rewrite={'handler':'rewrite','uri':PATH+'?'}
    for r in list(routes):
        if r.get('match')!=[{'path':[PATH]}]:continue
        h=r.get('handle')
        if h==[wanted_skip,wanted_header]:
            routes.remove(r);headers+=1;skip+=1
        elif h==[wanted_header]:
            routes.remove(r);headers+=1
        elif h==[wanted_skip]:
            routes.remove(r);skip+=1
        elif h==[wanted_rewrite]:
            routes.remove(r);rewrite+=1
    require((headers,rewrite,skip)==(1,1,1),'Exact three callback-only handlers not proven; hold')
    return candidate
def verify_live_route(pid,original,candidate):
    path,prior=site(original);newpath,new=site(candidate)
    require(path==newpath and remove_verified(candidate)==original,'Unrelated route or config difference detected; hold')
    active,root_etag=api(pid,'GET','/config/')
    require(active==original and root_etag,'Active config differs from mounted file (possibly another live app route); hold, do not reload')
    observed,etag=api(pid,'GET',path)
    require(observed==prior and etag,'Exact nested app route lease unavailable; hold')
    return path,prior,new,root_etag
def public_probe():
    # Synthetic invalid query only, never real credentials.
    h=tempfile.NamedTemporaryFile(prefix='metabolic-callback-public-',dir='/run',delete=False);h.close()
    try:
        b=run(['curl','--noproxy','*','-fsS','--max-time','20','--resolve',HOST+':443:127.0.0.1','-D',h.name,'https://'+HOST+PATH+'?qualification=synthetic-route-check'])
        require(sha(b)==CALLBACK_SHA,'Exact reviewed deployed callback bytes not received; hold')
        headers={}
        for line in Path(h.name).read_text().splitlines():
            if ':' in line:
                k,v=line.split(':',1);headers.setdefault(k.lower(),[]).append(v.strip())
        return headers
    finally:os.unlink(h.name)
def good_headers(h):
    return all(h.get(k.lower())==v for k,v in HEADERS.items())
def write_bound_file(fd,expected,new):
    fd.seek(0);require(fd.read()==expected,'Mounted config file changed concurrently; hold')
    # Preserve the bind-mounted inode; atomic rename would leave a running
    # container holding the old inode. Exact original backup + fsync.
    def same_inode():
        a=os.fstat(fd.fileno());b=HOSTFILE.lstat()
        return stat.S_ISREG(b.st_mode) and (a.st_dev,a.st_ino)==(b.st_dev,b.st_ino)
    require(same_inode(),'Bound config inode changed; hold')
    def persist(data):
        fd.seek(0);fd.write(data);fd.truncate();fd.flush();os.fsync(fd.fileno())
        fd.seek(0);require(fd.read()==data,'Persistent config write could not be verified')
    try:
        persist(new)
        require(same_inode() and run(['docker','exec',GATEWAY,'cat',MOUNT])==new,'Running gateway bind mount does not expose exact persisted bytes; hold')
    except BaseException:
        # A partial local write must restore the same still-bound inode
        # immediately; never overwrite a replacement path. Backup/active
        # config remain available if filesystem itself is failing.
        if same_inode():
            fd.seek(0);observed=fd.read()
            if observed in (expected,new) or known_partial(observed,expected,new):persist(expected)
        raise
def fsync_directory(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:os.fsync(fd)
    finally:os.close(fd)
def save_backup(original,candidate):
    require(BACKUP.parent.is_dir() and BACKUP.parent.stat().st_uid==0,'Expected root-owned backup parent unavailable; hold')
    require(not BACKUP.exists(),'Existing exact backup/transaction found; use rollback or inspect, never overwrite')
    BACKUP.mkdir(mode=0o700);fsync_directory(BACKUP.parent)
    for name,b in [('original.Caddyfile',original),('candidate.Caddyfile',candidate)]:
        f=BACKUP/name
        d=os.open(f,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
        with os.fdopen(d,'wb') as w:w.write(b);w.flush();os.fsync(w.fileno())
    with os.fdopen(os.open(BACKUP/'hashes.json',os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600),'w') as f:
        json.dump({'original':sha(original),'candidate':sha(candidate)},f);f.flush();os.fsync(f.fileno())
    fsync_directory(BACKUP)
def known_partial(raw,a,b):
    # Exact composition of an interrupted sequential in-place overwrite,
    # either direction. Unknown concurrent bytes are never overwritten.
    for old,new in [(a,b),(b,a)]:
        n=0;limit=min(len(raw),len(new))
        while n<limit and raw[n]==new[n]:n+=1
        if raw==new[:n]+old[n:]:return True
    return False
def rollback(pid,fd,original,candidate):
    base=adapt(original);modified=adapt(candidate)
    require(remove_verified(modified)==base,'Backup route relationship not safe')
    _,prior=site(base);_,new=site(modified)
    fd.seek(0);raw=fd.read()
    require(raw in (original,candidate) or known_partial(raw,original,candidate),'Persistent config changed unexpectedly; retain backup, do not modify active routes')
    active,tag=api(pid,'GET','/config/')
    _,current=site(active)
    require(tag and current in (prior,new),'Exact app route changed concurrently; stop automatic rollback')
    expected=active
    if current==new:
        expected=remove_verified(active)
        require(site(expected)[1]==prior,'Exact rollback handlers do not restore prior app route; hold')
        api(pid,'PATCH','/config/',expected,etag=tag)
    after,_=api(pid,'GET','/config/');require(after==expected,'App-only route rollback could not be verified')
    if raw!=original:write_bound_file(fd,raw,original)
    print('METABOLIC_CALLBACK_ROLLBACK_VERIFIED: exact original app handlers and mounted file restored; other routes untouched',flush=True)
def main():
    parser=argparse.ArgumentParser();mode=parser.add_mutually_exclusive_group();mode.add_argument('--apply',action='store_true');mode.add_argument('--rollback',action='store_true');args=parser.parse_args()
    pid=preflight()
    writable=args.apply or args.rollback
    with os.fdopen(os.open(HOSTFILE,(os.O_RDWR if writable else os.O_RDONLY)|os.O_NOFOLLOW),'r+b' if writable else 'rb') as fd:
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        fd.seek(0);raw=fd.read();require(run(['docker','exec',GATEWAY,'cat',MOUNT])==raw,'Host and bound config differ; hold')
        if args.rollback:
            require(BACKUP.is_dir() and BACKUP.stat().st_uid==0 and stat.S_IMODE(BACKUP.stat().st_mode)==0o700,'Exact root-private backup missing; hold')
            a=(BACKUP/'original.Caddyfile').read_bytes();b=(BACKUP/'candidate.Caddyfile').read_bytes();h=json.loads((BACKUP/'hashes.json').read_text())
            require(h=={'original':sha(a),'candidate':sha(b)},'Backup hash mismatch; hold')
            rollback(pid,fd,a,b);return
        before_headers=public_probe()
        if good_headers(before_headers) and MATCH in raw.decode():
            existing=adapt(raw);active,_=api(pid,'GET','/config/');require(active==existing,'Existing mounted callback policy differs from active config; hold');remove_verified(active)
            print('METABOLIC_CALLBACK_ALREADY_CONFIGURED: exact header, query omission and access-log suppression handlers; HTTP headers verified; no changes made');return
        if good_headers(before_headers):print('METABOLIC_CALLBACK_HEADERS_PRESENT_ONLY: query and access-log policy still require exact route review',flush=True)
        candidate=pure_prepare(raw);before=adapt(raw);after=adapt(candidate)
        path,prior,new,etag=verify_live_route(pid,before,after)
        print('METABOLIC_CALLBACK_PREFLIGHT_PASS: exact app-only nested route; all existing config unchanged; original SHA '+sha(raw)+' candidate SHA '+sha(candidate),flush=True)
        if not args.apply:return
        save_backup(raw,candidate)
        try:
            # Prevalidated persistent copy first; no gateway restart.
            write_bound_file(fd,raw,candidate)
            require(preflight()==pid,'Gateway restarted during preflight; stop')
            active,tag=api(pid,'GET','/config/');require(active==before and tag==etag,'Another live gateway change appeared; hold')
            observed,_=api(pid,'GET',path);require(observed==prior,'Exact app route lease moved; hold')
            # Root ETag protects against concurrent route-index movement.
            # The candidate is a proven exactly three-handler app-only diff;
            # atomic Caddy reconfiguration (not a Docker/gateway restart).
            api(pid,'PATCH','/config/',after,etag=tag)
            active,_=api(pid,'GET','/config/');require(active==after,'Exact post-change config comparison failed')
            require(good_headers(public_probe()),'Actual HTTPS callback headers/body verification failed')
            print('METABOLIC_CALLBACK_READY: exact no-store/referrer/CSP headers, upstream query omission and callback access-log suppression configured, unchanged other routes, persistent config; rollback backup retained',flush=True)
        except BaseException:
            # Preserve unrelated concurrent updates; rollback only exact own
            # three app-only handlers and exact own persisted bytes if safe.
            rollback(pid,fd,raw,candidate)
            raise
if __name__=='__main__':
    def interrupted(_s,_f):raise RuntimeError('Interrupted; rollback')
    signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
    try:main()
    except Exception as e:
        print('METABOLIC_CALLBACK_BLOCKED: '+str(e),flush=True)
        raise SystemExit(1)
