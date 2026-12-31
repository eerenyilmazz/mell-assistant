fn main() {
    // The only command the UI may call; it gets an `allow-take-launch-token` permission.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["take_launch_token"])),
    )
    .expect("tauri build script");
}
