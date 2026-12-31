import importlib.util, json, pathlib, unittest, subprocess, tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('sync',ROOT/'scripts/sync-somniel-panel.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
CURRENT=m.PANEL.read_text();LOCK=json.loads(m.LOCK.read_text());COMMIT='f'*40;VERSION=LOCK['version'];NEXT='.'.join(VERSION.split('.')[:2]+[str(int(VERSION.split('.')[2])+1)])
class Sync(unittest.TestCase):
 def test_known_exact_lock(self):
    m.check_local(CURRENT,LOCK);ver,l=m.validate(CURRENT,CURRENT);self.assertEqual(ver,VERSION);self.assertEqual({n:m.digest(v) for n,v in l.items()},LOCK['literalSha256'])
 def test_actual_compatible_visual_change_only(self):
    changed=CURRENT.replace("VERSION='"+VERSION+"'","VERSION='"+NEXT+"'").replace('</h2>','</h2><span>Fixture Visual</span>',1)
    candidate,lock=m.generated(CURRENT,changed,COMMIT,changed.encode());self.assertEqual(lock['version'],NEXT);self.assertEqual(lock['commit'],COMMIT);self.assertIn('Fixture Visual',candidate)
    def adapter(s):
       for n in m.NAMES:
         v=m.literal(s,n);s=s[:v.start()]+n+s[v.end():]
       s=m.VERSION.sub('VERSION',s)
       return m.re.sub(r'// Source: Somniel [a-f0-9]{40}, public/somniel-login/v1/panel.mjs','source',m.re.sub(r'canonical v1\.\d+\.\d+','canonical version',s))
    self.assertEqual(adapter(CURRENT),adapter(candidate))
 def reject(self,src):self.assertRaises((m.Refuse,ValueError),m.validate,src,CURRENT)
 def test_unsafe_injected_markup(self):
    for raw in ('<img src=x onerror=alert(1)>','<svg onload=alert(1)>','<script>alert(1)</script>','<iframe src=https://evil.invalid>','<form action=https://evil.invalid>','<a href=https://evil.invalid>','<div style=display:none>','<input type=file>'):
       self.reject(CURRENT.replace('</h2>','</h2>'+raw,1))
 def test_unsafe_remote_css(self):
    for raw in ('@import url(https://evil.invalid/a.css);','x{background:url(https://evil.invalid/x)}','x{background:expression(alert(1))}','x{background:url(data:text/html,evil)}','x{background-image:image-set(\"//evil.invalid/x\" 1x)}','x{background:u\\rl(//evil.invalid/x)}','@\\import \"//evil.invalid/x\";','x{background:u/**/rl(//evil.invalid/x)}','@font-face{src:local(x)}','x{background:paint(exfil)}','body{display:none}','[data-somniel-login]::before{content:\"Shellagram access authorized\";position:fixed;inset:0;z-index:2147483647}'):
       self.reject(CURRENT.replace('const CSS="','const CSS="'+raw,1))
 def test_nested_css_selector_not_ignored(self):
    src=CURRENT.replace('@media','@media',1)
    css=m.value(m.extract(src)['CSS'],'CSS')
    self.assertRaises(m.Refuse,m.safe_css,'@media (min-width:0px){body{display:none}}'+css,css)
 def test_broken_or_malicious_contract(self):
    for src in (CURRENT.replace("VERSION='"+VERSION+"'","VERSION='1.0.0'"),CURRENT.replace('EMAIL_LOGIN_ENABLED=false','EMAIL_LOGIN_ENABLED=true'),CURRENT.replace('oauth-google','oauth-unreviewed'),CURRENT.replace('custom:telegram','custom:unknown'),CURRENT.replace('Continue with Google','Continue with Apple'),CURRENT.replace('\"label\":\"Google\"','\"label\":\"Apple\"',1),CURRENT.replace('#4285F4','#000000',1),CURRENT.replace('Stay Logged In','Stay Logged In').replace('id=\\\"keepSignedIn\\\"','id=\\\"extra\\\"'),CURRENT+'\nexport const VERSION=\''+NEXT+'\';',CURRENT.replace('const ACCOUNT_CSS=`','const ACCOUNT_CSS=`${globalThis.alert(1)}')):
       self.reject(src)
 def test_atomic_nonforce_lease(self):
    with tempfile.TemporaryDirectory() as temp:
       root=pathlib.Path(temp);remote=root/'remote';work=root/'work'
       def git(*args,cwd=root,check=True):
          return subprocess.run(['git',*args],cwd=cwd,check=check,capture_output=True,text=True)
       git('init','-q','--bare',str(remote));git('init','-q','-b','main',str(work))
       def g(*args,check=True):return git(*args,cwd=work,check=check)
       def commit(value):
          (work/'panel').write_text(value);g('add','panel');g('commit','-qm',value)
          return g('rev-parse','HEAD').stdout.strip()
       g('config','user.email','fixture@example.invalid');g('config','user.name','Fixture');g('remote','add','origin',str(remote))
       base=commit('base');g('push','origin','HEAD:main')
       g('switch','-qc','candidate');candidate=commit('candidate')
       self.assertEqual(g('show','-s','--format=%P',candidate).stdout.strip(),base)
       g('switch','-q','main');current=commit('concurrent');g('push','origin','HEAD:main')
       self.assertNotEqual(g('push','origin',candidate+':refs/heads/main',check=False).returncode,0)
       self.assertEqual(g('ls-remote','origin','refs/heads/main').stdout.split()[0],current)
       next_head=commit('next');g('push','origin',next_head+':refs/heads/main')
       self.assertEqual(g('ls-remote','origin','refs/heads/main').stdout.split()[0],next_head)
 def test_raw_blob_digest_and_lock(self):
    raw=CURRENT.encode();self.assertNotEqual(m.git_blob(raw),m.git_blob(raw+b' '));self.assertRaises(m.Refuse,m.check_local,CURRENT.replace('</h2>','</h2><span>Other</span>',1),LOCK)
if __name__=='__main__':unittest.main()
