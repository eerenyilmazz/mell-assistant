//! Mell desktop shell (PLAN 6.3, P3-09, ADR 0030): one window on the UI the local backend
//! serves, a tray icon, Ctrl+Alt+M to bring Mell forward, and the backend as a child process.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;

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
    let app = tauri::Builder::default()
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
        .invoke_handler(tauri::generate_handler![take_launch_token])
        .setup(move |app| {
            let resources = app.path().resource_dir().ok();
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(Path::to_path_buf));
            let plan = backend::plan(resources.as_deref(), exe_dir.as_deref());
            if let Some((mut child, rx)) = backend::start(plan) {
                let token = backend::wait(&rx, &mut child, Duration::from_secs(30));
                *app.state::<Launch>().0.lock().expect("token lock") = token;
                *app.state::<Backend>().0.lock().expect("backend lock") = Some(child);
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
