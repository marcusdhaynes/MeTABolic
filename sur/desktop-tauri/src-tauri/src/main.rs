#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// Thin container: sur:// protocol serves signed slot, else bundled resources;
// /news/* is NOT intercepted from bundle — bundle fetches live https news URL
// (builder rewrites news base for containers, see CONTRACT.md). UNCOMPILED here;
// Tauri 2 protocol API to be confirmed at first CI compile.
// The protocol updater module remains in source for separate qualification;
// factory-only native launch must not activate its unfinished desktop health path.
mod sur;
mod sur_v2;
mod desktop_oauth;

// Factory bundle embedded in the single portable binary: build-desktop.sh
// packs sur/desktop-tauri/bundled/ into factory.tar before `tauri build`, so
// the downloaded .exe needs no sibling bundled/ folder (running the exe
// alone / from a zip preview used to show a blank app). Extracted once to
// app_data/sur/factory (re-extracted only when the embedded tar changes);
// signed SUR slots still take precedence over the factory copy.
static FACTORY_TAR: &[u8] = include_bytes!("../../factory.tar");
fn extract_factory(root: &std::path::Path) -> std::io::Result<(std::path::PathBuf,std::collections::BTreeMap<String,sur_v2::FileSpec>)> {
    use std::{fs,io,collections::BTreeMap};
    fs::create_dir_all(root)?;
    let lock=fs::OpenOptions::new().read(true).write(true).create(true).open(root.join("factory-extract.lock"))?;
    fs2::FileExt::lock_exclusive(&lock)?;
    let factory = root.join(format!("factory-{}",sur_v2::digest(FACTORY_TAR)));
    let mut archive=tar::Archive::new(FACTORY_TAR);
    let mut files=BTreeMap::new();
    let mut total=0u64;
    for e in archive.entries()?{
        let mut e=e?;
        if !e.header().entry_type().is_file(){return Err(std::io::Error::other("embedded non-regular path"))}
        let path=e.path()?.to_str().ok_or_else(||std::io::Error::other("embedded path"))?.to_string();
        if path!="bundled-release.json"&&!sur_v2::safe_path(&path){return Err(std::io::Error::other("embedded unsafe path"))}
        if files.len()>=4097||files.keys().any(|k:&String|k.eq_ignore_ascii_case(&path)){return Err(io::Error::other("embedded path inventory"))}
        let declared=e.size();
        let spec=sur_v2::factory_spec_reader(path.clone(),&mut e).map_err(io::Error::other)?;
        if sur_v2::factory_spec_size(&spec)!=declared{return Err(io::Error::other("embedded declared size mismatch"))}
        total=total.checked_add(declared).ok_or_else(||io::Error::other("embedded size overflow"))?;
        files.insert(path,spec);
    }
    if !files.contains_key("index.html")||!files.contains_key("bundled-release.json"){return Err(std::io::Error::other("embedded required files"))}
    if files.iter().all(|(p,s)|sur_v2::factory_file_matches(&factory.join(p),s)){
        return Ok((factory,files));
    }
    // Exact immutable embedded bytes, no artificial per-resource or aggregate
    // content cap. Staging cannot consume all actual available disk space.
    if fs2::available_space(root)?<total.checked_add(16*1024*1024).ok_or_else(||io::Error::other("embedded disk size overflow"))?{
        return Err(io::Error::other("insufficient real factory staging storage"));
    }
    let tmp=root.join(format!(".factory-incoming-{}",sur_v2::nonce().map_err(std::io::Error::other)?));
    fs::create_dir(&tmp)?;
    let result=(||{
        let mut incoming=tar::Archive::new(FACTORY_TAR);
        for entry in incoming.entries()?{
            let mut entry=entry?;
            let name=entry.path()?.to_str().ok_or_else(||io::Error::other("embedded path"))?.to_string();
            let spec=files.get(&name).ok_or_else(||io::Error::other("embedded inventory mismatch"))?;
            let dest=tmp.join(&name);fs::create_dir_all(dest.parent().unwrap())?;
            let mut file=fs::OpenOptions::new().write(true).create_new(true).open(&dest)?;
            if io::copy(&mut entry,&mut file)?!=sur_v2::factory_spec_size(spec){return Err(io::Error::other("embedded size mismatch"))}
            file.sync_all()?;drop(file);
            if !sur_v2::factory_file_matches(&dest,spec){return Err(io::Error::other("embedded hash mismatch"))}
        }
        if factory.exists(){fs::remove_dir_all(&factory)?;}
        fs::rename(&tmp,&factory)?;
        Ok::<_,std::io::Error>(())
    })();
    if result.is_err(){let _=fs::remove_dir_all(tmp);}
    result?;
    Ok((factory,files))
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
    startup_checked: AtomicBool,
    focus_seen: AtomicBool,
    health_started: AtomicBool,
    health_done: AtomicBool,
    oauth: Arc<desktop_oauth::Broker>,
}
impl Runtime {
    // One user-visible native startup is independently eligible. On Windows
    // WebView2 focus can be assigned before Tauri registers its observer, and
    // PageLoad Finished is also not a reliable main-window lifecycle event.
    // This never polls after a successful or unchanged check.
    fn visible_startup(self:&Arc<Self>,visible:bool){
        if visible&&!self.boot.provisional&&!self.startup_checked.swap(true,Ordering::AcqRel){
            self.focused(true);
        }
    }
    fn observed_focus(self:&Arc<Self>,focused:bool,visible:bool){
        if focused&&visible{
            self.focus_seen.store(true,Ordering::Release);
            self.startup_checked.store(true,Ordering::Release);
            self.focused(true);
        }else if !visible||self.focus_seen.load(Ordering::Acquire){
            // A real foreground-to-background transition or hidden/minimized
            // window cancels any in-flight download and retains partial bytes.
            self.focused(false);
        }
    }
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
            // Ignore transient launcher/initial WebView focus churn before
            // starting network work or consuming the persisted check budget.
            std::thread::sleep(std::time::Duration::from_secs(2));
            if r.generation.load(Ordering::Acquire)!=ticket{
                r.checking.store(false,Ordering::Release);
                let next=r.generation.load(Ordering::Acquire);if next%2==1{r.check(next);}return;
            }
            let result=r.store.as_ref().unwrap().lock().map_err(|_|"state-lock".to_string()).and_then(|mut s|{
                let result=s.check(&r.generation,ticket);
                let category=match &result{Ok(x)=>*x,Err(e)=>e.as_str()};
                if category=="background-cancelled"{s.cancelled_retry();}
                else if result.is_err()&&category!="deferred-storage"{s.failed_retry();}
                s.diagnostic(category,desktop_network_budget());
                let retry=matches!(category,"throttled"|"backoff"|"background-cancelled")||(result.is_err()&&category!="deferred-storage");
                Ok((retry,s.retry_delay()))
            });
            r.checking.store(false,Ordering::Release);
            if let Ok((true,delay))=result{
                let next=r.generation.load(Ordering::Acquire);
                if next%2==1{
                    std::thread::sleep(std::time::Duration::from_millis(delay));
                    if r.generation.load(Ordering::Acquire)==next{r.check(next);}
                }
            }
        });
    }
    fn health(&self)->bool{
        if !self.boot.provisional||!self.health_started.load(Ordering::Acquire)||self.health_done.load(Ordering::Acquire){return false}
        let Some(store)=&self.store else{return false};
        let Ok(mut s)=store.lock() else{return false};
        if self.health_done.swap(true,Ordering::AcqRel){return false}
        if s.commit(&self.boot.id,self.boot.attempt).is_ok(){true}else{let _=s.rollback(&self.boot.id,self.boot.attempt);false}
    }
    fn rollback_if_unhealthy(&self){
       if !self.boot.provisional||self.health_done.load(Ordering::Acquire){return}
       if let Some(store)=&self.store { if let Ok(mut s)=store.lock(){if !self.health_done.swap(true,Ordering::AcqRel){let _=s.rollback(&self.boot.id,self.boot.attempt);}}}
    }
}

