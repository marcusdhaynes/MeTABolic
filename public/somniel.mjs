// Canonical Somniel panel + identity, loaded live on explicit request so login
// changes propagate automatically. Local copies are recovery fallback only.
// Never simulate login.
import {NativeOAuthClient,nativeSupport,providerAvailability,AVAILABILITY_URL,nativeSessionStorage} from './somniel-native-oauth.mjs';
import {DesktopOAuthClient,isDesktopContainer} from './somniel-desktop-oauth.mjs';
const LIVE='https://marcusdhaynes.github.io/Somniel/somniel-login/v1/';
let api,loginPanel,identity,user,root,ownerAdapter=null,ownerPrepared=false;
const androidContainer=location.origin==='https://localhost'&&location.pathname.startsWith('/__somniel_sur_native__/');
const desktopContainer=isDesktopContainer(window,location);
const nativeContainer=androidContainer||desktopContainer;
const native=nativeSupport(window,location);
async function loadLive(name,fallback,valid){
 // Native containers use signed bundled modules, not remote executable imports.
 if(nativeContainer)return import(fallback);
 try{const mod=await import(LIVE+name+'?load='+Date.now());if(!valid(mod))throw Error('Incompatible Somniel Login contract');return mod;}
 catch{return import(fallback);}
}
// The shared Somniel callback is used instead of unregistered app or localhost URLs.
const CALLBACK='https://marcusdhaynes.github.io/Somniel/somniel-login/account/';
const PENDING='metabolic.oauth.pending.v2',VERIFIER='metabolic.oauth.verifier.v2';
const OWNER_CALLBACK='https://marcusdhaynes.github.io/MeTABolic/';
// Only known MeTABolic deployment origins and entry paths may own an OAuth return.
const pagesHosted=location.origin==='https://marcusdhaynes.github.io'&&/^\/MeTABolic\/(?:index\.html)?$/.test(location.pathname);
const directHosted=(location.origin==='https://metabolic.somniel.com'&&/^\/(?:index\.html)?$/.test(location.pathname))||
 (['https://somniel.com','https://www.somniel.com'].includes(location.origin)&&/^\/metabolic\/(?:index\.html)?$/.test(location.pathname));
const hosted=pagesHosted||directHosted;
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
let authError='',nativeClient=null,nativeRestoring=nativeContainer,desktopPreparation=null;
function nativeError(message){authError=message;if(root?.isConnected)show(root);const banner=document.getElementById('auth-recovery');if(banner){banner.hidden=false;banner.querySelector('p').textContent=message}}
async function beginOAuth(provider,remember=false,requested=false){
 if(nativeClient){if(nativeRestoring)throw Error('Account is still loading. Try again.');if(user||identity.signedIn)throw Error('You are already signed in.');await nativeClient.begin(provider,remember);return}
 if(!hosted)throw Error('Social sign-in requires the hosted MeTABolic website. Email sign-in works here.');
 const verifier=encode(crypto.getRandomValues(new Uint8Array(32))),nonce=encode(crypto.getRandomValues(new Uint8Array(24))),started=Date.now();
 const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const store=window.top.sessionStorage;const marker=JSON.stringify({nonce,started}),proof=JSON.stringify({nonce,started,verifier,provider});store.setItem(PENDING,marker);store.setItem(VERIFIER,proof);try{localStorage.setItem(PENDING,marker);localStorage.setItem(VERIFIER,proof)}catch{}
 ownerAdapter?.capture({requested,provider,challenge});
 // On live MeTABolic origins the registered callback is same-origin, so the
 // PKCE verifier never crosses a domain or depends on another app's relay.
 // The existing GitHub Pages relay is kept for its allowlisted callback.
 let callback=CALLBACK;
 if(directHosted){
  const target=new URL(location.pathname,location.origin);
  target.searchParams.set('metabolic_oauth',nonce);
  callback=target.href;
 }
 window.top.location.assign(requested&&ownerAdapter?api.oauthURL(provider,callback,challenge,{ownerConsent:true}):api.oauthURL(provider,callback,challenge));
}

