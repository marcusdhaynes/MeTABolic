// Desktop v2 content updater. Native factory, legacy SUR and WebView profile
// are deliberately independent. Only a pinned, canonical app-specific manifest
// can select an immutable slot. No native executable is downloaded or run.
use base64::{engine::general_purpose::STANDARD, Engine};
use p256::{ecdsa::{signature::Verifier, Signature, VerifyingKey},pkcs8::DecodePublicKey};
use serde::{Deserialize, Serialize};
use serde_json::{Value,json};
use sha2::{Sha256,Digest};
use std::{collections::{BTreeMap,BTreeSet},fs,io::{Read,Write},path::{Path,PathBuf},sync::atomic::{AtomicU64,Ordering},time::{SystemTime,UNIX_EPOCH,Duration}};
pub const FEED:&str="https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json";
const OBJECTS:&str="https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/";
pub const PIN:&str="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==";
const KEY:&str="metabolic-sur-2026-1";
const MAX_SAFE:u64=9_007_199_254_740_991; const CHUNK:u64=4<<20; const DISK_RESERVE:u64=16<<20;
const MAX_MANIFEST:u64=256<<10; const CHECK_INTERVAL:u64=60_000; const MAX_BACKOFF:u64=6*3600*1000;
type R<T>=Result<T,String>;
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn now()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
pub fn digest(b:&[u8])->String{Sha256::digest(b).iter().map(|b|format!("{b:02x}")).collect()}
pub fn nonce()->R<String>{let mut b=[0u8;32];getrandom::getrandom(&mut b).map_err(err)?;Ok(b.iter().map(|x|format!("{x:02x}")).collect())}
fn canonical(v:&Value)->R<String>{Ok(match v{
 Value::Null=>"null".into(),Value::Bool(b)=>b.to_string(),
 Value::Number(n)=>{let n=n.as_i64().ok_or("noninteger")?;if n.unsigned_abs()>9_007_199_254_740_991{return Err("unsafe integer".into())}n.to_string()},
 Value::String(s)=>serde_json::to_string(s).map_err(err)?,
 Value::Array(a)=>format!("[{}]",a.iter().map(canonical).collect::<R<Vec<_>>>()?.join(",")),
 Value::Object(m)=>{let mut keys:Vec<_>=m.keys().collect();keys.sort_by(|a,b|a.encode_utf16().cmp(b.encode_utf16()));
 format!("{{{}}}",keys.into_iter().map(|k|Ok(format!("{}:{}",serde_json::to_string(k).map_err(err)?,canonical(&m[k])?))).collect::<R<Vec<_>>>()?.join(","))}
})}
fn safe_id(id:&str)->bool{!id.is_empty()&&id.len()<=128&&id.as_bytes()[0].is_ascii_alphanumeric()&&!id.contains("..")&&id.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))}
pub fn safe_path(s:&str)->bool{
 if s.is_empty()||s.len()>512||s.starts_with('/')||s.ends_with('/')||s=="bundled-release.json"||s=="sw.js"||s.starts_with("__sur_"){return false}
 s.split('/').all(|x|{let stem=x.split('.').next().unwrap_or("").to_ascii_uppercase();
 !x.is_empty()&&!x.starts_with('.')&&!x.ends_with('.')&&!x.ends_with(' ')&&x.bytes().all(|b|b.is_ascii_alphanumeric()||b" ._-".contains(&b))&&
 !matches!(stem.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"COM1"|"COM2"|"COM3"|"COM4"|"COM5"|"COM6"|"COM7"|"COM8"|"COM9"|"LPT1"|"LPT2"|"LPT3"|"LPT4"|"LPT5"|"LPT6"|"LPT7"|"LPT8"|"LPT9")})
}
fn semver(s:&str)->Option<[u64;3]>{let v=s.split('.').map(str::parse::<u64>).collect::<Result<Vec<_>,_>>().ok()?;v.try_into().ok()}
fn utc(s:&str)->R<i64>{if s.len()!=20||!s.ends_with('Z'){return Err("timestamp".into())} Ok(chrono::DateTime::parse_from_rfc3339(s).map_err(err)?.timestamp_millis())}
#[derive(Clone,Serialize,Deserialize,Debug)]#[serde(deny_unknown_fields,rename_all="camelCase")]
pub struct FileSpec{path:String,kind:String,sha256:String,size_bytes:u64}
#[derive(Clone,Deserialize,Debug)]#[serde(deny_unknown_fields)]
struct Bridge{min:u64,max:u64}
#[derive(Clone,Deserialize,Debug)]#[serde(deny_unknown_fields)]
struct Rollout{percent:u64}
#[derive(Clone,Deserialize,Debug)]#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Health{timeout_ms:u64,required_checks:Vec<String>}
#[derive(Clone,Deserialize,Debug)]#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Sig{algorithm:String,key_id:String,value:String}
#[derive(Clone,Deserialize,Debug)]#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Manifest{schema_version:u32,app_id:String,channel:String,release_id:String,version:String,build_number:u64,created_at:String,expires_at:Option<String>,min_native_version:String,min_sur_version:String,bridge:Bridge,entrypoint:String,blob_base_url:String,files:Vec<FileSpec>,total_size_bytes:u64,rollout:Rollout,health:Health,signature:Sig}
fn manifest(raw:&[u8],pin:&str,key_id:&str)->R<Manifest>{
 if raw.len() as u64>MAX_MANIFEST{return Err("manifest-size".into())}
 let mut v:Value=serde_json::from_slice(raw).map_err(err)?;
 // Exact canonical encoding also rejects duplicate JSON keys before trust.
 if canonical(&v)?.as_bytes()!=raw{return Err("noncanonical-manifest".into())}
 let m:Manifest=serde_json::from_value(v.clone()).map_err(err)?;
 if m.signature.algorithm!="ecdsa-p256-sha256"||m.signature.key_id!=key_id{return Err("wrong-key".into())}
 let der=STANDARD.decode(&m.signature.value).map_err(err)?;
 let sig=Signature::from_der(&der).map_err(err)?;
 if sig.to_der().as_bytes()!=der{return Err("noncanonical-signature".into())}
 let vk=VerifyingKey::from_public_key_der(&STANDARD.decode(pin).map_err(err)?).map_err(err)?;
 v.as_object_mut().ok_or("manifest-object")?.remove("signature");
 vk.verify(canonical(&v)?.as_bytes(),&sig).map_err(|_|"signature".to_string())?;
 if m.schema_version!=2||m.app_id!="metabolic"||m.channel!="stable"||m.blob_base_url!=OBJECTS||m.entrypoint!="index.html"||!safe_id(&m.release_id)||m.build_number>9_007_199_254_740_991||semver(&m.version).is_none()||semver(&m.min_native_version).ok_or("native-version")?>[1,0,0]||semver(&m.min_sur_version).ok_or("sur-version")?>[0,1,0]||m.bridge.min>1||m.bridge.max<1||m.rollout.percent>100||m.health.timeout_ms<1000||m.health.timeout_ms>30000||m.health.required_checks!=["booted","first-render"]||m.files.is_empty()||m.files.len()>4096{return Err("manifest-policy".into())}
 utc(&m.created_at)?;if let Some(s)=&m.expires_at{utc(s)?;}
 let mut paths=BTreeSet::new();let mut hashes=BTreeMap::new();let mut total=0u64;
 for f in &m.files{
  if !safe_path(&f.path)||!paths.insert(f.path.to_ascii_lowercase())||!matches!(f.kind.as_str(),"interface"|"assets"|"logic"|"content")||f.sha256.len()!=64||!f.sha256.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))||f.size_bytes>MAX_SAFE{return Err("file-policy".into())}
  if let Some(old)=hashes.insert(&f.sha256,f.size_bytes){if old!=f.size_bytes{return Err("hash-size-conflict".into())}}
  total=total.checked_add(f.size_bytes).ok_or("overflow")?;
 }
 for p in &paths{let mut prefix=String::new();let parts:Vec<_>=p.split('/').collect();for x in parts.iter().take(parts.len()-1){if !prefix.is_empty(){prefix.push('/')}prefix.push_str(x);if paths.contains(&prefix){return Err("file-directory-conflict".into())}}}
 if total!=m.total_size_bytes||total>MAX_SAFE||!paths.contains("index.html"){return Err("total/entry".into())}
 Ok(m)
}
#[derive(Clone,Deserialize,Serialize,Debug)]
struct Pending{id:String,build:u64,booted:bool,#[serde(default)] attempts:u8}
#[derive(Clone,Deserialize,Serialize,Debug)]
struct State{current:Option<String>,previous:Option<String>,floor:u64,pending:Option<Pending>,last_check:u64,etag:Option<String>,install_id:String,quarantine:BTreeSet<String>,#[serde(default)] failures:u32,#[serde(default)] backoff_until:u64}
pub struct Boot{pub root:PathBuf,pub id:String,pub provisional:bool,pub attempt:u8,pub timeout:u64,files:Option<BTreeMap<String,FileSpec>>}
impl Boot{
 pub fn asset(&self,path:&str)->Option<Vec<u8>>{
  let root=self.root.canonicalize().ok()?;let child=self.root.join(path).canonicalize().ok()?;
  if !child.starts_with(&root)||!child.is_file(){return None}
  if let Some(files)=&self.files{
   let spec=files.get(path)?; read_verified(&child,spec).ok()
  }else{fs::read(child).ok()}
 }
}
fn hash_reader(mut r:impl Read,active:&impl Fn()->R<()>)->R<(u64,String)>{
 let mut hash=Sha256::new();let mut n=0u64;let mut buf=[0u8;65536];loop{active()?;let count=r.read(&mut buf).map_err(err)?;if count==0{break}n=n.checked_add(count as u64).ok_or("object-size-overflow")?;hash.update(&buf[..count]);}Ok((n,hash.finalize().iter().map(|b|format!("{b:02x}")).collect()))
}
fn verify_file(p:&Path,s:&FileSpec,active:&impl Fn()->R<()>)->R<()>{
 let meta=fs::symlink_metadata(p).map_err(err)?;if !meta.file_type().is_file()||meta.len()!=s.size_bytes{return Err("object-shape".into())}
 let (size,hash)=hash_reader(fs::File::open(p).map_err(err)?,active)?;
 if size!=s.size_bytes||hash!=s.sha256{return Err("object-hash".into())}Ok(())
}
fn read_verified(p:&Path,s:&FileSpec)->R<Vec<u8>>{
 let meta=fs::symlink_metadata(p).map_err(err)?;if !meta.file_type().is_file()||meta.len()!=s.size_bytes{return Err("object-shape".into())}
 // Tauri protocol response requires memory; fail gracefully if this one
 // requested resource cannot fit. Updating and staging are streaming.
 let mut b=Vec::new();b.try_reserve_exact(usize::try_from(s.size_bytes).map_err(err)?).map_err(err)?;
 fs::File::open(p).map_err(err)?.take(s.size_bytes+1).read_to_end(&mut b).map_err(err)?;
 if b.len() as u64!=s.size_bytes||digest(&b)!=s.sha256{return Err("object-hash".into())}Ok(b)
}
fn copy_verified(src:&Path,dst:&Path,s:&FileSpec,active:&impl Fn()->R<()>)->R<()>{
 let meta=fs::symlink_metadata(src).map_err(err)?;if !meta.file_type().is_file()||meta.len()!=s.size_bytes{return Err("object-shape".into())}
 let t=dst.with_file_name(format!(".incoming-{}",nonce()?));let mut out=fs::OpenOptions::new().write(true).create_new(true).open(&t).map_err(err)?;
 let result=(||{
  let mut input=fs::File::open(src).map_err(err)?;let mut hash=Sha256::new();let mut buf=[0u8;65536];let mut count=0u64;
  loop{active()?;let n=input.read(&mut buf).map_err(err)?;if n==0{break}count=count.checked_add(n as u64).ok_or("object-size-overflow")?;
   if count>s.size_bytes{return Err("object-hash".into())}hash.update(&buf[..n]);out.write_all(&buf[..n]).map_err(err)?;}
  let actual:String=hash.finalize().iter().map(|b|format!("{b:02x}")).collect();
  if count!=s.size_bytes||actual!=s.sha256{return Err("object-hash".into())}
  out.sync_all().map_err(err)?;drop(out);active()?;fs::rename(&t,dst).map_err(err)
 })();if result.is_err(){let _=fs::remove_file(t);}result
}
fn partial_size(p:&Path,size:u64)->R<u64>{
 match fs::symlink_metadata(p){Ok(m)=>{if !m.file_type().is_file(){return Err("partial-shape".into())}if m.len()>size{fs::remove_file(p).map_err(err)?;Ok(0)}else{Ok(m.len())}},Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(0),Err(e)=>Err(err(e))}
}
fn fetch_object(agent:&ureq::Agent,root:&Path,s:&FileSpec,active:&impl Fn()->R<()>,accepted:&mut u64)->R<()>{
 let dst=root.join(&s.sha256);let part=root.join(format!("{}.partial",s.sha256));
 let mut start=partial_size(&part,s.size_bytes)?;let resume_start=start;if resume_start==0{*accepted=0;}
 if !part.exists(){fs::OpenOptions::new().create_new(true).write(true).open(&part).map_err(err)?;}
 while start<s.size_bytes{
  active()?;let count=CHUNK.min(s.size_bytes-start);let end=start+count-1;
  if fs2::available_space(root).map_err(err)?<count+DISK_RESERVE{return Err("deferred-storage".into())}
  let r=agent.get(&format!("{OBJECTS}{}",s.sha256)).set("Range",&format!("bytes={start}-{end}")).set("Accept-Encoding","identity").call().map_err(|_|"object-transport".to_string())?;
  let entire=start==0&&count==s.size_bytes&&r.status()==200;
  let expected=format!("bytes {start}-{end}/{}",s.size_bytes);
  if !entire&&(r.status()!=206||r.header("content-range")!=Some(expected.as_str())){return Err("object-range".into())}
  if r.header("content-encoding").is_some_and(|v|!v.eq_ignore_ascii_case("identity")){return Err("object-encoding".into())}
  // Count only the exact server-acknowledged offset at the beginning of a
  // resumed partial object, not an estimate from ordinary subsequent ranges.
  // Keep the largest accepted offset per digest across foreground retries.
  if resume_start>0&&start==resume_start&&r.status()==206{*accepted=(*accepted).max(resume_start);}
  let mut input=r.into_reader();let mut out=fs::OpenOptions::new().append(true).open(&part).map_err(err)?;let mut remaining=count;
  let mut buf=[0u8;65536];while remaining>0{active()?;let want=(buf.len() as u64).min(remaining) as usize;let n=input.read(&mut buf[..want]).map_err(err)?;if n==0{return Err("object-short-range".into())}out.write_all(&buf[..n]).map_err(err)?;remaining-=n as u64;}
  out.sync_all().map_err(err)?;if input.read(&mut buf[..1]).map_err(err)?!=0{out.set_len(start).map_err(err)?;return Err("object-range-overflow".into())}
  start+=count;
 }
 active()?;if verify_file(&part,s,active).is_err(){active()?;fs::remove_file(&part).map_err(err)?;return Err("object-hash".into())}
 active()?;fs::rename(part,dst).map_err(err)
}
fn atomic(p:&Path,bytes:&[u8])->R<()>{
 let t=p.with_file_name(format!(".incoming-{}",nonce()?));let mut f=fs::OpenOptions::new().write(true).create_new(true).open(&t).map_err(err)?;
 let result=(||{f.write_all(bytes).map_err(err)?;f.sync_all().map_err(err)?;drop(f);fs::rename(&t,p).map_err(err)})();if result.is_err(){let _=fs::remove_file(t);}result
}
fn checked_slot(root:&Path,id:&str)->R<(PathBuf,Manifest)>{
 if !safe_id(id){return Err("slot-id".into())}let dir=root.join("slots").join(id);
 if !dir.join(".complete").is_file(){return Err("incomplete".into())}
 let raw=read_bounded(fs::File::open(dir.join(".sur-manifest.json")).map_err(err)?,MAX_MANIFEST,&||Ok(()))?;let m=manifest(&raw,PIN,KEY)?;
 if m.release_id!=id{return Err("slot-id-mismatch".into())}
 let canon=dir.canonicalize().map_err(err)?;
 for f in &m.files{let p=dir.join(&f.path);if !p.canonicalize().map_err(err)?.starts_with(&canon){return Err("slot-escape".into())}verify_file(&p,f,&||Ok(()))?;}
 Ok((dir,m))
}
fn boot(dir:PathBuf,m:Manifest,attempt:u8)->Boot{Boot{root:dir,id:m.release_id,provisional:attempt>0,attempt,timeout:m.health.timeout_ms,files:Some(m.files.into_iter().map(|f|(f.path.clone(),f)).collect())}}
pub struct Store{root:PathBuf,factory:PathBuf,factory_id:String,factory_files:BTreeMap<String,FileSpec>,state:State,_lock:fs::File,resume_target:Option<String>,accepted_offsets:BTreeMap<String,u64>}
pub fn factory_spec(path:String,b:&[u8])->FileSpec{FileSpec{path,kind:"interface".into(),sha256:digest(b),size_bytes:b.len() as u64}}
pub fn factory_spec_reader(path:String,reader:impl Read)->R<FileSpec>{
 let (size_bytes,sha256)=hash_reader(reader,&||Ok(()))?;
 Ok(FileSpec{path,kind:"interface".into(),sha256,size_bytes})
}
pub fn factory_spec_size(s:&FileSpec)->u64{s.size_bytes}
pub fn factory_file_matches(path:&Path,s:&FileSpec)->bool{verify_file(path,s,&||Ok(())).is_ok()}
fn factory_can_promote(build:u64,id:&str,state:&State)->bool{
 build>state.floor&&state.pending.as_ref().map_or(true,|x|build>=x.build)&&!state.quarantine.contains(id)
}
impl Store{
 pub fn open(root:PathBuf,factory:PathBuf,factory_files:BTreeMap<String,FileSpec>)->R<Self>{
  fs::create_dir_all(root.join("slots")).map_err(err)?;fs::create_dir_all(root.join("objects")).map_err(err)?;
  let lock=fs::OpenOptions::new().read(true).write(true).create(true).open(root.join("lock")).map_err(err)?;
  fs2::FileExt::try_lock_exclusive(&lock).map_err(|_|"another desktop instance is open".to_string())?;
  let p=root.join("state.json");
  let factory_raw=read_bounded(fs::File::open(factory.join("bundled-release.json")).map_err(err)?,MAX_MANIFEST,&||Ok(()))?;
  // Independently authenticate the embedded content and exact inventory. A
  // new shell may be unsigned as a desktop executable; content trust remains
  // the pinned app-specific ECDSA manifest and matching embedded file bytes.
  let factory_meta=manifest(&factory_raw,PIN,KEY)?;
  if factory_files.len()!=factory_meta.files.len()+1||!factory_files.contains_key("bundled-release.json"){return Err("factory-inventory".into())}
  for f in &factory_meta.files{
   let exact=factory_files.get(&f.path).filter(|x|x.sha256==f.sha256&&x.size_bytes==f.size_bytes).ok_or("factory-spec")?;
   verify_file(&factory.join(&f.path),exact,&||Ok(()))?;
  }
  let factory_id=factory_meta.release_id;
  let floor=factory_meta.build_number;
  let state=if p.exists(){serde_json::from_slice::<State>(&read_bounded(fs::File::open(&p).map_err(err)?,MAX_MANIFEST,&||Ok(()))?).map_err(err)?}else{State{current:None,previous:None,floor,pending:None,last_check:0,etag:None,install_id:nonce()?,quarantine:BTreeSet::new(),failures:0,backoff_until:0}};
  if !safe_id(&state.install_id)||state.current.as_deref().is_some_and(|s|!safe_id(s))||state.previous.as_deref().is_some_and(|s|!safe_id(s))||state.pending.as_ref().is_some_and(|x|!safe_id(&x.id)){return Err("state-policy".into())}
  let mut s=Self{root,factory,factory_id,factory_files,state,_lock:lock,resume_target:None,accepted_offsets:BTreeMap::new()};
  // Preserve an actual newer installed/pending floor and confirmed quarantine.
  // On an authenticated native replacement whose factory is strictly newer,
  // switch immediately to the exact factory, keep a healthy older slot as
  // rollback evidence, retain all browser/user data and the installation ID.
  if factory_can_promote(floor,&s.factory_id,&s.state){
   if let Some(id)=s.state.current.as_deref(){if id!=s.factory_id&&checked_slot(&s.root,id).is_ok(){s.state.previous=Some(id.to_owned());}}
   s.state.current=Some(s.factory_id.clone());s.state.floor=floor;s.state.pending=None;s.state.last_check=0;s.state.etag=None;s.state.failures=0;s.state.backoff_until=0;s.save()?;
  }else if !p.exists(){s.save()?}
  Ok(s)
 }
 pub fn cancelled_retry(&mut self){
  // Incomplete foreground work is not a successful check. A brief debounce
  // on genuine return avoids charging a full minute for every interrupted
  // range while retaining the transport-error backoff and normal check interval.
  self.state.last_check=self.state.last_check.min(now().saturating_sub(CHECK_INTERVAL).saturating_add(5000));let _=self.save();
 }
 pub fn failed_retry(&mut self){self.state.failures=self.state.failures.saturating_add(1);self.state.backoff_until=now()+(60_000u64<<self.state.failures.saturating_sub(1).min(10)).min(MAX_BACKOFF);let _=self.save();}
 pub fn retry_delay(&self)->u64{self.state.last_check.saturating_add(CHECK_INTERVAL).max(self.state.backoff_until).saturating_sub(now()).max(1000)}
 fn success(&mut self)->R<()>{self.state.failures=0;self.state.backoff_until=0;self.save()}
 pub fn diagnostic(&self,outcome:&str,budget:u64){
  let resumed=self.accepted_offsets.values().copied().fold(0u64,u64::saturating_add);
  let _=atomic(&self.root.join("check-outcome.json"),&serde_json::to_vec(&json!({"result":outcome,"budget":budget,"resumedBytes":resumed,"acceptedRanges":self.accepted_offsets,"resumeRelease":self.resume_target})).unwrap_or_default());
 }
 fn save(&mut self)->R<()>{atomic(&self.root.join("state.json"),&serde_json::to_vec(&self.state).map_err(err)?)}
 pub fn begin_boot(&mut self)->R<Boot>{
  if let Some(p)=self.state.pending.clone(){
   // A process close before native health acknowledgement is not a proved
   // render failure. Retry the exact cryptographically verified pending slot
   // at most three times; actual watchdog/signature failures still rollback.
   let attempts=p.attempts.max(if p.booted{1}else{0});
   if attempts<3{if let Ok((dir,m))=checked_slot(&self.root,&p.id){if m.build_number==p.build&&m.build_number>=self.state.floor{
     let pending=self.state.pending.as_mut().unwrap();pending.booted=true;pending.attempts=attempts+1;
     self.save()?;return Ok(boot(dir,m,attempts+1))
   }}}
   self.rollback_pending(&p.id)?;
  }
  if let Some(id)=self.state.current.clone(){
   if id==self.factory_id{return Ok(Boot{root:self.factory.clone(),id:self.factory_id.clone(),provisional:false,attempt:0,timeout:8000,files:Some(self.factory_files.clone())})}
   if let Ok((dir,m))=checked_slot(&self.root,&id){return Ok(boot(dir,m,0))}
   self.state.current=None;self.state.etag=None;self.save()?;
  }
  if let Some(id)=self.state.previous.clone(){if let Ok((dir,m))=checked_slot(&self.root,&id){self.state.current=Some(id);self.state.etag=None;self.save()?;return Ok(boot(dir,m,0))}}
  Ok(Boot{root:self.factory.clone(),id:self.factory_id.clone(),provisional:false,attempt:0,timeout:8000,files:Some(self.factory_files.clone())})
 }
 pub fn commit(&mut self,id:&str,attempt:u8)->R<()>{
  let p=self.state.pending.clone().filter(|p|p.booted&&p.id==id&&attempt>0&&p.attempts==attempt).ok_or("wrong-boot")?;
  let (_,m)=checked_slot(&self.root,id)?;if m.build_number!=p.build{return Err("wrong-build".into())}
  self.state.previous=self.state.current.take();self.state.current=Some(p.id);self.state.floor=self.state.floor.max(p.build);self.state.pending=None;self.save()
 }
 pub fn rollback(&mut self,id:&str,attempt:u8)->R<()>{
  if self.state.pending.as_ref().is_some_and(|p|p.id==id&&attempt>0&&p.attempts==attempt){self.rollback_pending(id)?}Ok(())
 }
 fn rollback_pending(&mut self,id:&str)->R<()>{
  if self.state.pending.as_ref().is_some_and(|p|p.id==id){self.state.quarantine.insert(id.into());self.state.pending=None;self.state.etag=None;self.save()?}Ok(())
 }
 pub fn check(&mut self,generation:&AtomicU64,ticket:u64)->R<&'static str>{
  let active=||{if generation.load(Ordering::Acquire)!=ticket||ticket%2==0{Err("background-cancelled".to_string())}else{Ok(())}};
  active()?; if self.state.pending.is_some(){return Ok("pending-boot")}
  let t=now();if t.saturating_sub(self.state.last_check)<CHECK_INTERVAL{return Ok("throttled")}if t<self.state.backoff_until{return Ok("backoff")}
  self.state.last_check=t;self.save()?; // Persist prior to all network/error outcomes.
  let agent=ureq::AgentBuilder::new().redirects(0).timeout_connect(Duration::from_secs(8)).timeout_read(Duration::from_secs(12)).timeout_write(Duration::from_secs(8)).build();
  let mut req=agent.get(FEED).set("Cache-Control","no-cache");if let Some(etag)=&self.state.etag{req=req.set("If-None-Match",etag)}
  let r=match req.call(){Ok(r)=>r,Err(ureq::Error::Status(304,_))=>{self.success()?;return Ok("304")},Err(_)=>return Err("manifest-transport".into())};
  if r.status()!=200{return Err("manifest-http".into())}let etag=r.header("etag").filter(|x|x.len()<=256).map(str::to_string);
  let raw=read_bounded(r.into_reader(),MAX_MANIFEST,&active)?;
  let m=manifest(&raw,PIN,KEY)?;
  if self.resume_target.as_deref()!=Some(m.release_id.as_str()){
   self.resume_target=Some(m.release_id.clone());self.accepted_offsets.clear();
  }
  if m.expires_at.as_ref().is_some_and(|s|utc(s).unwrap_or(0)<=t as i64)||m.build_number<self.state.floor{return Ok("gated")}
  let bucket=Sha256::digest(format!("{}:{}",self.state.install_id,m.release_id).as_bytes());
  if u32::from_be_bytes(bucket[..4].try_into().unwrap())%100>=m.rollout.percent as u32{return Ok("rollout")}
  if self.state.quarantine.contains(&m.release_id){return Ok("quarantined")}
  if self.state.current.as_deref()==Some(&m.release_id)||self.state.current.is_none()&&m.release_id==self.factory_id{self.state.etag=etag;self.success()?;return Ok("current")}
  // Check immutable identities and seed reusable verified bytes from the
  // local factory/committed slot. Never trust cache presence or a name alone.
  let mut missing=Vec::new();let mut seen=BTreeSet::new();let mut delta=0u64;
  let prior=self.state.current.as_deref().and_then(|id|checked_slot(&self.root,id).ok());
  let mut candidates:BTreeMap<String,PathBuf>=BTreeMap::new();
  for root in std::iter::once(&self.factory).chain(prior.as_ref().map(|p|&p.0)){
   scan_factory(root,root,&mut candidates,&active)?;
  }
  for f in &m.files{if !seen.insert(f.sha256.clone()){continue}active()?;let path=self.root.join("objects").join(&f.sha256);
   if verify_file(&path,f,&active).is_ok(){continue}active()?;
   if let Some(p)=candidates.get(&f.sha256){if copy_verified(p,&path,f,&active).is_ok(){continue}}active()?;
   let partial=self.root.join("objects").join(format!("{}.partial",f.sha256));let resumed=partial_size(&partial,f.size_bytes)?;delta=delta.checked_add(f.size_bytes-resumed).ok_or("storage-overflow")?;missing.push(f);
  }
  let slots=self.root.join("slots");
  for entry in fs::read_dir(&slots).map_err(err)? {let entry=entry.map_err(err)?;if entry.file_name().to_string_lossy().starts_with(".incoming-")&&entry.file_type().map_err(err)?.is_dir(){let _=fs::remove_dir_all(entry.path());}}
  let needed=delta.checked_add(m.total_size_bytes).and_then(|n|n.checked_add(DISK_RESERVE)).ok_or("storage-overflow")?;
  if fs2::available_space(&self.root).map_err(err)?<needed{return Ok("deferred-storage")}
  for f in missing{
   active()?;let accepted=self.accepted_offsets.entry(f.sha256.clone()).or_insert(0);
   if let Err(e)=fetch_object(&agent,&self.root.join("objects"),f,&active,accepted){
    if e=="object-hash"||e=="partial-shape"{*accepted=0;}
    return Err(e);
   }
  }
  active()?;
  let dir=self.root.join("slots").join(&m.release_id);
  if dir.exists()&&checked_slot(&self.root,&m.release_id).is_err(){
      // Only an immutable disposable content slot may be repaired. The
      // currently executing page never changes roots during its lifetime.
      let broken=self.root.join("slots").join(format!(".corrupt-{}",nonce()?));
      fs::rename(&dir,&broken).map_err(err)?;let _=fs::remove_dir_all(broken);
  }
  if dir.exists(){let (_,old)=checked_slot(&self.root,&m.release_id)?;if old.build_number!=m.build_number||fs::read(dir.join(".sur-manifest.json")).map_err(err)?!=raw{return Err("release-id-collision".into())}}
  else{
   let fresh=self.root.join("slots").join(format!(".incoming-{}",nonce()?));fs::create_dir(&fresh).map_err(err)?;
   let result=(||{for f in &m.files{active()?;let dst=fresh.join(&f.path);fs::create_dir_all(dst.parent().ok_or("parent")?).map_err(err)?;copy_verified(&self.root.join("objects").join(&f.sha256),&dst,f,&active)?;}
    atomic(&fresh.join(".sur-manifest.json"),&raw)?;atomic(&fresh.join(".complete"),b"complete")?;active()?;fs::rename(&fresh,&dir).map_err(err)})();
   if result.is_err(){let _=fs::remove_dir_all(fresh);}result?;
  }
  checked_slot(&self.root,&m.release_id)?;active()?;
  self.state.pending=Some(Pending{id:m.release_id,build:m.build_number,booted:false,attempts:0});self.state.etag=etag;self.success()?;Ok("staged")
 }
}
fn scan_factory(root:&Path,dir:&Path,out:&mut BTreeMap<String,PathBuf>,active:&impl Fn()->R<()>)->R<()>{
 let canon=root.canonicalize().map_err(err)?;
 for ent in fs::read_dir(dir).map_err(err)?{active()?;let ent=ent.map_err(err)?;let p=ent.path();let typ=ent.file_type().map_err(err)?;
  if typ.is_symlink(){continue}if typ.is_dir(){scan_factory(root,&p,out,active)?;}else if typ.is_file()&&p.canonicalize().map_err(err)?.starts_with(&canon){
   let (_,hash)=hash_reader(fs::File::open(&p).map_err(err)?,active)?;out.insert(hash,p);
  }
 }Ok(())
}
fn read_bounded(mut r:impl Read,max:u64,active:&impl Fn()->R<()>)->R<Vec<u8>>{
 let mut buf=[0u8;8192];let mut out=Vec::new();loop{active()?;let n=r.read(&mut buf).map_err(err)?;if n==0{return Ok(out)}if out.len() as u64+n as u64>max{return Err("response-too-large".into())}out.extend_from_slice(&buf[..n]);}
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]fn paths(){for x in ["index.html","media/foo-1.jpg"]{assert!(safe_path(x),"{x}")}for x in ["../x","C:/x","foo/CON.txt","foo\\bar","foo/.complete","foo/a.","foo/%2e","sw.js","__sur_health/x","foo//x"]{assert!(!safe_path(x),"{x}")}}
 #[test]fn canonical_and_limit(){assert_eq!(canonical(&json!({"z":0,"a":[true,"x"]})).unwrap(),r#"{"a":[true,"x"],"z":0}"#);assert!(canonical(&json!(1.2)).is_err());assert!(read_bounded(&b"1234"[..],3,&||Ok(())).is_err());assert!(read_bounded(&b"123"[..],3,&||Err("cancel".into())).is_err());}
 #[test]fn authentic_live_manifest(){let raw=include_bytes!("../fixtures/production-current.json");let m=manifest(raw,PIN,KEY).unwrap();assert_eq!(m.build_number,1000352); let mut v:Value=serde_json::from_slice(raw).unwrap();v["buildNumber"]=json!(1000353);assert!(manifest(canonical(&v).unwrap().as_bytes(),PIN,KEY).is_err());assert!(manifest(raw,PIN,"somniel-sur-2026-1").is_err());}
 #[test]fn embedded_factory_never_downgrades_or_overrides_quarantine(){
  let mut state=State{current:Some("old".into()),previous:None,floor:10,pending:None,last_check:1,etag:None,install_id:"test".into(),quarantine:BTreeSet::new(),failures:0,backoff_until:0};
  assert!(!factory_can_promote(9,"new",&state));assert!(!factory_can_promote(10,"new",&state));assert!(factory_can_promote(11,"new",&state));
  state.pending=Some(Pending{id:"future".into(),build:12,booted:false,attempts:0});
  assert!(!factory_can_promote(11,"new",&state));assert!(factory_can_promote(12,"new",&state));
  state.quarantine.insert("new".into());assert!(!factory_can_promote(13,"new",&state));
 }
 #[test]fn embedded_object_stream_has_no_former_25_mib_policy_bound(){
  let n=33*1024*1024u64;
  let spec=factory_spec_reader("large.bin".into(),std::io::repeat(7).take(n)).unwrap();
  assert_eq!(factory_spec_size(&spec),n);assert_eq!(spec.sha256.len(),64);
 }
 #[test]fn verified_stream_copy_and_partial_prefix(){
   let root=std::env::temp_dir().join(format!("metabolic-sur-stream-{}",nonce().unwrap()));fs::create_dir(&root).unwrap();
   let src=root.join("source");let dst=root.join("target");let partial=root.join("part");
   let bytes=vec![42u8;5*1024*1024];fs::write(&src,&bytes).unwrap();let spec=factory_spec("source".into(),&bytes);
   copy_verified(&src,&dst,&spec,&||Ok(())).unwrap();verify_file(&dst,&spec,&||Ok(())).unwrap();
   fs::write(&partial,&bytes[..4*1024*1024]).unwrap();assert_eq!(partial_size(&partial,spec.size_bytes).unwrap(),4*1024*1024);
   assert!(verify_file(&partial,&spec,&||Ok(())).is_err());assert!(copy_verified(&src,&root.join("cancelled"),&spec,&||Err("cancel".into())).is_err());
   assert!(!root.join("cancelled").exists());fs::remove_dir_all(root).unwrap();
 }
 #[test]fn actual_public_delta_budget(){
   let prev=manifest(include_bytes!("../fixtures/production-previous.json"),PIN,KEY).unwrap();
   let curr=manifest(include_bytes!("../fixtures/production-current.json"),PIN,KEY).unwrap();
   let old:BTreeSet<_>=prev.files.iter().map(|f|&f.sha256).collect();
   let changed:BTreeMap<_,_>=curr.files.iter().filter(|f|!old.contains(&f.sha256)).map(|f|(&f.sha256,f.size_bytes)).collect();
   let total:u64=changed.values().sum();
   assert_eq!(changed.len(),16);
   assert_eq!(total,25_897_093);
   assert!(total>2<<20&&total<=MAX_SAFE);
   println!("exact signed public delta: {} unique objects, {} body bytes; ordinary content no longer has a connection or charging policy limit",changed.len(),total);
 }

}
