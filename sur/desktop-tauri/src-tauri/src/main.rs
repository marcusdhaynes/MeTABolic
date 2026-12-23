#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// Thin container: sur:// protocol serves signed slot, else bundled resources;
// /news/* is NOT intercepted from bundle — bundle fetches live https news URL
// (builder rewrites news base for containers, see CONTRACT.md). UNCOMPILED here;
// Tauri 2 protocol API to be confirmed at first CI compile.
// The protocol updater module remains in source for separate qualification;
// factory-only native launch must not activate its unfinished desktop health path.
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

use tauri::Manager;
use std::path::{Path, PathBuf};

// Native factory qualification is deliberately fail-closed. The existing
// desktop updater has no verified health acknowledgement implementation and
// formerly reread an unbooted provisional slot per request. Do not stage or
// activate remote payloads until a boot-bound, origin-scoped health protocol
// passes separately. No user state is rewritten by this factory-only sibling.
struct FactoryAssets(PathBuf);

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
        .header("X-Content-Type-Options","nosniff").body(data).unwrap()
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let root = app.path().app_data_dir()?.join("sur");
            let factory = extract_factory(&root);
            if !factory.join("index.html").is_file() {
                return Err(std::io::Error::new(std::io::ErrorKind::NotFound,"embedded factory index missing").into());
            }
            app.manage(FactoryAssets(factory));
            Ok(())
        })
        .register_uri_scheme_protocol("sur", |ctx, req| {
            if req.method() != tauri::http::Method::GET || !accepted_origin(req.uri()) {
                return response(403,"text/plain",Vec::new());
            }
            let Some(path) = safe_asset_path(req.uri().path()) else {
                return response(403,"text/plain",Vec::new());
            };
            let Some(factory) = ctx.app_handle().try_state::<FactoryAssets>() else {
                return response(503,"text/plain",b"Local factory is not ready".to_vec());
            };
            match read_asset(&factory.inner().0, &path) {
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
