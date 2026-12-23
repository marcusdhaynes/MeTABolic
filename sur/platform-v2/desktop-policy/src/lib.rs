//! Held v2 policy core. Pure/testable; deliberately not wired to a factory
//! WebView or network runtime. Never accept legacy SUR key/feed.
use base64::{engine::general_purpose::STANDARD, Engine};
use p256::ecdsa::{signature::Verifier, Signature, VerifyingKey};
use p256::pkcs8::DecodePublicKey;
use serde::{Deserialize,Serialize};
use serde_json::Value;
use std::collections::BTreeSet;

pub const FEED:&str="https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json";
pub const BLOB_BASE:&str="https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/";
pub const KEY_ID:&str="metabolic-sur-2026-1";
const LEGACY:&str="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEA0fCB3qZud+CflzAu+VH17+TOp1UrrFOyNGmkoZ/ItM9VtG+VlQ0r2mcIgtsjUJslwfSAM+UXjkCVZmDCjR/wA==";
pub const THROTTLE_MS:u64=6*60*60*1000;
pub const METERED_MAX:u64=2*1024*1024;
pub const LARGE:u64=25*1024*1024;
pub const TOTAL_MAX:u64=128*1024*1024;
const MANIFEST_MAX:usize=256*1024;

fn canonical(v:&Value)->Option<String>{
 Some(match v {
 Value::Null=>"null".into(),Value::Bool(b)=>b.to_string(),
 Value::Number(n)=>{let x=n.as_i64()?;if !(-9007199254740991..=9007199254740991).contains(&x){return None};x.to_string()},
 Value::String(s)=>serde_json::to_string(s).ok()?,
 Value::Array(a)=>format!("[{}]",a.iter().map(canonical).collect::<Option<Vec<_>>>()?.join(",")),
 Value::Object(m)=>{let mut k:Vec<_>=m.keys().collect();k.sort_by(|a,b|a.encode_utf16().cmp(b.encode_utf16()));
 format!("{{{}}}",k.iter().map(|k|Some(format!("{}:{}",serde_json::to_string(k).ok()?,canonical(&m[*k])?))).collect::<Option<Vec<_>>>()?.join(","))}
 })
}
fn hex(s:&str,n:usize)->bool{s.len()==n&&s.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))}
fn safe_id(s:&str)->bool{!s.is_empty()&&s.len()<=128&&!s.contains("..")&&s.bytes().next().unwrap().is_ascii_alphanumeric()&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))}
fn safe_path(s:&str)->bool{
 if s.is_empty()||s.len()>512||s.starts_with('/')||s.contains('\\')||s.contains(':'){return false}
 s.split('/').all(|p|{
  if p.is_empty()||p=="."||p==".."||p.starts_with('.')||p.ends_with('.')||p.len()>255||!p.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b)){return false}
  let stem=p.split('.').next().unwrap_or("").to_ascii_uppercase();
  !matches!(stem.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"COM1"|"COM2"|"COM3"|"COM4"|"COM5"|"COM6"|"COM7"|"COM8"|"COM9"|"LPT1"|"LPT2"|"LPT3"|"LPT4"|"LPT5"|"LPT6"|"LPT7"|"LPT8"|"LPT9")
 })
}
fn keys_exact(v:&Value,expected:&[&str])->bool{v.as_object().map(|m|m.len()==expected.len()&&expected.iter().all(|k|m.contains_key(*k))).unwrap_or(false)}
fn pin(pub_b64:&str)->Option<VerifyingKey>{
 if pub_b64.is_empty()||pub_b64==LEGACY{return None}
 let raw=STANDARD.decode(pub_b64).ok()?;if raw.len()!=91{return None}
 VerifyingKey::from_public_key_der(&raw).ok()
}
#[derive(Debug,Clone,PartialEq,Eq)]
pub struct Qualified {pub release_id:String,pub build:u64,pub total:u64,pub files:Vec<(String,String,u64)>}
pub fn verify_manifest(raw:&[u8],pub_b64:&str,floor:u64)->Result<Qualified,&'static str>{
 if raw.len()>MANIFEST_MAX{return Err("manifest size")}
 let m:Value=serde_json::from_slice(raw).map_err(|_|"json")?;
 let top=["schemaVersion","appId","channel","releaseId","version","buildNumber","createdAt","expiresAt","minNativeVersion","minSurVersion","bridge","entrypoint","blobBaseUrl","files","totalSizeBytes","rollout","health","signature"];
 if !keys_exact(&m,&top){return Err("schema")}
 let sig=&m["signature"];
 if !keys_exact(sig,&["algorithm","keyId","value"])||sig["algorithm"]!="ecdsa-p256-sha256"||sig["keyId"]!=KEY_ID{return Err("key identity")}
 let sig=Signature::from_der(&STANDARD.decode(sig["value"].as_str().ok_or("signature")?).map_err(|_|"signature")?).map_err(|_|"signature")?;
 let key=pin(pub_b64).ok_or("pin")?;
 let mut unsigned=m.clone();unsigned.as_object_mut().ok_or("schema")?.remove("signature");
 let bytes=canonical(&unsigned).ok_or("canonical")?;
 key.verify(bytes.as_bytes(),&sig).map_err(|_|"signature")?;
 if m["schemaVersion"]!=2||m["appId"]!="metabolic"||m["channel"]!="stable"||m["blobBaseUrl"]!=BLOB_BASE||m["entrypoint"]!="index.html"{return Err("namespace")}
 // This pilot supports the exact v2 publisher format only. Expand compatibility
 // gates separately rather than accidentally accepting a new/unqualified format.
 if m["minNativeVersion"]!="1.0.0"||m["minSurVersion"]!="0.1.0"||!m["expiresAt"].is_null()||m["version"]!="1.0.0"{return Err("version")}
 if !keys_exact(&m["bridge"],&["min","max"])||m["bridge"]["min"]!=1||m["bridge"]["max"]!=1{return Err("bridge")}
 if !keys_exact(&m["rollout"],&["percent"])||m["rollout"]["percent"]!=100{return Err("rollout")}
 if !keys_exact(&m["health"],&["timeoutMs","requiredChecks"])||m["health"]["timeoutMs"]!=8000||m["health"]["requiredChecks"]!=serde_json::json!(["booted","first-render"]){return Err("health")}
 let created=m["createdAt"].as_str().ok_or("createdAt")?;if created.len()!=20||!created.ends_with('Z'){return Err("createdAt")}
 let id=m["releaseId"].as_str().filter(|v|safe_id(v)).ok_or("release id")?;
 let build=m["buildNumber"].as_u64().filter(|n|*n>=floor&&*n>=1_000_000&&*n<=9007199254740991).ok_or("build floor")?;
 let files=m["files"].as_array().filter(|a|!a.is_empty()&&a.len()<=4096).ok_or("files")?;
 let mut paths=BTreeSet::new();let mut total=0u64;let mut result=Vec::new();
 for f in files{
  if !keys_exact(f,&["path","kind","sha256","sizeBytes"]){return Err("file schema")}
  let path=f["path"].as_str().filter(|p|safe_path(p)).ok_or("path")?;
  if !paths.insert(path.to_ascii_lowercase()){return Err("path collision")}
  if !matches!(f["kind"].as_str(),Some("interface"|"logic"|"assets"|"content")){return Err("kind")}
  let hash=f["sha256"].as_str().filter(|s|hex(s,64)).ok_or("digest")?;
  let size=f["sizeBytes"].as_u64().filter(|n|*n<=LARGE).ok_or("object size")?;
  total=total.checked_add(size).ok_or("total size")?;if total>TOTAL_MAX{return Err("total size")}
  result.push((path.into(),hash.into(),size));
 }
 if m["totalSizeBytes"].as_u64()!=Some(total)||!result.iter().any(|(p,_,_)|p=="index.html"){return Err("total/entrypoint")}
 Ok(Qualified{release_id:id.into(),build,total,files:result})
}
// A future packaged integration must inject reviewed app-specific PUBLIC pin;
// no key or fallback in this module, and no test fixture pin in production.
pub fn verify_compiled_manifest(raw:&[u8],floor:u64)->Result<Qualified,&'static str>{
 verify_manifest(raw,option_env!("METABOLIC_SUR_V2_PUBLIC_KEY_B64").unwrap_or(""),floor)
}

