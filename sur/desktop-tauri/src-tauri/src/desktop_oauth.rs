//! App-owned, identity-only, system-browser OAuth broker. No generic URL/shell API.
//! All pending secrets are process memory only; only a nonce-bound single-use
//! code/verifier goes back to the already verified local signed WebView.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{io::{Read,Write},net::{SocketAddrV4,Ipv4Addr,TcpListener,TcpStream},sync::{Arc,Mutex},time::{Duration,Instant},thread};
const TTL:Duration=Duration::from_secs(600);
const AUTHORIZE:&str="https://tbrqqjrzknhdnwcpkqro.supabase.co/auth/v1/authorize";
const CALLBACK:&str="https://metabolic.somniel.com/desktop-oauth-callback.html";
const MAX_HEADER:usize=8192;
fn token(s:&str,len:usize)->bool{s.len()==len&&s.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'_'||c==b'-')}
fn code_ok(s:&str)->bool{!s.is_empty()&&s.len()<=2048&&s.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'.'|b'_'|b'~'|b'-'))}
fn random<const N:usize>()->Result<String,String>{let mut bytes=[0u8;N];getrandom::getrandom(&mut bytes).map_err(|_|"Secure sign-in unavailable".to_string())?;Ok(URL_SAFE_NO_PAD.encode(bytes))}
fn provider_ok(provider:&str)->bool{matches!(provider,"google"|"custom:telegram")}
fn authorize_url(provider:&str,nonce:&str,challenge:&str,port:u16)->Result<String,String>{
 if !provider_ok(provider)||!token(nonce,32)||!token(challenge,43)||port<1024{return Err("Invalid sign-in request".into())}
 // The only allowed return is the existing exact app-owned HTTPS host.
 let mut callback=tauri::Url::parse(CALLBACK).map_err(|_|"Sign-in configuration")?;
 callback.query_pairs_mut().append_pair("nonce",nonce).append_pair("port",&port.to_string());
 let mut authorize=tauri::Url::parse(AUTHORIZE).map_err(|_|"Sign-in configuration")?;
 authorize.query_pairs_mut().append_pair("provider",provider).append_pair("redirect_to",callback.as_str()).append_pair("code_challenge",challenge).append_pair("code_challenge_method","s256");
 Ok(authorize.to_string())
}
#[derive(Deserialize)]
#[serde(tag="action",rename_all="snake_case",deny_unknown_fields)]
pub enum Request{Capability,Start{gate:String,provider:String},Take{gate:String,nonce:String},Cancel{gate:String,nonce:String}}
#[derive(Serialize)]
#[serde(tag="kind",rename_all="snake_case")]
pub enum Reply{Capability{gate:String},Started{nonce:String},Pending,Expired,Cancelled,Callback{nonce:String,code:String,verifier:String}}
#[derive(PartialEq,Eq)]enum Return{Code(String),Cancelled}
struct Pending{nonce:String,verifier:String,started:Instant,result:Option<Return>}
pub struct Broker{gate:String,pending:Mutex<Option<Pending>>}
impl Broker{
 pub fn new()->Result<Arc<Self>,String>{Ok(Arc::new(Self{gate:random::<24>()?,pending:Mutex::new(None)}))}
 pub fn dispatch(self:&Arc<Self>,request:Request)->Result<Reply,String>{
  match request {
   Request::Capability=>Ok(Reply::Capability{gate:self.gate.clone()}),
   Request::Start{gate,provider}=>{self.check_gate(&gate)?;self.start(&provider)},
   Request::Take{gate,nonce}=>{self.check_gate(&gate)?;self.take(&nonce)},
   Request::Cancel{gate,nonce}=>{self.check_gate(&gate)?;self.cancel(&nonce)},
  }
 }
 fn check_gate(&self,gate:&str)->Result<(),String>{if token(gate,32)&&gate==self.gate{Ok(())}else{Err("Untrusted sign-in request".into())}}
 fn start(self:&Arc<Self>,provider:&str)->Result<Reply,String>{
  if !provider_ok(provider){return Err("Unsupported sign-in provider".into())}
  let nonce=random::<24>()?;let verifier=random::<32>()?;let challenge=URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
  let listener=TcpListener::bind(SocketAddrV4::new(Ipv4Addr::LOCALHOST,0)).map_err(|_|"Local sign-in listener unavailable")?;
  let port=listener.local_addr().map_err(|_|"Local sign-in listener unavailable")?.port();
  listener.set_nonblocking(true).map_err(|_|"Local sign-in listener unavailable")?;
  let url=authorize_url(provider,&nonce,&challenge,port)?;
  {
   let mut p=self.pending.lock().map_err(|_|"Sign-in busy")?;
   if p.as_ref().is_some_and(|p|p.started.elapsed()<TTL&&(p.result.is_some()||p.started.elapsed()<Duration::from_secs(2))){return Err("Sign-in is already opening".into())}
   *p=Some(Pending{nonce:nonce.clone(),verifier,started:Instant::now(),result:None});
  }
  let broker=self.clone();let n=nonce.clone();thread::spawn(move||broker.listen(listener,port,n));
  if open_system_browser(&url).is_err(){let _=self.cancel(&nonce);return Err("Could not open the system browser".into())}
  Ok(Reply::Started{nonce})
 }
 fn take(&self,nonce:&str)->Result<Reply,String>{
  if !token(nonce,32){return Err("Invalid sign-in request".into())}
  let mut lock=self.pending.lock().map_err(|_|"Sign-in busy")?;
  let Some(p)=lock.as_ref()else{return Ok(Reply::Expired)};
  if p.nonce!=nonce{return Ok(Reply::Expired)}
  if p.started.elapsed()>=TTL{*lock=None;return Ok(Reply::Expired)}
  if p.result.is_none(){return Ok(Reply::Pending)}
  let p=lock.take().unwrap();match p.result.unwrap(){Return::Code(code)=>Ok(Reply::Callback{nonce:p.nonce,code,verifier:p.verifier}),Return::Cancelled=>Ok(Reply::Cancelled)}
 }
 fn cancel(&self,nonce:&str)->Result<Reply,String>{
  if !token(nonce,32){return Err("Invalid sign-in request".into())}
  let mut lock=self.pending.lock().map_err(|_|"Sign-in busy")?;
  if lock.as_ref().is_some_and(|p|p.nonce==nonce){*lock=None;Ok(Reply::Cancelled)}else{Ok(Reply::Expired)}
 }
 fn active(&self,nonce:&str)->bool{self.pending.lock().ok().and_then(|p|p.as_ref().map(|x|x.nonce==nonce&&x.started.elapsed()<TTL&&x.result.is_none())).unwrap_or(false)}
 fn receive(&self,nonce:&str,result:Return)->bool{
  let Ok(mut lock)=self.pending.lock()else{return false};let Some(p)=lock.as_mut()else{return false};
  if p.nonce!=nonce||p.started.elapsed()>=TTL||p.result.is_some(){return false}p.result=Some(result);true
 }
 fn listen(&self,listener:TcpListener,port:u16,nonce:String){
  while self.active(&nonce){
   match listener.accept(){
    Ok((mut stream,peer))=>{
     if !peer.ip().is_loopback(){continue}
     if let Some(raw)=read_request(&mut stream){
      if let Some(result)=parse(&raw,port,&nonce){
       if self.receive(&nonce,result){write_page(&mut stream,200);break}
      }
     }
     write_page(&mut stream,400);
    },
    Err(e)if e.kind()==std::io::ErrorKind::WouldBlock=>thread::sleep(Duration::from_millis(60)),
    Err(_)=>{let _=self.cancel(&nonce);return}
   }
  }
  drop(listener);
  // Close the network listener immediately after a result, but expire the
  // matching pending secret even if the app never calls take/cancel again.
  while self.waiting_for_expiry(&nonce){thread::sleep(Duration::from_millis(250))}
 }
 fn waiting_for_expiry(&self,nonce:&str)->bool{
  let Ok(mut lock)=self.pending.lock()else{return false};
  let Some(p)=lock.as_ref()else{return false};
  if p.nonce!=nonce{return false}
  if p.started.elapsed()>=TTL{*lock=None;return false}
  true
 }
}
fn read_request(s:&mut TcpStream)->Option<Vec<u8>>{
 s.set_read_timeout(Some(Duration::from_millis(500))).ok()?;s.set_write_timeout(Some(Duration::from_secs(1))).ok()?;
 let deadline=Instant::now()+Duration::from_secs(2);let mut raw=Vec::new();let mut chunk=[0u8;1024];
 while raw.len()<MAX_HEADER&&Instant::now()<deadline{
  let n=s.read(&mut chunk).ok()?;if n==0{return None}raw.extend_from_slice(&chunk[..n]);
  if raw.len()>MAX_HEADER{return None}if raw.ends_with(b"\r\n\r\n"){return Some(raw)}
 }
 None
}
fn parse(raw:&[u8],port:u16,nonce:&str)->Option<Return>{
 if raw.len()>MAX_HEADER||!raw.ends_with(b"\r\n\r\n")||!token(nonce,32){return None}
 let text=std::str::from_utf8(raw).ok()?;if !text.is_ascii(){return None}
 let mut lines=text[..text.len()-4].split("\r\n");let first=lines.next()?;let mut parts=first.split(' ');
 if parts.next()? != "GET"{return None}let target=parts.next()?;if parts.next()? != "HTTP/1.1"||parts.next().is_some(){return None}
 let mut host=false;let expected=format!("127.0.0.1:{port}");
 for line in lines{
  let (name,value)=line.split_once(':')?;if name.is_empty()||!name.bytes().all(|x|x.is_ascii_alphanumeric()||x==b'-')||value.bytes().any(|x|x<32&&x!=b'\t'||x==127){return None}
  if name.eq_ignore_ascii_case("host"){if host||value.trim()!=expected{return None}host=true}
  if name.eq_ignore_ascii_case("transfer-encoding")||name.eq_ignore_ascii_case("content-length")&&value.trim()!="0"{return None}
 }
 if !host{return None}let (path,query)=target.split_once('?')?;if path!=format!("/metabolic-oauth-callback/{nonce}"){return None}
 if let Some(c)=query.strip_prefix("code="){if code_ok(c){return Some(Return::Code(c.into()))}}
 if query=="error=oauth_failed"{return Some(Return::Cancelled)}None
}
fn write_page(s:&mut TcpStream,status:u16){
 // No code/nonce/verifier echoed or written to disk. Replace visible history
 // with a harmless fixed local path; no third-party assets/referrer.
 let (statusline,body)=if status==200{("200 OK","<!doctype html><meta charset=utf-8><meta name=referrer content=no-referrer><title>MeTABolic</title><script>history.replaceState(null,'','/metabolic-oauth-complete')</script><h1>Return to MeTABolic</h1><p>You may close this browser tab.</p>")}else{("400 Bad Request","<!doctype html><meta charset=utf-8><title>MeTABolic</title><p>Invalid or expired request.</p>")};
 let response=format!("HTTP/1.1 {statusline}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'sha256-JnrpfTF+dSeAncFgywsEFuDbxdLlh8IjvD6b6bI5S3k='; frame-ancestors 'none'\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",body.len());let _=s.write_all(response.as_bytes());
}
#[cfg(windows)]fn open_system_browser(url:&str)->Result<(),()>{
 use windows::{core::{w,PCWSTR},Win32::{Foundation::HWND,UI::{Shell::ShellExecuteW,WindowsAndMessaging::SW_SHOWNORMAL}}};
 let uri:Vec<u16>=url.encode_utf16().chain(std::iter::once(0)).collect();
 let handle=unsafe{ShellExecuteW(HWND::default(),w!("open"),PCWSTR(uri.as_ptr()),PCWSTR::null(),PCWSTR::null(),SW_SHOWNORMAL)};
 if (handle.0 as isize)>32{Ok(())}else{Err(())}
}
#[cfg(not(windows))]fn open_system_browser(url:&str)->Result<(),()>{
 use std::process::{Command,Stdio};let mut child=Command::new("xdg-open").arg(url).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|())?;
 thread::spawn(move||{let _=child.wait();});Ok(())
}
#[cfg(test)]mod tests{
 use super::*;const N:&str="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
 fn req(path:&str,host:&str)->Vec<u8>{format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n").into_bytes()}
 #[test]fn exact_host_path_nonce_code_and_error(){let path=format!("/metabolic-oauth-callback/{N}?code=fixture-1");assert!(matches!(parse(&req(&path,"127.0.0.1:54321"),54321,N),Some(Return::Code(c))if c=="fixture-1"));assert!(parse(&req(&path,"localhost:54321"),54321,N).is_none());assert!(parse(&req(&path,"127.0.0.1:54322"),54321,N).is_none());assert!(parse(&req(&path.replace(N,"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"),"127.0.0.1:54321"),54321,N).is_none());assert!(matches!(parse(&req(&path.replace("code=fixture-1","error=oauth_failed"),"127.0.0.1:54321"),54321,N),Some(Return::Cancelled)));for suffix in ["&code=duplicate","&error=oauth_failed","%2F","&x=1","#oops"]{assert!(parse(&req(&(path.clone()+suffix),"127.0.0.1:54321"),54321,N).is_none());}}
 #[test]fn duplicate_host_body_and_method_rejected(){let r=format!("GET /metabolic-oauth-callback/{N}?code=fixture HTTP/1.1\r\nHost: 127.0.0.1:54321\r\nHost: 127.0.0.1:54321\r\n\r\n");assert!(parse(r.as_bytes(),54321,N).is_none());for header in ["Content-Length: 1","Transfer-Encoding: chunked"]{let s=format!("GET /metabolic-oauth-callback/{N}?code=fixture HTTP/1.1\r\nHost: 127.0.0.1:54321\r\n{header}\r\n\r\n");assert!(parse(s.as_bytes(),54321,N).is_none())}let r=req(&format!("/metabolic-oauth-callback/{N}?code=fixture"),"127.0.0.1:54321");assert!(parse(String::from_utf8(r).unwrap().replace("GET ","POST ").as_bytes(),54321,N).is_none());}
 #[test]fn authorize_only_fixed_provider_https_callback(){let c="A".repeat(43);for provider in ["google","custom:telegram"]{let u=tauri::Url::parse(&authorize_url(provider,N,&c,54321).unwrap()).unwrap();assert_eq!(u.host_str(),Some("tbrqqjrzknhdnwcpkqro.supabase.co"));let pairs:std::collections::HashMap<_,_>=u.query_pairs().collect();assert_eq!(pairs["provider"],provider);assert_eq!(pairs["code_challenge"],c);assert_eq!(pairs["code_challenge_method"],"s256");let cb=tauri::Url::parse(&pairs["redirect_to"]).unwrap();assert_eq!(cb.host_str(),Some("metabolic.somniel.com"));assert_eq!(cb.path(),"/desktop-oauth-callback.html");}assert!(authorize_url("https://evil.invalid",N,&c,54321).is_err());}
 #[test]fn pending_expiry_cleanup_never_erases_replacement(){let b=Broker::new().unwrap();let other="B".repeat(32);*b.pending.lock().unwrap()=Some(Pending{nonce:other.clone(),verifier:"A".repeat(43),started:Instant::now()-TTL,result:Some(Return::Code("old".into()))});assert!(!b.waiting_for_expiry(N));assert!(b.pending.lock().unwrap().is_some());assert!(!b.waiting_for_expiry(&other));assert!(b.pending.lock().unwrap().is_none());*b.pending.lock().unwrap()=Some(Pending{nonce:N.into(),verifier:"A".repeat(43),started:Instant::now()-Duration::from_secs(3),result:Some(Return::Code("ready".into()))});assert!(b.start("google").is_err());assert!(b.waiting_for_expiry(N));assert!(matches!(b.take(N).unwrap(),Reply::Callback{..}));assert!(!b.waiting_for_expiry(N));}
 #[test]fn nonce_consumption_gate_expiry_and_replay(){let b=Broker::new().unwrap();assert!(b.dispatch(Request::Start{gate:"evil".into(),provider:"google".into()}).is_err());{*b.pending.lock().unwrap()=Some(Pending{nonce:N.into(),verifier:"A".repeat(43),started:Instant::now(),result:None});}assert!(b.receive(N,Return::Code("one".into())));assert!(!b.receive(N,Return::Code("two".into())));assert!(matches!(b.take(N).unwrap(),Reply::Callback{code,..}if code=="one"));assert!(matches!(b.take(N).unwrap(),Reply::Expired));*b.pending.lock().unwrap()=Some(Pending{nonce:N.into(),verifier:"A".repeat(43),started:Instant::now()-TTL,result:None});assert!(matches!(b.take(N).unwrap(),Reply::Expired));}
}
