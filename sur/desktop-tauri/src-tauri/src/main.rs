#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// Thin container: sur:// protocol serves signed slot, else bundled resources;
// /news/* is NOT intercepted from bundle — bundle fetches live https news URL
// (builder rewrites news base for containers, see CONTRACT.md). UNCOMPILED here;
// Tauri 2 protocol API to be confirmed at first CI compile.
// The protocol updater module remains in source for separate qualification;
// factory-only native launch must not activate its unfinished desktop health path.
mod sur;
mod sur_v2;

// Factory bundle embedded in the single portable binary: build-desktop.sh
// packs sur/desktop-tauri/bundled/ into factory.tar before `tauri build`, so
// the downloaded .exe needs no sibling bundled/ folder (running the exe
// alone / from a zip preview used to show a blank app). Extracted once to
// app_data/sur/factory (re-extracted only when the embedded tar changes);
// signed SUR slots still take precedence over the factory copy.
static FACTORY_TAR: &[u8] = include_bytes!("../../factory.tar");
fn tar_str(b: &[u8]) -> String {
    let end = b.iter().position(|c| *c == 0).unwrap_or(b.len());
    String::from_utf8_lossy(&b[..end]).into_owned()
}
fn tar_octal(b: &[u8]) -> usize {
    let s = String::from_utf8_lossy(b);
    usize::from_str_radix(s.trim_matches(|c| c == '\0' || c == ' '), 8).unwrap_or(0)
}
fn extract_factory(root: &std::path::Path) -> std::path::PathBuf {
    let factory = root.join("factory");
    if FACTORY_TAR.len() < 1024 {
        return factory;
    }
    use sha2::Digest;
    let digest: String = sha2::Sha256::digest(FACTORY_TAR)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let marker = factory.join(".sur-factory-sha256");
    if std::fs::read_to_string(&marker)
        .map(|s| s.trim() == digest)
        .unwrap_or(false)
        && factory.join("index.html").exists()
    {
        return factory;
    }
    let tmp = root.join("factory.tmp");
    let _ = std::fs::remove_dir_all(&tmp);
    if std::fs::create_dir_all(&tmp).is_err() {
        return factory;
    }
    let mut off = 0usize;
    let mut pending_name: Option<String> = None;
    while off + 512 <= FACTORY_TAR.len() {
        let hdr = &FACTORY_TAR[off..off + 512];
        if hdr.iter().all(|b| *b == 0) {
            break;
        }
        let name = tar_str(&hdr[0..100]);
        let prefix = tar_str(&hdr[345..500]);
        let size = tar_octal(&hdr[124..136]);
        let typeflag = hdr[156];
        let data_start = off + 512;
        let data_end = data_start + size;
        if data_end > FACTORY_TAR.len() {
            break;
        }
        if typeflag == b'L' {
            // GNU long-name entry: data is the next entry's path.
            pending_name = Some(tar_str(&FACTORY_TAR[data_start..data_end]));
        } else if typeflag == b'0' || typeflag == 0 {
            let path = pending_name.take().unwrap_or_else(|| {
                if prefix.is_empty() {
                    name.clone()
                } else {
                    format!("{prefix}/{name}")
                }
            });
            if !path.is_empty() && !path.split('/').any(|p| p == "..") {
                let dest = tmp.join(&path);
                if let Some(parent) = dest.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                let _ = std::fs::write(&dest, &FACTORY_TAR[data_start..data_end]);
            }
        } else {
            pending_name = None;
        }
        off = data_start + ((size + 511) / 512) * 512;
    }
    let _ = std::fs::write(tmp.join(".sur-factory-sha256"), &digest);
    let _ = std::fs::remove_dir_all(&factory);
    let _ = std::fs::rename(&tmp, &factory);
    factory
}

use tauri::Manager;
use std::path::{Path, PathBuf};

