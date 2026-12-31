fn main(){
    // factory.tar is packed by sur/desktop/build-desktop.sh before
    // `tauri build`; create an empty tar so plain cargo builds compile.
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../factory.tar");
    if !p.exists() { let _ = std::fs::write(&p, vec![0u8; 1024]); }
    println!("cargo:rerun-if-changed={}", p.display());
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&["desktop_oauth"]))).expect("desktop OAuth ACL build")
}
