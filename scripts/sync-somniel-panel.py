#!/usr/bin/env python3
"""Refresh only signed MeTABolic login presentation literals from exact owner source.
Never execute/import upstream JavaScript or copy its auth/owner-consent logic.
"""
import argparse, base64, hashlib, json, re, sys, urllib.request, urllib.error
from html.parser import HTMLParser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PANEL=ROOT/'public/somniel-panel.mjs'
LOCK=ROOT/'docs/somniel-panel.lock.json'
REPO='marcusdhaynes/Somniel'
SOURCE='public/somniel-login/v1/panel.mjs'
LIVE='https://marcusdhaynes.github.io/Somniel/somniel-login/v1/panel.mjs'
NAMES=('PROVIDERS','TEMPLATE','CSS','ART','ADAPTIVE_CSS','ACCOUNT_CSS')
HEX40=re.compile(r'^[a-f0-9]{40}$')
VERSION=re.compile(r"^export const VERSION='(1\.\d+\.\d+)';$",re.M)
TAGS=set('b button circle defs div form h2 h3 input label lineargradient p path rect section small span stop strong svg text fegaussianblur filter g'.split())
ATTRS=set('aria-hidden aria-label aria-live aria-pressed autocomplete class cx cy d data-provider data-provider-id disabled fill font-family font-size font-weight for gradientunits height hidden id maxlength offset placeholder r required role rx stop-color stroke stroke-linecap stroke-linejoin stroke-width text-anchor title transform type viewbox width x x1 x2 y y1 y2 filter opacity preserveaspectratio stddeviation stop-opacity'.split())
REQUIRED=set('authForm authSubtitle authTitle accountEmail accountPassword accountLogin accountSignup keepSignedIn connectShellagram shellagramOneQrRow showLogin showSignup signupEmailRow signupName signupNameRow signupPasswordRow confirmEmail confirmPassword togglePassword oauth-google oauth-telegram socialLogin'.split())
class Refuse(Exception):pass

def require(value,msg):
    if not value: raise Refuse(msg)
def digest(s):return hashlib.sha256(s.encode() if isinstance(s,str) else s).hexdigest()
def git_blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def version(source):
    m=VERSION.findall(source);require(len(m)==1,'unsupported or ambiguous panel VERSION');return m[0]
def literal(source,name):
    pattern=r'^const ACCOUNT_CSS=`[\s\S]*?^`;' if name=='ACCOUNT_CSS' else rf'^(?:export )?const {name}=.*;$'
    matches=list(re.finditer(pattern,source,re.M));require(len(matches)==1,'missing/ambiguous '+name);return matches[0]
def extract(source):return {n:literal(source,n).group(0) for n in NAMES}
def value(line,name):
    raw=line.split('=',1)[1][:-1]
    if name=='PROVIDERS':
        m=re.fullmatch(r'Object\.freeze\((\[.*\])\.map\(Object\.freeze\)\)',raw);require(m,'provider literal changed shape');return json.loads(m[1])
    if name=='ACCOUNT_CSS':
        require(raw.startswith('`') and raw.endswith('`'),'invalid account CSS literal');raw=raw[1:-1];require('`' not in raw and '${' not in raw and '\\' not in raw,'dynamic account CSS');return raw
    result=json.loads(raw);require(isinstance(result,str),'non-string visual literal');return result

SAFE_CSS_FUNCTIONS=set('clamp color-mix conic-gradient drop-shadow grayscale linear-gradient media minmax not radial-gradient repeat scale somniel translatey var is'.split())
def css_selectors(css):
    # Every opening brace starts a reviewed selector or at-rule block. Track
    # complete ordered nesting, not a regex that can miss adjacent selectors.
    css=re.sub(r'/\*[\s\S]*?\*/','',css)
    stack=[];paths=[];start=0;quote=None
    for i,ch in enumerate(css):
        if quote:
            if ch==quote:quote=None
            continue
        if ch in ('"',"'"):quote=ch;continue
        if ch=='{':
            prelude=' '.join(css[start:i].split())
            require(prelude and ';' not in prelude,'unexpected CSS rule prelude')
            stack.append(prelude);paths.append(tuple(stack));start=i+1
        elif ch=='}':
            require(stack,'unbalanced CSS rule');stack.pop();start=i+1
    require(not stack and not quote and not css[start:].strip(),'unbalanced CSS/unknown trailing rule')
    return tuple(paths)