// Native factory qualification is deliberately fail-closed. The existing
// desktop updater has no verified health acknowledgement implementation and
// formerly reread an unbooted provisional slot per request. Do not stage or
// activate remote payloads until a boot-bound, origin-scoped health protocol
// passes separately. No user state is rewritten by this factory-only sibling.
use std::sync::{Arc,Mutex,atomic::{AtomicBool,AtomicU64,Ordering}};
struct Runtime {
    store: Option<Mutex<sur_v2::Store>>,
    boot: sur_v2::Boot,
    nonce: String,
    generation: AtomicU64,
    checking: AtomicBool,
    health_started: AtomicBool,
    health_done: AtomicBool,
}
impl Runtime {
    fn focused(self:&Arc<Self>,focused:bool){
        let mut old=self.generation.load(Ordering::Acquire);
        loop {
            if (old%2==1)==focused { break }
            match self.generation.compare_exchange(old,old+1,Ordering::AcqRel,Ordering::Acquire){
                Ok(_)=>{old+=1;break},Err(v)=>old=v
            }
        }
        if focused { self.check(old); }
    }
    fn check(self:&Arc<Self>,ticket:u64){
        if ticket%2==0||self.boot.provisional&&!self.health_done.load(Ordering::Acquire)||self.store.is_none()
            ||self.checking.swap(true,Ordering::AcqRel){return}
        let r=self.clone();std::thread::spawn(move||{
            let result=r.store.as_ref().unwrap().lock().map_err(|_|"state-lock".to_string()).and_then(|mut s|s.check(&r.generation,ticket));
            // Diagnostic only; never includes app data, token, URL or manifest.
            let outcome=match result{Ok(x)=>x,Err(_)=>"check-failed"};
            eprintln!("SUR v2 desktop: {outcome}");
            r.checking.store(false,Ordering::Release);
        });
    }
    fn health(&self)->bool{
        if !self.boot.provisional||!self.health_started.load(Ordering::Acquire)||self.health_done.load(Ordering::Acquire){return false}
        let Some(store)=&self.store else{return false};
        let Ok(mut s)=store.lock() else{return false};
        if self.health_done.swap(true,Ordering::AcqRel){return false}
        if s.commit(&self.boot.id).is_ok(){true}else{let _=s.rollback(&self.boot.id);false}
    }
    fn rollback_if_unhealthy(&self){
       if !self.boot.provisional||self.health_done.load(Ordering::Acquire){return}
       if let Some(store)=&self.store { if let Ok(mut s)=store.lock(){if !self.health_done.swap(true,Ordering::AcqRel){let _=s.rollback(&self.boot.id);}}}
    }
}

// Desktop connection policies are fail-closed on unknown cost. No OS policy
// detection => at most 2 MiB; known free/unmetered permits 25 MiB on battery,
// 128 MiB while charging. No polling/service or user-specific telemetry.
#[cfg(windows)]
fn desktop_network_budget()->u64{
    use windows::Networking::Connectivity::{NetworkInformation,NetworkCostType};
    use windows::Win32::System::Power::{GetSystemPowerStatus,SYSTEM_POWER_STATUS};
    let cost=(||{
      let profile=NetworkInformation::GetInternetConnectionProfile().ok()?;
      let c=profile.GetConnectionCost().ok()?;
      Some(c.NetworkCostType().ok()?==NetworkCostType::Unrestricted&&!c.Roaming().ok()?&&!c.OverDataLimit().ok()?&&!c.ApproachingDataLimit().ok()?)
    })();
    if cost!=Some(true){return 2<<20}
    let mut p=SYSTEM_POWER_STATUS::default();
    if unsafe{GetSystemPowerStatus(&mut p)}.is_ok()&&p.ACLineStatus==1{128<<20}else{25<<20}
}
#[cfg(target_os="linux")]
fn desktop_network_budget()->u64{
    // NetworkManager reports an explicit non-metered route; absent/ambiguous
    // OS signal conservatively uses the small budget.
    let Ok(o)=std::process::Command::new("nmcli").args(["-t","-f","GENERAL.STATE,GENERAL.METERED","device","show"]).output() else{return 2<<20};
    if !o.status.success(){return 2<<20}
    let text=String::from_utf8_lossy(&o.stdout);
    let mut connected=false;let mut seen=0;
    for line in text.lines(){
      if let Some(v)=line.strip_prefix("GENERAL.STATE:"){connected=v.starts_with("100 ");continue}
      if connected {if let Some(v)=line.strip_prefix("GENERAL.METERED:"){if v!="no"{return 2<<20}seen+=1;}}
    }
    if seen==0{return 2<<20}
    let ac=std::fs::read_dir("/sys/class/power_supply").ok().into_iter().flatten().flatten().any(|e|{
        std::fs::read_to_string(e.path().join("type")).map(|x|x.trim()=="Mains").unwrap_or(false)
        &&std::fs::read_to_string(e.path().join("online")).map(|x|x.trim()=="1").unwrap_or(false)
    });
    if ac{128<<20}else{25<<20}
}
#[cfg(not(any(windows,target_os="linux")))]
fn desktop_network_budget()->u64{2<<20}


