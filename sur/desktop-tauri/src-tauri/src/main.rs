#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// Thin container: sur:// protocol serves signed slot, else bundled resources;
// /news/* is NOT intercepted from bundle — bundle fetches live https news URL
// (builder rewrites news base for containers, see CONTRACT.md). UNCOMPILED here;
// Tauri 2 protocol API to be confirmed at first CI compile.
mod sur;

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

use std::sync::Mutex;
use tauri::Manager;
fn main() {
  tauri::Builder::default()
    .setup(|app| {
      let root = app.path().app_data_dir()?.join("sur");
            let factory = extract_factory(&root);
      let bundled: serde_json::Value = std::fs::read(
          factory.join("bundled-release.json"))
        .ok().and_then(|d| serde_json::from_slice(&d).ok())
        .unwrap_or(serde_json::json!({"releaseId":"","buildNumber":0}));
      let mut s = sur::Sur::open(root,
        bundled["releaseId"].as_str().unwrap_or(""),
        bundled["buildNumber"].as_u64().unwrap_or(0));
      s.on_boot();
      // Launch-only check on a thread; staged bundle applies next launch.
      std::thread::spawn(move || { let mut s = s; let _ = s.check(); });
      Ok(())
    })
    .register_uri_scheme_protocol("sur", |ctx, req| {
      let path = req.uri().path().trim_start_matches('/');
      let path = if path.is_empty() { "index.html" } else { path };
      let data = ctx.app_handle().path().app_data_dir().ok()
        .and_then(|d| { // newest complete slot, else bundled
          let st: serde_json::Value = std::fs::read(d.join("sur/state.json")).ok()
            .and_then(|x| serde_json::from_slice(&x).ok())?;
          let id = st.get("provisional").and_then(|v| v.as_str())
            .or_else(|| st["current"].as_str())?;
          std::fs::read(d.join("sur/slots").join(id).join(path)).ok() })
        .or_else(|| ctx.app_handle().path().app_data_dir().ok()
          .and_then(|d| std::fs::read(d.join("sur/factory").join(path)).ok()))
        .or_else(|| ctx.app_handle().path().resource_dir().ok()
          .and_then(|d| std::fs::read(d.join("bundled").join(path)).ok()));
      match data {
        Some(d) => tauri::http::Response::builder()
          .header("Content-Type", mime(path)).body(d).unwrap(),
        None => tauri::http::Response::builder().status(404).body(vec![]).unwrap(),
      }
    })
    .run(tauri::generate_context!())
    .expect("metabolic");
}
fn mime(p:&str)->&'static str{ if p.ends_with(".html"){"text/html"}
  else if p.ends_with(".js"){"text/javascript"} else if p.ends_with(".css"){"text/css"}
  else if p.ends_with(".json"){"application/json"} else if p.ends_with(".svg"){"image/svg+xml"}
  else if p.ends_with(".mjs"){"text/javascript"} else if p.ends_with(".wasm"){"application/wasm"} else if p.ends_with(".jpg"){"image/jpeg"} else if p.ends_with(".webp"){"image/webp"} else {"application/octet-stream"} }
// Health: bundle calls window.__TAURI__-free beacon sur://localhost/__health_ok is
// deliberately NOT implemented as GET (spoofable by remote content). CI integration
// step: Tauri command health_ok invoked only from sur:// origin + timeout rollback
// in setup. Flagged in RESULTS as desktop TODO before ship, not faked.
static _UNUSED: Mutex<()> = Mutex::new(());
