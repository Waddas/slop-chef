mod events;
mod live;
mod plugin;
mod transcripts;
mod tray;

use std::path::PathBuf;
use std::sync::{mpsc, Mutex};

use tauri::{AppHandle, Manager};
use tauri_plugin_window_state::StateFlags;

/// Backend store: settings and transcript cursors. The frontend keeps its game save in `game.json`.
pub const STORE_PATH: &str = "save.json";

/// Claude Code's config folder: `CLAUDE_CONFIG_DIR` when set, otherwise `~/.claude`.
pub fn claude_dir(app: &AppHandle) -> Option<PathBuf> {
    match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir)),
        _ => app.path().home_dir().ok().map(|home| home.join(".claude")),
    }
}

/// Fires once, when the frontend first listens for events.
struct FrontendReady(Mutex<Option<mpsc::Sender<()>>>);

#[tauri::command]
fn frontend_ready(ready: tauri::State<FrontendReady>) {
    if let Some(tx) = ready.0.lock().unwrap().take() {
        let _ = tx.send(());
    }
}

#[tauri::command]
fn settings(app: AppHandle) -> tray::Settings {
    tray::load_settings(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::POSITION | StateFlags::SIZE)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            plugin::plugin_status,
            plugin::install_plugin,
            plugin::decline_plugin,
            frontend_ready,
            settings,
            tray::set_panorama,
            tray::set_pinned,
            tray::set_tray_mode
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle();
            tray::setup(handle)?;
            let window = app.get_webview_window("main").expect("main window");
            let settings = tray::load_settings(handle);
            tray::apply(&window, &settings);
            tray::ensure_visible(&window);
            tray::hide_on_blur(handle, &window);
            // The window starts hidden; tray mode keeps it so until the tray icon is clicked.
            if !settings.tray_mode {
                window.show()?;
            }
            plugin::refresh_installed(handle);
            live::start(handle.clone());
            let (ready_tx, ready_rx) = mpsc::channel();
            app.manage(FrontendReady(Mutex::new(Some(ready_tx))));
            transcripts::start(handle.clone(), ready_rx);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