async function modules(){
 if(!api||!loginPanel)[api,loginPanel]=await Promise.all([
  loadLive('identity.mjs','./somniel-identity.mjs',m=>typeof m.SomnielIdentity==='function'&&typeof m.oauthURL==='function'),
  loadLive('panel.mjs','./somniel-panel.mjs',m=>typeof m.mountSomnielLogin==='function'&&typeof m.showSomnielAccount==='function'&&typeof m.applyProviderAvailability==='function')
 ]);
 if(!identity)identity=new api.SomnielIdentity(undefined,Date.now,localStorage,{sessionKey:'metabolic.somniel.v1',rpcNames:['metabolic_read','metabolic_write']});
 if(pagesHosted&&!nativeContainer&&!ownerPrepared){ownerPrepared=true;try{
  const [client,config]=await Promise.all([import(LIVE+'direct-owner-consent-client.mjs?load='+Date.now()),import(LIVE+'shellagram-owner-consent-config.mjs?load='+Date.now())]);
  const c=config.qualifiedShellagramOwnerConsent('metabolic-pages',OWNER_CALLBACK);
  if(c)ownerAdapter=client.createDirectOwnerConsentAdapter({...c,identity,storage:sessionStorage,appId:'metabolic-pages',postLaunch:({action,launch})=>{const form=document.createElement('form');form.method='POST';form.action=action;form.target='_top';form.hidden=true;const input=document.createElement('input');input.type='hidden';input.name='launch';input.value=launch;form.append(input);document.body.append(form);form.submit()}});
 }catch{/* optional authorization never interferes with primary login */}}
 const nativeOptions={onError:nativeError,onCode:async(code,verifier,remember)=>{if(user||identity.signedIn)throw Error('You are already signed in.');identity.storage=nativeSessionStorage(localStorage,remember);try{await identity.exchangeCode(code,verifier);if(!identity.signedIn||(remember&&!localStorage.getItem('metabolic.somniel.v1')))throw Error('App could not establish your sign-in.');await verified()}catch(e){identity.clear();throw e}}};
 if(native&&!nativeClient)nativeClient=new NativeOAuthClient(window.SurOAuthMessage,localStorage,nativeOptions);
 if(desktopContainer&&!nativeClient){desktopPreparation??=DesktopOAuthClient.connect(window,location,localStorage,nativeOptions);nativeClient=await desktopPreparation;}
}
async function availableProviders(){
 // New central hosted identity already performs the two authoritative reads.
 if(!nativeContainer&&api.PROVIDER_AVAILABILITY_URL===AVAILABILITY_URL&&typeof api.parseProviderAvailability==='function')return identity.providers();
 const available=await providerAvailability(identity,api.SOCIAL_PROVIDERS);
 return desktopContainer?Object.fromEntries(Object.entries(available).map(([id,enabled])=>[id,enabled&&['google','custom:telegram'].includes(id)])):available;
}
async function verified(){const next=await identity.getUser();if(typeof window.metabolicConnect!=='function')throw Error('MeTABolic could not initialize. Reopen the app and sign in again.');await window.metabolicConnect(identity,next);user=next;authError='';const banner=document.getElementById('auth-recovery');if(banner){banner.hidden=true;const message=banner.querySelector('p');if(message)message.textContent=''}if(root?.isConnected)await show(root)}
async function show(el){root=el;try{await modules();if(!el.isConnected)return;const mounted=loginPanel.mountSomnielLogin(el,{appName:'MeTABolic',compact:true,theme:'host',inlineAccount:true,shellagramConsent:ownerAdapter?{officialOwnerApprovalReady:true,startOfficialOwnerApproval:args=>ownerAdapter.afterPkce(args)}:null});el.dataset.somnielPanelVersion=loginPanel.VERSION||'unknown';if(user){loginPanel.showSomnielAccount(el,{identity,user,onSignOut:async()=>{try{await window.metabolicDisconnect();await identity.signOut()}finally{user=null;if(el.isConnected)show(el)}}});return}const $=id=>el.querySelector('#'+id);if(native&&!$('keepSignedIn')){const label=document.createElement('label');label.className='sl-keep-signed-in';label.style.cssText='display:flex;gap:8px;align-items:center;white-space:nowrap;font-size:16px;cursor:pointer;margin:12px 0 4px';const input=document.createElement('input');input.id='keepSignedIn';input.type='checkbox';input.style.cssText='width:18px;height:18px;min-width:18px;padding:0;margin:0;accent-color:#f0c85a';label.append(input,document.createTextNode(' Keep me signed in on this device.'));$('socialLogin').before(label)}let signup=false,starting=false;const status=document.createElement('p');status.setAttribute('role','status');el.append(status);status.textContent=authError;const mode=on=>{signup=on;for(const id of ['signupNameRow','signupEmailRow','signupPasswordRow','accountSignup'])$(id).hidden=!on;$('accountLogin').hidden=on;for(const id of ['signupName','confirmEmail','confirmPassword'])$(id).required=on;$('showLogin').setAttribute('aria-pressed',String(!on));$('showSignup').setAttribute('aria-pressed',String(on));$('authTitle').textContent=on?'Create account':'Welcome back'};$('showLogin').onclick=()=>mode(false);$('showSignup').onclick=()=>mode(true);$('togglePassword').onclick=()=>{const p=$('accountPassword');p.type=p.type==='password'?'text':'password'};$('authForm').addEventListener('submit',async e=>{e.preventDefault();e.stopPropagation();try{nativeClient?.clear();if(native)identity.storage=localStorage;const email=$('accountEmail').value,password=$('accountPassword').value;if(signup){if(email!==$('confirmEmail').value||password!==$('confirmPassword').value)throw Error('Confirmation fields do not match.');if(!await identity.signUp(email,password,{name:$('signupName').value,redirectTo:CALLBACK})){status.textContent='Check your email to confirm. Then return to MeTABolic and sign in with your email and password.';return}}else await identity.signIn(email,password);await verified()}catch(e){status.textContent=e.message}});const available=(hosted||nativeClient)?await availableProviders().catch(()=>{status.textContent='Social sign-in is temporarily unavailable. Reopen your account to retry.';return {}}):{};loginPanel.applyProviderAvailability(el,available);if(nativeContainer&&!nativeClient)status.textContent=desktopContainer?'Secure browser sign-in is not available in this desktop container. Your local data is safe.':'Update MeTABolic once to enable secure browser sign-in.';for(const b of el.querySelectorAll('[data-provider]'))b.addEventListener('click',async e=>{if(b.disabled||starting)return;const requested=mounted.shellagramConsent?.takeIntent(b.dataset.provider,e)===true;starting=true;const remember=$('keepSignedIn')?.checked===true;let latest={};loginPanel.applyProviderAvailability(el,{},true);try{latest=await availableProviders();if(latest[b.dataset.provider]!==true)throw Error('This sign-in option is currently unavailable.');await beginOAuth(b.dataset.provider,remember,requested);if(nativeClient)status.textContent='Continue sign-in in your browser, then return to MeTABolic.'}catch(e){status.textContent=e.message}finally{starting=false;if(el.isConnected&&!user)loginPanel.applyProviderAvailability(el,latest)}})}catch(e){el.textContent='Somniel could not be loaded. '+e.message}}
window.addEventListener('metabolic:mount-account',e=>show(e.detail.root));
const url=new URL(location.href);
let returningToApp=false;
const appReady=async()=>{if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));if(!document.getElementById('main')||!document.getElementById('app-page-title')||typeof window.metabolicConnect!=='function')throw Error('MeTABolic application shell did not load. Reopen the app.')};
(async()=>{try{await appReady();await modules();
 if(ownerAdapter&&(url.searchParams.has('shellagram_result')||url.searchParams.has('shellagram_state'))){
  const returned=url.href;history.replaceState(null,'',url.pathname+url.hash);await identity.restore();if(identity.signedIn){await ownerAdapter.completeOwnerReturn(returned);await verified();}else ownerAdapter.clear();return;
 }
 if(url.searchParams.has('metabolic_oauth')||url.searchParams.has('code')||url.searchParams.has('error')){
  const nonce=url.searchParams.get('metabolic_oauth'),code=url.searchParams.get('code'),error=url.searchParams.has('error');
  let pending;
  for(const storage of [sessionStorage,localStorage]){try{const candidate=JSON.parse(storage.getItem(VERIFIER)||'null');if(candidate?.nonce===nonce){pending=candidate;break}}catch{}}
  for(const k of ['metabolic_oauth','code','error','error_description'])url.searchParams.delete(k);
  const clean=url.pathname+url.search+url.hash;
  for(const storage of [sessionStorage,localStorage]){try{const saved=JSON.parse(storage.getItem(VERIFIER)||'null');if(saved?.nonce===nonce){storage.removeItem(PENDING);storage.removeItem(VERIFIER)}}catch{}}
  if(error||!pending||!nonce||nonce!==pending.nonce||!/^[-A-Za-z0-9_]{43}$/.test(pending.verifier||'')||!Number.isFinite(pending.started)||Date.now()-pending.started<0||Date.now()-pending.started>600000||!code||code.length>2048){history.replaceState(null,'',clean);throw Error('Sign-in could not be completed. Open your account and try again.')}
  try{
   await identity.exchangeCode(code,pending.verifier);
  }catch(e){history.replaceState(null,'',clean);throw e}
  // The real app shell is already loaded and verified by appReady(). Don't
  // reload after exchangeCode: that needlessly rotates the fresh refresh token
  // and can race a second open page. Remove the one-use callback before rendering.
  if(!localStorage.getItem('metabolic.somniel.v1')){history.replaceState(null,'',clean);throw Error('Your browser could not retain the sign-in session. Allow site storage and try again.')}
  if(ownerAdapter){const outcome=await ownerAdapter.afterPkce({provider:pending.provider,verifier:pending.verifier,verifiedSignIn:true});if(outcome.kind==='approval-pending'){returningToApp=true;return;}}
  history.replaceState(null,'',clean);
  await verified();return
 }else if(await identity.restore()){await verified();nativeClient?.clear()}else nativeClient?.resume()
}catch(e){console.error('MeTABolic authentication recovery:',e.stack||e.message);authError=e.message||'Account connection unavailable — sign in to retry';document.documentElement.dataset.syncStatus=authError;for(const el of document.querySelectorAll('body [data-sync-label]'))el.textContent=authError;if(root?.isConnected)show(root);const banner=document.getElementById('auth-recovery');if(banner){banner.hidden=false;banner.querySelector('p').textContent=authError}}finally{nativeRestoring=false;if(!returningToApp)window.dispatchEvent(new Event('metabolic:auth-settled'))}})();