def safe_css(css,previous):
    require(len(css)<180000,'CSS too large')
    # CSS escapes can form arbitrary URL/import tokens. No reviewed visual
    # literal uses a backslash; refuse all escapes, not just hex escapes.
    require('\\' not in css,'CSS escape not permitted')
    # Normalize comments before token validation to catch u/**/rl and @/**/import.
    css=re.sub(r'/\*[\s\S]*?\*/','',css)
    require('/*' not in css and '*/' not in css,'ambiguous CSS comment')
    require(not re.search(r'(?i)expression\s*\(|-moz-binding|behavior\s*:|javascript\s*:|data\s*:|https?\s*:|</style',css),'unsafe CSS content')
    require(set(x.lower() for x in re.findall(r'@([a-zA-Z_-][a-zA-Z0-9_-]*)',css))<= {'container','media'},'CSS at-rule not reviewed')
    functions=set(x.lower() for x in re.findall(r'([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\(',css))
    require(functions<=SAFE_CSS_FUNCTIONS,'CSS function not reviewed: '+','.join(sorted(functions-SAFE_CSS_FUNCTIONS)))
    require(css_selectors(css)==css_selectors(previous),'CSS selector/scope contract changed; review required')
    require(set(re.findall(r'(?i)(?:^|[;{])\s*position\s*:\s*([^;}]+)',css))<={'relative','absolute'},'unreviewed CSS positioning')
    require(set(re.findall(r'(?i)(?:^|[;{])\s*z-index\s*:\s*([^;}]+)',css))<={'-1'},'unreviewed CSS overlay layer')
    require(set(re.findall(r'(?i)(?:^|[;{])\s*content\s*:\s*([^;}]+)',css))<={'""'},'unreviewed CSS generated content')

class Markup(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.ids=set();self.providers={}
    def handle_starttag(self,tag,attrs):
        require(tag in TAGS,'unreviewed markup tag '+tag);a=dict(attrs);require(len(a)==len(attrs),'duplicate markup attributes')
        for k,v in attrs:
            require(k in ATTRS,'unreviewed markup attribute '+k)
            if v is not None:
                require(not re.search(r'(?i)javascript\s*:|data\s*:|https?\s*:|[\x00-\x08\x0b\x0c\x0e-\x1f]',v),'unsafe markup value')
                require('\\' not in v and '/*' not in v and '*/' not in v,'escaped or commented markup value')
                if k in ('fill','stroke','filter'):require(set(x.lower() for x in re.findall(r'([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\(',v)) <= {'url'},'unreviewed SVG resource function')
                for m in re.finditer(r'(?i)url\s*\(([^)]*)\)',v):require(re.fullmatch(r'#[A-Za-z0-9_-]+',m[1].strip()),'external markup resource')
        if 'id' in a:
            require(a['id'] not in self.ids and re.fullmatch(r'[A-Za-z0-9_-]+',a['id'] or ''),'duplicate or invalid markup id');self.ids.add(a['id'])
        require(('data-provider-id' in a)==('data-provider' in a),'unpaired provider control')
        if 'data-provider-id' in a:
            require(a.get('id')=='oauth-'+a['data-provider-id'],'provider id mismatch')
            require(tag=='button' and a.get('type')=='button' and 'disabled' in a and 'aria-label' in a,'unsafe provider control');require(a['data-provider-id'] not in self.providers,'duplicate provider');self.providers[a['data-provider-id']]=a.get('data-provider') or None
        if tag=='input':require(a.get('type','text') in ('text','password','email','checkbox'),'unreviewed input type')
    def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs)
    def handle_endtag(self,tag):require(tag in TAGS,'unreviewed closing tag')
    def handle_decl(self,d):raise Refuse('unexpected markup declaration')
    def handle_pi(self,d):raise Refuse('unexpected markup instruction')
    def unknown_decl(self,d):raise Refuse('unexpected markup declaration')

def provider_map(items):
    result={};require(isinstance(items,list) and 1<=len(items)<=30,'invalid provider list')
    for p in items:
        require(type(p) is dict and set(p).issubset({'id','label','auth','reason'}) and {'id','label','auth'}<=set(p),'unreviewed provider shape')
        require(re.fullmatch(r'[a-z][a-z0-9_-]{0,47}',p['id']) and p['id'] not in result,'invalid provider id')
        require(p['auth'] is None or re.fullmatch(r'(?:custom:)?[a-z][a-z0-9_-]{0,47}',p['auth']),'invalid provider auth')
        require(all(isinstance(p[k],str) and len(p[k])<=500 and '<' not in p[k] for k in p if k in ('label','reason')),'invalid provider label')
        result[p['id']]=p['auth']
    return result

