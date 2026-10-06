use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow};
use tauri_plugin_store::StoreExt;

use crate::STORE_PATH;

const SETTINGS_KEY: &str = "settings";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
pub struct Settings {
    pub pinned: bool,
    pub muted: bool,
    /// The wide panorama layout instead of the square one.
    pub panorama: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { pinned: true, muted: false, panorama: false }
    }
}

/// The tray checkboxes the app can also change, kept so the tray stays in step.
struct TrayItems {
    pinned: CheckMenuItem<tauri::Wry>,
    panorama: CheckMenuItem<tauri::Wry>,
}

pub fn load_settings(app: &AppHandle) -> Settings {
    app.store(STORE_PATH)
        .ok()
        .and_then(|s| s.get(SETTINGS_KEY))
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default()
}

fn save_settings(app: &AppHandle, settings: &Settings) {
    if let Ok(store) = app.store(STORE_PATH) {
        store.set(SETTINGS_KEY, serde_json::to_value(settings).unwrap());
    }
    let _ = app.emit("settings", settings.clone());
}

pub fn apply(window: &WebviewWindow, settings: &Settings) {
    let _ = window.set_always_on_top(settings.pinned);
}

/// Changes the layout from the app, keeping the tray in step.
#[tauri::command]
pub fn set_panorama(app: AppHandle, panorama: bool) {
    let settings = Settings { panorama, ..load_settings(&app) };
    let _ = app.state::<TrayItems>().panorama.set_checked(panorama);
    save_settings(&app, &settings);
}

/// Pins or unpins the window from the app's title bar, keeping the tray in step.
#[tauri::command]
pub fn set_pinned(app: AppHandle, window: WebviewWindow, pinned: bool) {
    let settings = Settings { pinned, ..load_settings(&app) };
    let _ = app.state::<TrayItems>().pinned.set_checked(pinned);
    apply(&window, &settings);
    save_settings(&app, &settings);
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let settings = load_settings(app);
    let pinned = CheckMenuItem::with_id(app, "pinned", "Pin on top", true, settings.pinned, None::<&str>)?;
    let muted = CheckMenuItem::with_id(app, "muted", "Mute", true, settings.muted, None::<&str>)?;
    let panorama = CheckMenuItem::with_id(app, "panorama", "Panorama view", true, settings.panorama, None::<&str>)?;
    app.manage(TrayItems { pinned: pinned.clone(), panorama: panorama.clone() });
    let recentre = MenuItem::with_id(app, "recentre", "Bring chef back", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&pinned, &panorama, &muted, &separator, &recentre, &quit])?;

    // macOS tints a monochrome template to suit the menu bar; other platforms show the app icon.
    #[cfg(target_os = "macos")]
    let tray = TrayIconBuilder::with_id("main").icon(tauri::include_image!("icons/tray.png")).icon_as_template(true);
    #[cfg(not(target_os = "macos"))]
    let tray = TrayIconBuilder::with_id("main").icon(app.default_window_icon().unwrap().clone());
    tray.tooltip("Slop Chef")
        .menu(&menu)
        .on_menu_event(move |app, event| {
            let Some(window) = app.get_webview_window("main") else { return };
            match event.id.as_ref() {
                "quit" => app.exit(0),
                "recentre" => {
                    // Also undoes a hide (title bar) or minimise, which leave no other way back.
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.center();
                    let _ = window.set_focus();
                }
                _ => {
                    let settings = Settings {
                        pinned: pinned.is_checked().unwrap_or(true),
                        muted: muted.is_checked().unwrap_or(false),
                        panorama: panorama.is_checked().unwrap_or(false),
                    };
                    apply(&window, &settings);
                    save_settings(app, &settings);
                }
            }
        })
        .build(app)?;
    Ok(())
}

/// Moves the window back on screen if a restored position left it outside every monitor.
pub fn ensure_visible(window: &WebviewWindow) {
    let (Ok(pos), Ok(monitors)) = (window.outer_position(), window.available_monitors()) else { return };
    let on_screen = monitors.iter().any(|m| {
        let PhysicalPosition { x, y } = *m.position();
        let size = m.size();
        pos.x >= x && pos.y >= y && pos.x < x + size.width as i32 && pos.y < y + size.height as i32
    });
    if !on_screen {
        let _ = window.center();
    }
}