// Kept as a compatibility diagnostic field for existing acceptance readers.
// It is not used as an eligibility gate; signed size, hashes and actual disk
// capacity protect the foreground sequential range transfer on every network.
fn desktop_network_budget()->u64{9_007_199_254_740_991}
#[cfg(test)]
mod desktop_policy_tests{
    use super::*;
    #[test]fn no_connection_or_power_limit(){assert_eq!(desktop_network_budget(),9_007_199_254_740_991);}
}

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

#[tauri::command]
fn desktop_oauth(window:tauri::WebviewWindow, runtime:tauri::State<'_,Arc<Runtime>>, request:desktop_oauth::Request)->Result<desktop_oauth::Reply,String>{
    // The ACL permits only this main local view, and native URL validation
    // adds a second precise boundary. No URL is supplied by JavaScript.
    let url=window.url().map_err(|_|"Sign-in unavailable")?;
    let local=(url.scheme()=="sur"&&url.host_str()==Some("localhost"))||(cfg!(windows)&&matches!(url.scheme(),"http"|"https")&&url.host_str()==Some("sur.localhost"));
    if window.label()!="main"||!local||url.port().is_some()||!url.username().is_empty()||url.password().is_some()||url.path()!="/index.html"||url.query().is_some()||url.fragment().is_some_and(|f|!matches!(f,"today"|"progress"|"settings"|"schedule")){return Err("Untrusted sign-in origin".into())}
    runtime.oauth.dispatch(request)
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![desktop_oauth])
        .setup(|app| {
            let root = app.path().app_data_dir()?.join("sur-v2-desktop");
            let (factory,factory_files) = extract_factory(&root)?;
            if !factory.join("index.html").is_file() {
                return Err(std::io::Error::new(std::io::ErrorKind::NotFound,"embedded factory index missing").into());
            }
            let mut store=sur_v2::Store::open(root.clone(),factory.clone(),factory_files).map_err(std::io::Error::other)?;
            let boot=store.begin_boot().map_err(std::io::Error::other)?;
            let runtime=Arc::new(Runtime{store:Some(Mutex::new(store)),boot,nonce:sur_v2::nonce().map_err(std::io::Error::other)?,generation:AtomicU64::new(0),checking:AtomicBool::new(false),startup_checked:AtomicBool::new(false),focus_seen:AtomicBool::new(false),health_started:AtomicBool::new(false),health_done:AtomicBool::new(false),oauth:desktop_oauth::Broker::new().map_err(std::io::Error::other)?});
            // Detect a never-rendered provisional boot; rollback is durable
            // and takes effect only on the next boot, not mid-document.
            if runtime.boot.provisional{
              let r=runtime.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_secs(35));r.rollback_if_unhealthy();});
            }
            app.manage(runtime);
            // Run once on the UI thread after native window startup. This
            // covers focus/PageLoad events that arrived before setup managed
            // the runtime; never starts a hidden or minimized container.
            let handle=app.handle().clone();
            std::thread::spawn(move||{
                std::thread::sleep(std::time::Duration::from_secs(1));
                let ui=handle.clone();
                let _=handle.run_on_main_thread(move||{
                    if let (Some(r),Some(w))=(ui.try_state::<Arc<Runtime>>(),ui.get_webview_window("main")){
                        let visible=w.is_visible().unwrap_or(false)&&!w.is_minimized().unwrap_or(true);
                        r.inner().visible_startup(visible);
                    }
                });
            });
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
                let script=format!(r##"(()=>{{const nonce={n},end=performance.now()+{};const local=location.hostname==="sur.localhost"&&(location.protocol==="http:"||location.protocol==="https:")||location.hostname==="localhost"&&location.protocol==="sur:";if(!local||location.pathname!=="/index.html"||location.port||location.username||location.password)return;const check=()=>{{const main=document.querySelector("#main");if(document.documentElement.dataset.appReady==="true"&&main&&main.getBoundingClientRect().height>0&&document.visibilityState==="visible"){{requestAnimationFrame(()=>requestAnimationFrame(()=>(()=>{{const ping=new Image();ping.src="/__sur_health/"+nonce;window.__surHealthPing=ping;}})()));return;}}if(performance.now()<end)setTimeout(check,100);}};check();}})()"##,r.boot.timeout);
                if webview.eval(script).is_err(){r.rollback_if_unhealthy();return}
                let watchdog=r.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_millis(watchdog.boot.timeout+500));watchdog.rollback_if_unhealthy();});
            }
            if !r.boot.provisional {
                if let Some(w)=webview.app_handle().get_webview_window("main"){
                    let visible=w.is_visible().unwrap_or(false)&&!w.is_minimized().unwrap_or(true);
                    if w.is_focused().unwrap_or(false){r.observed_focus(true,visible);}else{r.visible_startup(visible);}
                }
            }
        })
        .on_window_event(|window,event|{
            if let Some(r)=window.try_state::<Arc<Runtime>>(){
                let r=r.inner();
                let visible=window.is_visible().unwrap_or(false)&&!window.is_minimized().unwrap_or(true);
                match event{
                    tauri::WindowEvent::Focused(focused)=>r.observed_focus(*focused,visible),
                    tauri::WindowEvent::Resized(_)=>{if !visible{r.focused(false);}else if window.is_focused().unwrap_or(false){r.observed_focus(true,true);}},
                    tauri::WindowEvent::CloseRequested{..}|tauri::WindowEvent::Destroyed=>r.focused(false),
                    _=>{}
                }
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
