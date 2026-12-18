// Canonical Somniel panel + identity, loaded live on explicit request so login
// changes propagate automatically. Local copies are recovery fallback only.
// Never simulate login.
const LIVE='https://marcusdhaynes.github.io/Somniel/somniel-login/v1/';
let api,loginPanel,identity,user,root;
async function loadLive(name,fallback,valid){
 try{const mod=await import(LIVE+name+'?load='+Date.now());if(!valid(mod))throw Error('Incompatible Somniel Login contract');return mod;}
 catch{return import(fallback);}
}
// The shared Somniel callback is used instead of unregistered app or localhost URLs.
const CALLBACK='https://marcusdhaynes.github.io/Somniel/somniel-login/account/';
const PENDING='metabolic.oauth.pending.v2',VERIFIER='metabolic.oauth.verifier.v2';
const hosted=location.origin==='https://marcusdhaynes.github.io'&&/^\/MeTABolic\/(?:index\.html)?$/.test(location.pathname);
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
let authError='';
async function beginOAuth(provider){
 if(!hosted)throw Error('Social sign-in requires the hosted MeTABolic website. Email sign-in works here.');
 const verifier=encode(crypto.getRandomValues(new Uint8Array(32))),nonce=encode(crypto.getRandomValues(new Uint8Array(24))),started=Date.now();
 const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const store=window.top.sessionStorage;const marker=JSON.stringify({nonce,started}),proof=JSON.stringify({nonce,started,verifier,provider});store.setItem(PENDING,marker);store.setItem(VERIFIER,proof);try{localStorage.setItem(PENDING,marker);localStorage.setItem(VERIFIER,proof)}catch{}
 window.top.location.assign(api.oauthURL(provider,CALLBACK,challenge));
}

