mod codex;
mod cursor;
mod events;
mod live;
mod plugin;
mod tailer;
mod transcripts;
mod tray;

use std::path::PathBuf;
use std::sync::{mpsc, Mutex};

use events::SlopEvent;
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

/// Codex's config folder: `CODEX_HOME` when set, otherwise `~/.codex`.
pub fn codex_dir(app: &AppHandle) -> Option<PathBuf> {
    match std::env::var_os("CODEX_HOME") {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir)),
        _ => app.path().home_dir().ok().map(|home| home.join(".codex")),
    }
}

/// Whether Codex is set up here, so its setting is worth showing.
#[tauri::command]
fn codex_found(app: AppHandle) -> bool {
    codex_dir(&app).is_some_and(|dir| dir.is_dir())
}

/// Fires once, when the frontend first listens for events, for each log source.
struct FrontendReady(Mutex<Vec<mpsc::Sender<mpsc::Sender<Vec<SlopEvent>>>>>);

/// Starts the log sources and returns what they read from while the app was closed.
#[tauri::command]
async fn frontend_ready(ready: tauri::State<'_, FrontendReady>) -> Result<Vec<SlopEvent>, ()> {
    let replies: Vec<_> = ready
        .0
        .lock()
        .unwrap()
        .drain(..)
        .filter_map(|tx| {
            let (reply, caught) = mpsc::channel();
            tx.send(reply).ok().map(|_| caught)
        })
        .collect();
    let caught = tauri::async_runtime::spawn_blocking(move || {
        replies.into_iter().flat_map(|caught| caught.recv().unwrap_or_default()).collect()
    });
    Ok(caught.await.unwrap_or_default())
}

#[tauri::command]
fn settings(app: AppHandle) -> tray::Settings {
    tray::load_settings(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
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
            cursor::cursor_status,
            cursor::set_cursor,
            cursor::decline_cursor,
            frontend_ready,
            codex_found,
            settings,
            tray::set_sources,
            tray::set_panorama,
            tray::set_pinned,
            tray::set_tray_mode,
            tray::open_tip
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
            cursor::refresh_installed(handle);
            live::start(handle.clone());
            let (claude_tx, claude_rx) = mpsc::channel();
            let (codex_tx, codex_rx) = mpsc::channel();
            app.manage(FrontendReady(Mutex::new(vec![claude_tx, codex_tx])));
            transcripts::start(handle.clone(), claude_rx);
            codex::start(handle.clone(), codex_rx);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
