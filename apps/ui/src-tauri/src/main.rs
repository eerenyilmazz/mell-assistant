//! Mell desktop shell (PLAN 6.3, P3-09, ADR 0030): one window on the UI the local backend
//! serves, a tray icon, Ctrl+Alt+M to bring Mell forward, and the backend as a child process.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;
mod update;

use std::path::Path;
use std::process::Child;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// The launch token, handed to the UI once.
struct Launch(Mutex<Option<String>>);
struct Backend(Mutex<Option<Child>>);
/// The update the user was shown, kept until they approve or dismiss it.
struct Pending(Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(serde::Serialize)]
struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

/// Checks the signed manifest (ADR 0027). Nothing is downloaded until the user approves.
#[tauri::command]
async fn update_check(
    app: AppHandle,
    pending: tauri::State<'_, Pending>,
) -> Result<Option<UpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    if !update::configured() {
        return Err("Updates are not set up yet: no signing key in this build.".into());
    }
    let url = update::ENDPOINT
        .parse()
        .map_err(|_| "bad update URL".to_string())?;
    let updater = app
        .updater_builder()
        .pubkey(update::PUBKEY.trim())
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?;
    let found = updater.check().await.map_err(|e| e.to_string())?;
    let info = found.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone(),
    });
    *pending.0.lock().map_err(|_| "update lock".to_string())? = found;
    Ok(info)
}

/// Installs the update shown by update_check. The UI calls it only after the user approved and
/// the backend's preflight took the snapshot (POST /api/updates/preflight). The signature is
/// verified by the plugin before anything is replaced.
#[tauri::command]
async fn update_install(app: AppHandle, pending: tauri::State<'_, Pending>) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .map_err(|_| "update lock".to_string())?
        .take()
        .ok_or("No update was checked; check again.")?;
    let appimage = std::env::var_os("APPIMAGE")
        .map(std::path::PathBuf::from)
        .ok_or("Only the AppImage updates itself; install the .deb from the release page.")?;
    update::prepare(&appimage, &update.version)
        .map_err(|e| format!("keeping the previous version failed: {e}"))?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

#[tauri::command]
fn take_launch_token(state: tauri::State<'_, Launch>) -> Option<String> {
    let token = state.0.lock().ok()?.take();
    if token.is_some() {
        eprintln!("mell: launch token handed to the window");
    }
    token
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    // PLAN 15, Phase 3: WebKitGTK on the NVIDIA driver needs this before the first window.
    #[cfg(target_os = "linux")]
    if std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
        // SAFETY: set before any other thread exists.
        unsafe { std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1") };
    }

    let hotkey = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyM);
    let builder = tauri::Builder::default();
    // The updater needs a key; without one it is not loaded and update_check says so.
    let builder = if update::configured() {
        builder.plugin(
            tauri_plugin_updater::Builder::new()
                .pubkey(update::PUBKEY.trim())
                .build(),
        )
    } else {
        builder
    };
    let app = builder
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &hotkey && event.state() == ShortcutState::Pressed {
                        show(app);
                    }
                })
                .build(),
        )
        .manage(Launch(Mutex::new(None)))
        .manage(Backend(Mutex::new(None)))
        .manage(Pending(Mutex::new(None)))
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            take_launch_token,
            update_check,
            update_install
        ])
        .setup(move |app| {
            let resources = app.path().resource_dir().ok();
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(Path::to_path_buf));
            let plan = backend::plan(resources.as_deref(), exe_dir.as_deref());
            let mut backend_up = false;
            if let Some((mut child, rx)) = backend::start(plan) {
                let token = backend::wait(&rx, &mut child, Duration::from_secs(30));
                backend_up = token.is_some();
                *app.state::<Launch>().0.lock().expect("token lock") = token;
                *app.state::<Backend>().0.lock().expect("backend lock") = Some(child);
            }
            // After an update: keep it if the backend came up, otherwise put the previous
            // AppImage back and start that (releases.md section 3).
            match update::decide(update::read_marker(), backend_up) {
                update::After::Nothing => {}
                update::After::Confirm => {
                    if let Some(m) = update::read_marker() {
                        let _ = std::fs::remove_file(&m.previous);
                    }
                    update::clear_marker();
                }
                update::After::RollBack(previous) => {
                    if let Some(appimage) = std::env::var_os("APPIMAGE") {
                        let appimage = std::path::PathBuf::from(appimage);
                        if update::roll_back(&previous, &appimage).is_ok() {
                            update::clear_marker();
                            eprintln!(
                                "mell: the update did not start; the previous version is back"
                            );
                            app.handle().restart();
                        }
                    }
                }
            }

            let url = backend::URL.parse().expect("backend URL");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Mell")
                .inner_size(1100.0, 760.0)
                .min_inner_size(640.0, 480.0)
                .build()?;

            let show_item = MenuItem::with_id(app, "show", "Show Mell", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Mell", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
            let mut tray = TrayIconBuilder::with_id("mell")
                .tooltip("Mell")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show(app),
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Wayland may refuse global shortcuts; Mell still works from the tray and the window.
            if let Err(e) = app.global_shortcut().register(hotkey) {
                eprintln!("mell: Ctrl+Alt+M is not available: {e}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps Mell in the tray; Quit in the tray menu ends it.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("Mell desktop shell");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            let child = app
                .state::<Backend>()
                .0
                .lock()
                .ok()
                .and_then(|mut c| c.take());
            if let Some(mut child) = child {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    });
}