def validate(source,current):
    require(len(source.encode())<256000,'canonical panel exceeds reviewed size')
    require("export const EMAIL_LOGIN_ENABLED=false;" in source,'canonical email sign-in contract changed')
    for token in ('export function mountSomnielLogin(', 'export function applyProviderAvailability(', 'export function showSomnielAccount('):require(source.count(token)==1,'canonical adapter contract changed: '+token)
    new=extract(source);old=extract(current);ver=version(source);require(tuple(map(int,ver.split('.')))>=tuple(map(int,version(current).split('.'))),'canonical version regressed')
    providers=provider_map(value(new['PROVIDERS'],'PROVIDERS'));require(providers==provider_map(value(old['PROVIDERS'],'PROVIDERS')),'provider identity contract changed; native review required')
    require(value(new['PROVIDERS'],'PROVIDERS')==value(old['PROVIDERS'],'PROVIDERS'),'provider label/reason/order changed; review required')
    for n in ('TEMPLATE','ART'):
        parser=Markup();parser.feed(value(new[n],n));parser.close()
        previous=Markup();previous.feed(value(old[n],n));previous.close()
        require(parser.ids==previous.ids,'native markup ID contract changed; review required')
        if n=='TEMPLATE':
            require(REQUIRED<=parser.ids,'required native login controls missing');require(parser.providers==providers,'presentation provider identity mismatch')
            # Preserve the exact reviewed accessible label and glyph markup of
            # each vendor control. Branding changes need compatibility review.
            def buttons(html):
                return {id_:re.findall(r'<button\b[^>]*\bid="oauth-'+re.escape(id_)+r'"[^>]*>[\s\S]*?</button>',html) for id_ in providers}
            old_buttons=buttons(value(old[n],n));new_buttons=buttons(value(new[n],n))
            require(all(len(v)==1 for v in old_buttons.values()) and old_buttons==new_buttons,'provider glyph/label/markup changed; review required')

    for n in ('CSS','ADAPTIVE_CSS','ACCOUNT_CSS'):safe_css(value(new[n],n),value(old[n],n))
    return ver,new

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**kw):raise Refuse('unexpected HTTPS redirect')
def fetch(url,limit=400000):
    require(url.startswith(('https://api.github.com/repos/marcusdhaynes/Somniel/','https://marcusdhaynes.github.io/Somniel/')),'unreviewed upstream URL')
    request=urllib.request.Request(url,headers={'User-Agent':'MeTABolic-canonical-panel-sync','Accept':'application/json' if 'api.github.com' in url else '*/*','Cache-Control':'no-cache'})
    with urllib.request.build_opener(NoRedirect).open(request,timeout=20) as response:
        require(response.status==200 and response.geturl()==url,'untrusted upstream response');data=response.read(limit+1)
    require(len(data)<=limit,'upstream response oversized');return data

def online():
    api='https://api.github.com/repos/'+REPO
    ref=json.loads(fetch(api+'/git/ref/heads/main'));commit=ref['object']['sha'];require(HEX40.fullmatch(commit),'invalid upstream commit')
    item=json.loads(fetch(api+'/contents/'+SOURCE+'?ref='+commit));require(item['path']==SOURCE and item['encoding']=='base64' and HEX40.fullmatch(item['sha']),'invalid upstream blob')
    raw=base64.b64decode(item['content'].replace('\n',''),validate=True);require(git_blob(raw)==item['sha'],'upstream Git blob digest mismatch')
    require(fetch(LIVE,256000)==raw,'canonical live panel differs from exact GitHub commit; wait for deployment')
    return commit,raw

def provenance(commit,raw,ver,literals):return {'schemaVersion':1,'repo':REPO,'path':SOURCE,'commit':commit,'blobSha':git_blob(raw),'sourceSha256':digest(raw),'version':ver,'literalSha256':{n:digest(v) for n,v in literals.items()}}
def check_local(panel,lock):
    require(lock['schemaVersion']==1 and lock['repo']==REPO and lock['path']==SOURCE and HEX40.fullmatch(lock['commit']) and HEX40.fullmatch(lock['blobSha']) and re.fullmatch(r'[a-f0-9]{64}',lock['sourceSha256']),'invalid lock provenance')
    require(version(panel)==lock['version'],'wrong local panel version');require({n:digest(v) for n,v in extract(panel).items()}==lock['literalSha256'],'local panel literals differ from lock')
def generated(current,source,commit,raw):
    ver,literals=validate(source,current);new=current
    for n in NAMES:
        m=literal(new,n);new=new[:m.start()]+literals[n]+new[m.end():]
    new=VERSION.sub("export const VERSION='"+ver+"';",new)
    # Only provenance comment and six checked literal declarations can change.
    new=re.sub(r'// Source: Somniel [a-f0-9]{40}, public/somniel-login/v1/panel.mjs','// Source: Somniel '+commit+', '+SOURCE,new,count=1)
    new=re.sub(r'visual snapshot of canonical v1\.\d+\.\d+\.', 'visual snapshot of canonical v'+ver+'.',new,count=1)
    lock=provenance(commit,raw,ver,literals);check_local(new,lock);return new,lock

def main():
    p=argparse.ArgumentParser();p.add_argument('--apply',action='store_true');p.add_argument('--verify-local',action='store_true');args=p.parse_args()
    current=PANEL.read_text(encoding='utf8');old=json.loads(LOCK.read_text());check_local(current,old)
    if args.verify_local:print('PASS exact local canonical visual lock '+old['version']);return
    commit,raw=online();source=raw.decode('utf8');candidate,new=generated(current,source,commit,raw)
    if new['version']==old['version'] and new['literalSha256']==old['literalSha256']:
        print('Canonical visual unchanged; no release needed.');return
    require(args.apply,'compatible canonical visual drift (run controlled candidate generation)')
    PANEL.write_text(candidate,encoding='utf8',newline='\n');LOCK.write_text(json.dumps(new,indent=2)+'\n',encoding='utf8',newline='\n');print('Prepared compatible candidate '+new['version']+' from '+commit+'; normal CI and signed release required')
if __name__=='__main__':
    try:main()
    except (Refuse,ValueError,KeyError,TypeError,urllib.error.URLError) as e:print('HOLD canonical panel sync:',str(e),file=sys.stderr);sys.exit(2)
