// App-owned desktop identity broker. The verifier lives in native process
// memory until the exact local view consumes the nonce-bound callback once.
const PENDING='metabolic.desktop.oauth.v1',TTL=600000;
const validNonce=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{32}$/.test(v);
const validVerifier=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const validCode=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{1,2048}$/.test(v);
const validProvider=v=>v==='google'||v==='custom:telegram';
export function isDesktopContainer(win,loc){return win.top===win.self&&loc.pathname==='/index.html'&&!loc.port&&!loc.username&&!loc.password&&!loc.search&&['','#today','#progress','#settings','#schedule'].includes(loc.hash)&&((['http:','https:'].includes(loc.protocol)&&loc.hostname==='sur.localhost')||(loc.protocol==='sur:'&&loc.hostname==='localhost'))}
export class DesktopOAuthClient{
 static async connect(win,loc,storage,options){
  if(!isDesktopContainer(win,loc)||typeof win.__TAURI__?.core?.invoke!=='function')return null;
  const invoke=win.__TAURI__.core.invoke.bind(win.__TAURI__.core);
  try{const cap=await invoke('desktop_oauth',{request:{action:'capability'}});if(cap?.kind!=='capability'||Object.keys(cap).length!==2||!validNonce(cap.gate))return null;return new DesktopOAuthClient(invoke,cap.gate,storage,options)}catch{return null}
 }
 constructor(invoke,gate,storage,{onCode,onError=()=>{},clock=Date.now,visible=()=>globalThis.document?.visibilityState!=='hidden',schedule=(fn,ms)=>setTimeout(fn,ms),unschedule=id=>clearTimeout(id)}={}){
  this.invoke=invoke;this.gate=gate;this.storage=storage;this.onCode=onCode;this.onError=onError;this.clock=clock;this.visible=visible;this.schedule=schedule;this.unschedule=unschedule;
  globalThis.window?.addEventListener('focus',()=>this.resume());globalThis.document?.addEventListener('visibilitychange',()=>{if(this.visible())this.resume()});
 }
 request(action,fields){return this.invoke('desktop_oauth',{request:{action,gate:this.gate,...fields}})}
 proof(){try{const p=JSON.parse(this.storage.getItem(PENDING)||'null');return validNonce(p?.nonce)&&typeof p.remember==='boolean'&&Number.isFinite(p.started)&&this.clock()-p.started>=0&&this.clock()-p.started<TTL?p:null}catch{return null}}
 forget(){if(this.timer!==undefined){this.unschedule(this.timer);this.timer=undefined}try{this.storage.removeItem(PENDING)}catch{}}
 clear(){const p=this.proof();this.forget();if(p)void this.request('cancel',{nonce:p.nonce}).catch(()=>{})}
 async begin(provider,remember){
  if(!validProvider(provider))throw Error('This sign-in option is not supported in the desktop app.');
  if(this.starting||this.exchanging)throw Error('Sign-in is already in progress.');this.starting=true;
  try{const r=await this.request('start',{provider});if(r?.kind!=='started'||Object.keys(r).length!==2||!validNonce(r.nonce))throw Error('Could not open your system browser.');
   this.forget();const p={nonce:r.nonce,started:this.clock(),remember:remember===true};try{this.storage.setItem(PENDING,JSON.stringify(p));if(this.proof()?.nonce!==p.nonce)throw Error('Storage unavailable')}catch{void this.request('cancel',{nonce:p.nonce}).catch(()=>{});this.forget();throw Error('App storage is not available. Try again.')}
   this.resume();
  }finally{this.starting=false}
 }
 resume(){if(this.polling||this.timer!==undefined||!this.visible())return;const p=this.proof();if(!p){this.forget();return;}void this.poll(p)}
 async poll(p){
  this.polling=true;let delay=false,consumed=false;
  try{const r=await this.request('take',{nonce:p.nonce});if(this.proof()?.nonce!==p.nonce)return;
   if(r?.kind==='pending'&&Object.keys(r).length===1){delay=true;return}
   this.forget();consumed=true;
   if(r?.kind==='callback'&&Object.keys(r).length===4&&r.nonce===p.nonce&&validCode(r.code)&&validVerifier(r.verifier)){this.exchanging=true;try{await this.onCode(r.code,r.verifier,p.remember)}finally{this.exchanging=false}return}
   if(r?.kind==='cancelled')this.onError('Sign-in was cancelled or failed. Try again.');else this.onError('Sign-in could not be completed. Try again.');
  }catch{const same=this.proof()?.nonce===p.nonce;if(same)this.forget();if(same||consumed)this.onError('Sign-in could not be completed. Try again.');}
  finally{this.polling=false;const current=this.proof();if(current&&this.visible()&&(delay&&current.nonce===p.nonce||current.nonce!==p.nonce))this.timer=this.schedule(()=>{this.timer=undefined;this.resume()},600)}
 }
}
