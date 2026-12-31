fn main() {
    // The commands the UI may call, each with an `allow-<name>` permission (capabilities/).
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "take_launch_token",
            "update_check",
            "update_install",
        ]),
    ))
    .expect("tauri build script");
}