async function modules(){
 if(!api||!loginPanel)[api,loginPanel]=await Promise.all([
  loadLive('identity.mjs','./somniel-identity.mjs',m=>typeof m.SomnielIdentity==='function'&&typeof m.oauthURL==='function'),
  loadLive('panel.mjs','./somniel-panel.mjs',m=>typeof m.mountSomnielLogin==='function'&&typeof m.showSomnielAccount==='function'&&typeof m.applyProviderAvailability==='function')
 ]);
 if(!identity)identity=new api.SomnielIdentity(undefined,Date.now,localStorage,{sessionKey:'metabolic.somniel.v1',rpcNames:['metabolic_read','metabolic_write']});
}
async function verified(){const next=await identity.getUser();if(typeof window.metabolicConnect!=='function')throw Error('MeTABolic could not initialize. Reopen the app and sign in again.');await window.metabolicConnect(identity,next);user=next;if(root?.isConnected)await show(root)}
async function show(el){root=el;try{await modules();if(!el.isConnected)return;loginPanel.mountSomnielLogin(el,{appName:'MeTABolic',compact:true,theme:'host',inlineAccount:true});if(user){loginPanel.showSomnielAccount(el,{identity,user,onSignOut:async()=>{try{await window.metabolicDisconnect();await identity.signOut()}finally{user=null;if(el.isConnected)show(el)}}});return}const $=id=>el.querySelector('#'+id);let signup=false;const status=document.createElement('p');status.setAttribute('role','status');el.append(status);status.textContent=authError;const mode=on=>{signup=on;for(const id of ['signupNameRow','signupEmailRow','signupPasswordRow','accountSignup'])$(id).hidden=!on;$('accountLogin').hidden=on;for(const id of ['signupName','confirmEmail','confirmPassword'])$(id).required=on;$('showLogin').setAttribute('aria-pressed',String(!on));$('showSignup').setAttribute('aria-pressed',String(on));$('authTitle').textContent=on?'Create account':'Welcome back'};$('showLogin').onclick=()=>mode(false);$('showSignup').onclick=()=>mode(true);$('togglePassword').onclick=()=>{const p=$('accountPassword');p.type=p.type==='password'?'text':'password'};$('authForm').addEventListener('submit',async e=>{e.preventDefault();e.stopPropagation();try{const email=$('accountEmail').value,password=$('accountPassword').value;if(signup){if(email!==$('confirmEmail').value||password!==$('confirmPassword').value)throw Error('Confirmation fields do not match.');if(!await identity.signUp(email,password,{name:$('signupName').value,redirectTo:CALLBACK})){status.textContent='Check your email to confirm. Then return to MeTABolic and sign in with your email and password.';return}}else await identity.signIn(email,password);await verified()}catch(e){status.textContent=e.message}});const available=await api.hostedProviders(identity,{hosted});if(available[api.TELEGRAM_PROVIDER]&&!authError)status.textContent='Already have an account? Sign in as usual first, then connect Telegram under Sign-in methods.';loginPanel.applyProviderAvailability(el,available);for(const b of el.querySelectorAll('[data-provider]'))b.addEventListener('click',async()=>{if(b.disabled)return;try{await beginOAuth(b.dataset.provider)}catch(e){status.textContent=e.message}})}catch(e){el.textContent='Somniel could not be loaded. '+e.message}}
window.addEventListener('metabolic:mount-account',e=>show(e.detail.root));
const url=new URL(location.href);
let returningToApp=false;
const appReady=async()=>{if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));if(!document.getElementById('main')||!document.getElementById('app-page-title')||typeof window.metabolicConnect!=='function')throw Error('MeTABolic application shell did not load. Reopen the app.')};
(async()=>{try{await appReady();await modules();
 if(url.searchParams.has('metabolic_oauth')||url.searchParams.has('code')||url.searchParams.has('error')){
  const nonce=url.searchParams.get('metabolic_oauth'),code=url.searchParams.get('code'),error=url.searchParams.has('error');
  let pending;try{pending=JSON.parse(sessionStorage.getItem(VERIFIER)||localStorage.getItem(VERIFIER)||'null')}catch{}
  for(const k of ['metabolic_oauth','code','error','error_description'])url.searchParams.delete(k);
  const clean=url.pathname+url.search+url.hash;
  sessionStorage.removeItem(PENDING);sessionStorage.removeItem(VERIFIER);try{const saved=JSON.parse(localStorage.getItem(VERIFIER)||'null');if(saved?.nonce===nonce){localStorage.removeItem(PENDING);localStorage.removeItem(VERIFIER)}}catch{}
  if(error||!pending||!nonce||nonce!==pending.nonce||!/^[-A-Za-z0-9_]{43}$/.test(pending.verifier||'')||!Number.isFinite(pending.started)||Date.now()-pending.started<0||Date.now()-pending.started>600000||!code||code.length>2048){history.replaceState(null,'',clean);throw Error('Sign-in could not be completed. Open your account and try again.')}
  try{
   await identity.exchangeCode(code,pending.verifier);
   if(pending.provider===api.TELEGRAM_PROVIDER){
    try{
     const verifiedUser=await identity.getUser();
     if(!verifiedUser.identities?.some(i=>i.provider===api.TELEGRAM_PROVIDER))throw Error('Telegram sign-in could not be verified. Use your usual sign-in method and try again.');
    }catch(e){identity.clear();throw e;}
   }
  }catch(e){history.replaceState(null,'',clean);throw e}
  // exchangeCode persists the refresh token. Re-enter the normal application
  // through a clean navigation, so no callback document or stale preview can
  // attempt to render the signed-in journal.
  if(!localStorage.getItem('metabolic.somniel.v1')){history.replaceState(null,'',clean);throw Error('Your browser could not retain the sign-in session. Allow site storage and try again.')}
  returningToApp=true;location.replace(clean);return
 }else if(await identity.restore())await verified()
}catch(e){console.error('MeTABolic authentication recovery:',e.stack||e.message);authError=e.message||'Account connection unavailable — sign in to retry';document.documentElement.dataset.syncStatus=authError;for(const el of document.querySelectorAll('body [data-sync-label]'))el.textContent=authError;if(root?.isConnected)show(root);const banner=document.getElementById('auth-recovery');if(banner){banner.hidden=false;banner.querySelector('p').textContent=authError}}finally{if(!returningToApp)window.dispatchEvent(new Event('metabolic:auth-settled'))}})();
