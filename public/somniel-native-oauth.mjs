export const NATIVE_PENDING='metabolic.native.oauth.v1';
export const providerOK=v=>typeof v==='string'&&/^(?:custom:)?[a-z][a-z0-9_-]{0,47}$/.test(v);
const TTL=600000;
const nonceOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{32}$/.test(v);
const verifierOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const codeOK=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{1,2048}$/.test(v);
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function nativeSupport(win,loc){
 return win.top===win.self&&loc.origin==='https://localhost'&&/^\/__somniel_sur_native__\/[A-Za-z0-9._-]+\/index\.html$/.test(loc.pathname)&&typeof win.SurOAuthMessage?.postMessage==='function';
}
export const AVAILABILITY_URL='https://marcusdhaynes.github.io/Somniel/somniel-login/provider-availability.json';
export function parseProviderAvailability(raw){
 if(typeof raw!=='string'||raw.length>8192)throw Error('Invalid sign-in policy.');
 const p=JSON.parse(raw);
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).sort().join(',')!=='disabled,enabledCustom,schemaVersion'||(raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)||[]).length!==3||p.schemaVersion!==1)throw Error('Invalid sign-in policy.');
 const valid=(values,custom)=>Array.isArray(values)&&values.length<=64&&new Set(values).size===values.length&&values.every(id=>providerOK(id)&&(!custom||id.startsWith('custom:')));
 if(!valid(p.disabled,false)||!valid(p.enabledCustom,true))throw Error('Invalid sign-in policy.');
 return p;
}
export async function providerAvailability(identity,known,fetcher=(...args)=>fetch(...args)){
 if(!Array.isArray(known)||!known.length||known.some(p=>!providerOK(p)))throw Error('Sign-in options could not be loaded.');
 const policyURL=AVAILABILITY_URL+'?check='+Date.now();
 const [settings,response]=await Promise.all([identity.providers(),fetcher(policyURL,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})]);
 if(!response.ok||(response.url&&response.url!==policyURL)||!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Sign-in options could not be loaded.');
 const p=parseProviderAvailability(await response.text());
 return Object.fromEntries(known.map(id=>[id,!p.disabled.includes(id)&&(id.startsWith('custom:')?p.enabledCustom.includes(id):settings[id]===true)]));
}
export function nativeSessionStorage(local,remember){if(remember===true)return local;const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
export class NativeOAuthClient {
 constructor(bridge,storage,{clock=Date.now,cryptoImpl=globalThis.crypto,onCode,onError=()=>{}}={}){
  this.bridge=bridge;this.storage=storage;this.clock=clock;this.crypto=cryptoImpl;this.onCode=onCode;this.onError=onError;
  bridge.onmessage=e=>{void this.receive(e.data)};
 }
 proof(){try{const p=JSON.parse(this.storage.getItem(NATIVE_PENDING)||'null'),age=this.clock()-p?.started;return nonceOK(p?.nonce)&&verifierOK(p?.verifier)&&typeof p?.remember==='boolean'&&Number.isFinite(p?.started)&&age>=0&&age<=TTL?p:null}catch{return null}}
 clear(){try{this.storage.removeItem(NATIVE_PENDING)}catch{}}
 async begin(provider,remember=false){
  if(!providerOK(provider))throw Error('This sign-in option is not supported in the installed app.');
  const previous=this.proof();if(this.starting||(previous&&this.clock()-previous.started<1500))throw Error('Sign-in is already opening. Return to MeTABolic to retry.');
  this.starting=true;try{
  const verifier=encode(this.crypto.getRandomValues(new Uint8Array(32))),nonce=encode(this.crypto.getRandomValues(new Uint8Array(24))),started=this.clock();
  const challenge=encode(new Uint8Array(await this.crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const proof=JSON.stringify({nonce,verifier,started,remember:remember===true});
  this.storage.setItem(NATIVE_PENDING,proof);
  if(this.storage.getItem(NATIVE_PENDING)!==proof){this.clear();throw Error('App storage is not available. Try again.')}
  try{this.bridge.postMessage(JSON.stringify({action:'start',nonce,provider,challenge}))}catch{this.clear();throw Error('Could not open your system browser. Try again.')}
  }finally{this.starting=false}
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
  try{await this.onCode(r.code,p.verifier,p.remember)}catch(e){this.onError(e?.message||'Sign-in could not be completed. Try again.')}
 }
}
