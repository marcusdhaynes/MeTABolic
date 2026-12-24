export const NATIVE_PENDING='metabolic.native.oauth.v1';
export const providerOK=v=>typeof v==='string'&&/^(?:[a-z][a-z0-9_-]{1,48}|custom:[a-z0-9-]{2,43})$/.test(v);
const TTL=600000;
const nonceOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{32}$/.test(v);
const verifierOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const codeOK=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{1,2048}$/.test(v);
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function nativeSupport(win,loc){
 return win.top===win.self&&loc.origin==='https://localhost'&&/^\/__somniel_sur_native__\/[A-Za-z0-9._-]+\/index\.html$/.test(loc.pathname)&&typeof win.SurOAuthMessage?.postMessage==='function';
}
export const AVAILABILITY_URL='https://marcusdhaynes.github.io/Somniel/somniel-login/provider-availability.json';
export async function providerAvailability(identity,known,fetcher=(...args)=>fetch(...args)){
 if(!Array.isArray(known)||!known.length||known.some(p=>!providerOK(p)))throw Error('Sign-in options could not be loaded.');
 const [settings,response]=await Promise.all([identity.providers(),fetcher(AVAILABILITY_URL,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})]);
 if(!response.ok||!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Sign-in options could not be loaded.');
 const p=await response.json(),valid=(a,customOnly=false)=>Array.isArray(a)&&a.length<=known.length&&new Set(a).size===a.length&&a.every(id=>known.includes(id)&&(!customOnly||id.startsWith('custom:')));
 if(!p||p.schemaVersion!==1||Object.keys(p).length!==3||!valid(p.disabled)||!valid(p.enabledCustom,true))throw Error('Sign-in options could not be loaded.');
 return Object.fromEntries(known.map(id=>[id,!p.disabled.includes(id)&&(id.startsWith('custom:')?p.enabledCustom.includes(id):settings[id]===true)]));
}
export class NativeOAuthClient {
 constructor(bridge,storage,{clock=Date.now,cryptoImpl=globalThis.crypto,onCode,onError=()=>{}}={}){
  this.bridge=bridge;this.storage=storage;this.clock=clock;this.crypto=cryptoImpl;this.onCode=onCode;this.onError=onError;
  bridge.onmessage=e=>{void this.receive(e.data)};
 }
 proof(){try{const p=JSON.parse(this.storage.getItem(NATIVE_PENDING)||'null'),age=this.clock()-p?.started;return nonceOK(p?.nonce)&&verifierOK(p?.verifier)&&Number.isFinite(p?.started)&&age>=0&&age<=TTL?p:null}catch{return null}}
 clear(){try{this.storage.removeItem(NATIVE_PENDING)}catch{}}
 async begin(provider){
  if(!providerOK(provider))throw Error('This sign-in option is not supported in the installed app.');
  const verifier=encode(this.crypto.getRandomValues(new Uint8Array(32))),nonce=encode(this.crypto.getRandomValues(new Uint8Array(24))),started=this.clock();
  const challenge=encode(new Uint8Array(await this.crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const proof=JSON.stringify({nonce,verifier,started});
  this.storage.setItem(NATIVE_PENDING,proof);
  if(this.storage.getItem(NATIVE_PENDING)!==proof){this.clear();throw Error('App storage is not available. Try again.')}
  try{this.bridge.postMessage(JSON.stringify({action:'start',nonce,provider,challenge}))}catch{this.clear();throw Error('Could not open your system browser. Try again.')}
 }
 resume(){
  const p=this.proof();if(!p){this.clear();return}
  try{this.bridge.postMessage(JSON.stringify({action:'take',nonce:p.nonce}))}catch{this.clear();this.onError('Could not restore sign-in. Try again.')}
 }
 async receive(raw){
  if(typeof raw!=='string'||raw.length>2600)return;
  let r;try{r=JSON.parse(raw)}catch{return}
  const p=this.proof();if(!p||r?.nonce!==p.nonce)return;
  if(r.kind==='started')return;
  if(r.kind==='expired'||r.kind==='failure'){this.clear();this.onError('Sign-in could not be completed. Try again.');return}
  if(r.kind!=='callback'||Object.keys(r).length!==3||!((codeOK(r.code)&&r.error===undefined)||(r.error==='oauth_failed'&&r.code===undefined)))return;
  this.clear(); // single use before initiating asynchronous exchange
  if(r.error==='oauth_failed'){this.onError('Sign-in was cancelled or failed. Try again.');return}
  try{await this.onCode(r.code,p.verifier)}catch(e){this.onError(e?.message||'Sign-in could not be completed. Try again.')}
 }
}