#[derive(Debug,Clone,Copy,PartialEq,Eq)]pub enum Network{Offline,Unknown,Metered,Unmetered}
#[derive(Debug,Clone,Copy,PartialEq,Eq)]pub enum Power{Unknown,Discharging,Charging}
#[derive(Debug,Clone,Copy,PartialEq,Eq)]pub struct Ticket(u64);
#[derive(Debug,Clone,Serialize,Deserialize,Default)]pub struct AttemptJournal{pub last_attempt_ms:Option<u64>}
pub struct LaunchPolicy{pub journal:AttemptJournal,foreground:bool,epoch:u64,in_flight:Option<Ticket>}
impl LaunchPolicy{
 pub fn new(journal:AttemptJournal)->Self{Self{journal,foreground:false,epoch:0,in_flight:None}}
 pub fn foreground(&mut self,on:bool){if self.foreground==on{return};self.foreground=on;self.epoch=self.epoch.wrapping_add(1);if !on{self.in_flight=None}}
 pub fn begin(&mut self,now:u64,network:Network,pending:bool,persist:impl FnOnce(&AttemptJournal)->bool)->Result<Ticket,&'static str>{
  if !self.foreground{return Err("background")} if pending{return Err("pending boot")} if self.in_flight.is_some(){return Err("single flight")}
  if self.journal.last_attempt_ms.map(|last|now.checked_sub(last).map(|d|d<THROTTLE_MS).unwrap_or(true)).unwrap_or(false){return Err("throttled")}
  let next=AttemptJournal{last_attempt_ms:Some(now)};if !persist(&next){return Err("state write")};self.journal=next;
  if matches!(network,Network::Offline|Network::Unknown){return Err("network unavailable")}
  self.epoch=self.epoch.wrapping_add(1);let t=Ticket(self.epoch);self.in_flight=Some(t);Ok(t)
 }
 pub fn transfer(&self,t:Ticket,delta:u64,network:Network,power:Power)->Result<(),&'static str>{
  if !self.foreground||self.in_flight!=Some(t)||t.0!=self.epoch{return Err("background cancelled")}
  if delta>TOTAL_MAX{return Err("too large")}
  match network{Network::Unknown|Network::Offline=>Err("network unavailable"),Network::Metered if delta>METERED_MAX=>Err("metered defer"),_ if delta>LARGE&&(network!=Network::Unmetered||power!=Power::Charging)=>Err("charging defer"),_=>Ok(())}
 }
 pub fn finish(&mut self,t:Ticket){if self.in_flight==Some(t){self.in_flight=None}}
}
#[derive(Debug,Clone,Serialize,Deserialize,Default)]pub struct BootJournal{pub current:Option<String>,pub pending:Option<String>,pub booted:bool,pub quarantine:BTreeSet<String>,pub epoch:u64}
#[derive(Debug,Clone,PartialEq,Eq)]pub struct BootLease{pub release:Option<String>,epoch:u64,provisional:bool}
impl BootJournal{
 pub fn stage(&mut self,id:&str,whole_verified:bool)->Result<(),&'static str>{if !whole_verified||!safe_id(id)||self.pending.is_some()||self.quarantine.contains(id)||self.current.as_deref()==Some(id){return Err("unsafe stage")}self.pending=Some(id.into());self.booted=false;Ok(())}
 pub fn choose(&mut self,verified:impl Fn(&str)->bool)->BootLease{
  self.epoch=self.epoch.wrapping_add(1);
  if let Some(id)=self.pending.clone(){
   if !self.booted&&verified(&id){self.booted=true;return BootLease{release:Some(id),epoch:self.epoch,provisional:true}}
   self.quarantine.insert(id);self.pending=None;self.booted=false;
  }
  let release=self.current.clone().filter(|id|verified(id));
  BootLease{release,epoch:self.epoch,provisional:false}
 }
 pub fn health(&mut self,boot:&BootLease,id:&str,origin_ok:bool,first_render:bool)->bool{
  if !boot.provisional||boot.epoch!=self.epoch||!origin_ok||!first_render||!self.booted||boot.release.as_deref()!=Some(id)||self.pending.as_deref()!=Some(id){return false}
  self.current=Some(id.into());self.pending=None;self.booted=false;true
 }
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn power_and_persisted_attempts(){
  let mut p=LaunchPolicy::new(AttemptJournal::default());assert_eq!(p.begin(1,Network::Unmetered,false,|_|true),Err("background"));
  p.foreground(true);assert_eq!(p.begin(1,Network::Offline,false,|j|j.last_attempt_ms==Some(1)),Err("network unavailable"));
  let snapshot=serde_json::to_vec(&p.journal).unwrap();let mut p=LaunchPolicy::new(serde_json::from_slice(&snapshot).unwrap());p.foreground(true);
  assert_eq!(p.begin(2,Network::Unmetered,false,|_|true),Err("throttled"));assert_eq!(p.begin(0,Network::Unmetered,false,|_|true),Err("throttled"));
  assert_eq!(p.begin(THROTTLE_MS+1,Network::Unmetered,false,|_|false),Err("state write"));
  let t=p.begin(THROTTLE_MS+1,Network::Unmetered,false,|_|true).unwrap();
  assert_eq!(p.begin(THROTTLE_MS+2,Network::Unmetered,false,|_|true),Err("single flight"));
  assert!(p.transfer(t,METERED_MAX,Network::Metered,Power::Unknown).is_ok());assert_eq!(p.transfer(t,METERED_MAX+1,Network::Metered,Power::Charging),Err("metered defer"));
  assert_eq!(p.transfer(t,LARGE+1,Network::Unmetered,Power::Unknown),Err("charging defer"));assert_eq!(p.transfer(t,LARGE+1,Network::Unmetered,Power::Discharging),Err("charging defer"));
  assert!(p.transfer(t,LARGE+1,Network::Unmetered,Power::Charging).is_ok());assert_eq!(p.transfer(t,TOTAL_MAX+1,Network::Unmetered,Power::Charging),Err("too large"));
  assert_eq!(p.transfer(t,1,Network::Unknown,Power::Charging),Err("network unavailable"));
  p.finish(t);let next=p.begin(THROTTLE_MS*2+1,Network::Unmetered,false,|_|true).unwrap();assert_ne!(next,t);assert_eq!(p.transfer(t,1,Network::Unmetered,Power::Charging),Err("background cancelled"));
  p.foreground(false);p.foreground(true);assert_eq!(p.transfer(next,1,Network::Unmetered,Power::Charging),Err("background cancelled"));
 }
 #[test]fn boot_bound_health_and_rollback(){
  let mut j=BootJournal::default();let old=j.choose(|_|true);j.stage("metabolic-1",true).unwrap();
  assert!(!j.health(&old,"metabolic-1",true,true));let trial=j.choose(|_|true);
  assert!(!j.health(&trial,"metabolic-1",false,true));assert!(!j.health(&trial,"metabolic-1",true,false));assert!(!j.health(&trial,"other",true,true));
  let snapshot=serde_json::to_vec(&j).unwrap();let mut j:BootJournal=serde_json::from_slice(&snapshot).unwrap();let safe=j.choose(|_|true);
  assert_eq!(safe.release,None);assert!(j.quarantine.contains("metabolic-1"));assert!(j.stage("metabolic-1",true).is_err());
  j.stage("metabolic-2",true).unwrap();let live=j.choose(|_|true);assert!(j.health(&live,"metabolic-2",true,true));assert_eq!(j.current.as_deref(),Some("metabolic-2"));
  j.stage("metabolic-3",true).unwrap();let broken=j.choose(|id|id!="metabolic-3");assert_eq!(broken.release.as_deref(),Some("metabolic-2"));assert!(j.quarantine.contains("metabolic-3"));
 }
 #[test]fn path_security(){for p in ["../a","a/../b","a\\b","C:/x",".hidden","a/NUL.txt","a/COM1","a/","a//b","a."]{assert!(!safe_path(p),"{p}")}assert!(safe_path("media/workout-image.png"));}
 #[test]fn cross_language_vectors(){
  let raw=std::fs::read(std::env::var("SUR_V2_PLATFORM_VECTORS").expect("disposable fixture path")).unwrap();
  let v:Value=serde_json::from_slice(&raw).unwrap();let pubkey=v["publicKey"].as_str().unwrap();
  let good=serde_json::to_vec(&v["good"]).unwrap();let q=verify_manifest(&good,pubkey,1_000_000).unwrap();assert_eq!(q.build,1_000_001);
  for name in ["tamper","wrongKey","legacyKeyId","wrongPath","wrongApp","badPath","collision","oversize","wrongRollout","wrongHealth"]{
    assert!(verify_manifest(&serde_json::to_vec(&v[name]).unwrap(),pubkey,1_000_000).is_err(),"{name}");
  }
  assert!(verify_manifest(&good,pubkey,1_000_002).is_err());assert!(verify_manifest(&good,LEGACY,0).is_err());assert!(verify_manifest(&good,"",0).is_err());
 }
}