fn accepted_origin(uri: &tauri::http::Uri) -> bool {
    let scheme = uri.scheme_str().unwrap_or("");
    let auth = uri.authority().map(|a| a.as_str()).unwrap_or("");
    // Wry may normalize the callback request to the original custom scheme.
    // A WebView2 transport URL is accepted only for the precise registered host.
    (scheme == "sur" && auth == "localhost")
        || (cfg!(windows) && (scheme == "http" || scheme == "https") && auth == "sur.localhost")
}

fn safe_asset_path(raw: &str) -> Option<String> {
    let path = raw.strip_prefix('/')?;
    if path.is_empty() { return Some("index.html".into()); }
    // Decode URL escapes once, then reject traversal, Windows separators,
    // device/drive prefixes and empty segments before joining any disk path.
    let bytes = path.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i+2 >= bytes.len() { return None; }
            let h = (bytes[i+1] as char).to_digit(16)?;
            let l = (bytes[i+2] as char).to_digit(16)?;
            out.push(((h<<4)|l) as u8);
            i+=3;
        } else { out.push(bytes[i]); i+=1; }
    }
    let path = String::from_utf8(out).ok()?;
    if path.contains(['\\', ':', '\0', '%']) || path.len() > 512
        || path.split('/').any(|seg| seg.is_empty() || seg == "." || seg == "..")
        || !Path::new(&path).components().all(|p| matches!(p,std::path::Component::Normal(_))) {
        return None;
    }
    Some(path)
}

fn read_asset(root: &Path, path: &str) -> Option<Vec<u8>> {
    let root = root.canonicalize().ok()?;
    let child = root.join(path).canonicalize().ok()?;
    (child.starts_with(&root) && child.is_file()).then(|| std::fs::read(child).ok()).flatten()
}

fn response(status: u16, mime: &str, data: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder().status(status).header("Content-Type",mime)
        .header("X-Content-Type-Options","nosniff").header("Cache-Control","no-store").body(data).unwrap()
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let root = app.path().app_data_dir()?.join("sur-v2-desktop");
            let factory = extract_factory(&root);
            if !factory.join("index.html").is_file() {
                return Err(std::io::Error::new(std::io::ErrorKind::NotFound,"embedded factory index missing").into());
            }
            let mut store=sur_v2::Store::open(root.clone(),factory.clone()).map_err(std::io::Error::other)?;
            let boot=store.begin_boot().map_err(std::io::Error::other)?;
            let runtime=Arc::new(Runtime{store:Some(Mutex::new(store)),boot,nonce:sur_v2::nonce().map_err(std::io::Error::other)?,generation:AtomicU64::new(0),checking:AtomicBool::new(false),health_started:AtomicBool::new(false),health_done:AtomicBool::new(false)});
            // Detect a never-rendered provisional boot; rollback is durable
            // and takes effect only on the next boot, not mid-document.
            if runtime.boot.provisional{
              let r=runtime.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_secs(35));r.rollback_if_unhealthy();});
            }
            app.manage(runtime);
            Ok(())
        })
        .on_page_load(|webview,payload|{
            if !matches!(payload.event(),tauri::webview::PageLoadEvent::Finished){return}
            let Ok(uri)=payload.url().as_str().parse::<tauri::http::Uri>() else{return};
            if !accepted_origin(&uri)||uri.path()!="/index.html"{return}
            let Some(s)=webview.app_handle().try_state::<Arc<Runtime>>() else{return};
            let r=s.inner().clone();
            // Health acknowledgement is generated by native code and tied to
            // the exact selected boot. No native command accepts a URL, data
            // or release ID supplied by the page.
            if r.boot.provisional&&!r.health_started.swap(true,Ordering::AcqRel){
                let n=serde_json::to_string(&r.nonce).unwrap();
                let script=format!(r#"(()=>{{const nonce={n},end=performance.now()+{};const local=location.hostname==="sur.localhost"&&(location.protocol==="http:"||location.protocol==="https:")||location.hostname==="localhost"&&location.protocol==="sur:";if(!local||location.pathname!=="/index.html"||location.port||location.username||location.password)return;const check=()=>{{const main=document.querySelector("#main");if(document.documentElement.dataset.appReady==="true"&&main&&main.getBoundingClientRect().height>0&&document.visibilityState==="visible"){{requestAnimationFrame(()=>requestAnimationFrame(()=>(()=>{{const ping=new Image();ping.src="/__sur_health/"+nonce;window.__surHealthPing=ping;}})()));return;}}if(performance.now()<end)setTimeout(check,100);}};check();}})()"#,r.boot.timeout);
                if webview.eval(script).is_err(){r.rollback_if_unhealthy();return}
                let watchdog=r.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_millis(watchdog.boot.timeout+500));watchdog.rollback_if_unhealthy();});
            }
            if !r.boot.provisional {
                if let Some(w)=webview.app_handle().get_webview_window("main"){r.focused(w.is_focused().unwrap_or(false));}
            }
        })
        .on_window_event(|window,event|{
            if let tauri::WindowEvent::Focused(focused)=event{
               if let Some(r)=window.try_state::<Arc<Runtime>>(){r.inner().focused(*focused);}
            }
        })
        .register_uri_scheme_protocol("sur", |ctx, req| {
            if req.method() != tauri::http::Method::GET || !accepted_origin(req.uri()) {
                return response(403,"text/plain",Vec::new());
            }
            let Some(r) = ctx.app_handle().try_state::<Arc<Runtime>>() else {
                return response(503,"text/plain",b"Local container is not ready".to_vec());
            };
            if let Some(token)=req.uri().path().strip_prefix("/__sur_health/"){
                return if token==r.nonce&&r.health(){response(204,"text/plain",Vec::new())}else{response(403,"text/plain",Vec::new())};
            }
            let Some(path) = safe_asset_path(req.uri().path()) else {
                return response(403,"text/plain",Vec::new());
            };
            match r.boot.asset(&path) {
                Some(bytes) => response(200,mime(&path),bytes),
                None => response(404,"text/plain",Vec::new()),
            }
        })
        .run(tauri::generate_context!())
        .expect("metabolic");
}

fn mime(p:&str)->&'static str {
    let p=p.to_ascii_lowercase();
    if p.ends_with(".html") {"text/html"}
    else if p.ends_with(".js")||p.ends_with(".mjs") {"text/javascript"}
    else if p.ends_with(".css") {"text/css"}
    else if p.ends_with(".json")||p.ends_with(".webmanifest") {"application/json"}
    else if p.ends_with(".svg") {"image/svg+xml"}
    else if p.ends_with(".wasm") {"application/wasm"}
    else if p.ends_with(".jpg")||p.ends_with(".jpeg") {"image/jpeg"}
    else if p.ends_with(".png") {"image/png"}
    else if p.ends_with(".webp") {"image/webp"}
    else if p.ends_with(".gif") {"image/gif"}
    else if p.ends_with(".ico") {"image/x-icon"}
    else if p.ends_with(".woff2") {"font/woff2"}
    else if p.ends_with(".woff") {"font/woff"}
    else {"application/octet-stream"}
}

#[cfg(test)]
mod factory_tests {
    use super::*;
    #[test] fn local_path_policy() {
        assert_eq!(safe_asset_path("/").as_deref(),Some("index.html"));
        assert_eq!(safe_asset_path("/assets/chunk.js").as_deref(),Some("assets/chunk.js"));
        assert_eq!(safe_asset_path("/assets/a%20b.png").as_deref(),Some("assets/a b.png"));
        for p in ["/../x","/%2e%2e/x","/a%5cb","/C:%5cx","//x","/%00x","/a%252ex","/a//b"] {
            assert!(safe_asset_path(p).is_none(),"{p}");
        }
    }
    #[test] fn origin_policy() {
        assert!(accepted_origin(&"sur://localhost/index.html".parse().unwrap()));
        assert_eq!(accepted_origin(&"http://sur.localhost/index.html".parse().unwrap()),cfg!(windows));
        for u in ["http://tauri.localhost/","http://sur.localhost.evil.invalid/","sur://evil.invalid/","sur://localhost:88/","http://a@sur.localhost/"] {
            assert!(!accepted_origin(&u.parse().unwrap()),"{u}");
        }
    }
}
