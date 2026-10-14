use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalPosition, Manager, PhysicalPosition, Rect, WebviewWindow, WindowEvent};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_store::StoreExt;

use crate::STORE_PATH;

const SETTINGS_KEY: &str = "settings";
const TIP_URL: &str = "https://buymeacoffee.com/builtbybrad";
/// Where the window floated when tray mode took over, so leaving tray mode puts it back.
const FLOATING_POSITION_KEY: &str = "floatingPosition";
/// Transparent border around the card for its shadow, in logical pixels; matches `MARGIN` in main.ts.
const MARGIN: f64 = 14.0;
/// Space between the tray icon and the card, in logical pixels.
const GAP: f64 = 4.0;
/// A tray icon click this soon after the window hid on losing focus is the click that took the
/// focus, so it leaves the window closed instead of reopening it.
const REOPEN_GUARD: Duration = Duration::from_millis(300);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
pub struct Settings {
    pub pinned: bool,
    pub muted: bool,
    /// The wide panorama layout instead of the square one.
    pub panorama: bool,
    /// Tray mode: the window shows only from the tray icon, anchored to it, instead of floating.
    pub tray_mode: bool,
    /// Counts Claude Code sessions.
    pub claude: bool,
    /// Counts Codex sessions.
    pub codex: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { pinned: true, muted: false, panorama: false, tray_mode: false, claude: true, codex: true }
    }
}

/// The tray items the settings change, kept so the tray stays in step with the app.
struct TrayItems {
    pinned: CheckMenuItem<tauri::Wry>,
    panorama: CheckMenuItem<tauri::Wry>,
    tray_mode: CheckMenuItem<tauri::Wry>,
    recentre: MenuItem<tauri::Wry>,
}

/// When the window last hid itself on losing focus in tray mode.
struct BlurHidden(Mutex<Option<Instant>>);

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

/// Keeps the window on top when pinned, and always in tray mode.
pub fn apply(window: &WebviewWindow, settings: &Settings) {
    let _ = window.set_always_on_top(settings.pinned || settings.tray_mode);
}

/// Applies changed settings from the app or the tray: window, tray items, store and the app's copy.
fn update(app: &AppHandle, window: &WebviewWindow, settings: Settings) {
    let items = app.state::<TrayItems>();
    let _ = items.pinned.set_checked(settings.pinned);
    let _ = items.panorama.set_checked(settings.panorama);
    let _ = items.tray_mode.set_checked(settings.tray_mode);
    // Tray mode always keeps the window on top and opens it from the icon.
    let _ = items.pinned.set_enabled(!settings.tray_mode);
    let _ = items.recentre.set_enabled(!settings.tray_mode);
    if settings.tray_mode != load_settings(app).tray_mode {
        switch_mode(app, window, settings.tray_mode);
    }
    apply(window, &settings);
    save_settings(app, &settings);
}

/// Into tray mode the window hides until the icon is clicked; out of it, it goes back where it floated.
fn switch_mode(app: &AppHandle, window: &WebviewWindow, tray_mode: bool) {
    let Ok(store) = app.store(STORE_PATH) else { return };
    if tray_mode {
        if let Ok(PhysicalPosition { x, y }) = window.outer_position() {
            store.set(FLOATING_POSITION_KEY, serde_json::json!([x, y]));
        }
        let _ = window.hide();
    } else {
        if let Some([x, y]) = store.get(FLOATING_POSITION_KEY).and_then(|v| serde_json::from_value::<[i32; 2]>(v).ok()) {
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
        ensure_visible(window);
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Changes the layout from the app, keeping the tray in step.
#[tauri::command]
pub fn set_panorama(app: AppHandle, window: WebviewWindow, panorama: bool) {
    update(&app, &window, Settings { panorama, ..load_settings(&app) });
}

/// Pins or unpins the window from the app's title bar, keeping the tray in step.
#[tauri::command]
pub fn set_pinned(app: AppHandle, window: WebviewWindow, pinned: bool) {
    update(&app, &window, Settings { pinned, ..load_settings(&app) });
}

/// Switches between floating and tray mode from the app's settings, keeping the tray in step.
#[tauri::command]
pub fn set_tray_mode(app: AppHandle, window: WebviewWindow, tray_mode: bool) {
    update(&app, &window, Settings { tray_mode, ..load_settings(&app) });
}

/// Turns counting Claude Code or Codex sessions on or off from the app's settings; `None` leaves one as is.
#[tauri::command]
pub fn set_sources(app: AppHandle, window: WebviewWindow, claude: Option<bool>, codex: Option<bool>) {
    let current = load_settings(&app);
    let (claude, codex) = (claude.unwrap_or(current.claude), codex.unwrap_or(current.codex));
    update(&app, &window, Settings { claude, codex, ..current });
}

/// The tray icon's left click: hides the window when it shows, otherwise shows it, in tray mode
/// against the icon.
fn toggle(app: &AppHandle, click: PhysicalPosition<f64>, icon: Rect) {
    let Some(window) = app.get_webview_window("main") else { return };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
        return;
    }
    let just_hid = app.state::<BlurHidden>().0.lock().unwrap().is_some_and(|at| at.elapsed() < REOPEN_GUARD);
    if just_hid {
        return;
    }
    if load_settings(app).tray_mode {
        place_by_icon(&window, click, icon);
    }
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// Puts the card against the tray icon, centred on it: below a menu bar at the top of the screen,
/// above a taskbar at the bottom, kept inside the screen's work area.
///
/// Works in logical pixels: on macOS the tray reports physical pixels at its own screen's scale, while
/// screens are laid out in points, so each screen is tried at its own scale.
fn place_by_icon(window: &WebviewWindow, click: PhysicalPosition<f64>, icon: Rect) {
    let (Ok(monitors), Ok(size), Ok(window_scale)) = (window.available_monitors(), window.outer_size(), window.scale_factor())
    else {
        return;
    };
    let Some((monitor, scale)) = monitors.into_iter().find_map(|m| {
        let scale = m.scale_factor();
        let (x, y) = (click.x / scale, click.y / scale);
        let pos = m.position().to_logical::<f64>(scale);
        let size = m.size().to_logical::<f64>(scale);
        (x >= pos.x && y >= pos.y && x < pos.x + size.width && y < pos.y + size.height).then_some((m, scale))
    }) else {
        return;
    };
    let pos = icon.position.to_logical::<f64>(scale);
    let icon_size = icon.size.to_logical::<f64>(scale);
    let size = size.to_logical::<f64>(window_scale);
    let area = monitor.work_area();
    let (left, top) = (area.position.x as f64 / scale, area.position.y as f64 / scale);
    let (right, bottom) = (left + area.size.width as f64 / scale, top + area.size.height as f64 / scale);
    // The card sits `MARGIN` inside the window, so the window may overhang the work area by that much.
    let x = (pos.x + icon_size.width / 2.0 - size.width / 2.0).min(right - size.width + MARGIN).max(left - MARGIN);
    let y = if pos.y < (top + bottom) / 2.0 {
        pos.y + icon_size.height + GAP - MARGIN
    } else {
        pos.y - GAP - size.height + MARGIN
    };
    let y = y.min(bottom - size.height + MARGIN).max(top - MARGIN);
    let _ = window.set_position(LogicalPosition::new(x, y));
}

/// In tray mode the window hides when it loses focus, like a menu bar popover.
pub fn hide_on_blur(app: &AppHandle, window: &WebviewWindow) {
    app.manage(BlurHidden(Mutex::new(None)));
    let (app, hidden) = (app.clone(), window.clone());
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Focused(false)) && load_settings(&app).tray_mode {
            let _ = hidden.hide();
            *app.state::<BlurHidden>().0.lock().unwrap() = Some(Instant::now());
        }
    });
}

/// Opens the tip page in the default browser.
#[tauri::command]
pub fn open_tip(app: AppHandle) {
    let _ = app.opener().open_url(TIP_URL, None::<&str>);
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let settings = load_settings(app);
    let pinned = CheckMenuItem::with_id(app, "pinned", "Pin on top", true, settings.pinned, None::<&str>)?;
    let muted = CheckMenuItem::with_id(app, "muted", "Mute", true, settings.muted, None::<&str>)?;
    let panorama = CheckMenuItem::with_id(app, "panorama", "Panorama view", true, settings.panorama, None::<&str>)?;
    let tray_mode = CheckMenuItem::with_id(app, "tray_mode", "Tray mode", true, settings.tray_mode, None::<&str>)?;
    let recentre = MenuItem::with_id(app, "recentre", "Bring chef back", !settings.tray_mode, None::<&str>)?;
    let _ = pinned.set_enabled(!settings.tray_mode);
    app.manage(TrayItems {
        pinned: pinned.clone(),
        panorama: panorama.clone(),
        tray_mode: tray_mode.clone(),
        recentre: recentre.clone(),
    });
    let tip = MenuItem::with_id(app, "tip", "Tip the chef…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&tray_mode, &pinned, &panorama, &muted, &separator, &recentre, &tip, &quit])?;

    // macOS tints a monochrome template to suit the menu bar; other platforms show the app icon.
    #[cfg(target_os = "macos")]
    let tray = TrayIconBuilder::with_id("main").icon(tauri::include_image!("icons/tray.png")).icon_as_template(true);
    #[cfg(not(target_os = "macos"))]
    let tray = TrayIconBuilder::with_id("main").icon(app.default_window_icon().unwrap().clone());
    tray.tooltip("Slop Chef")
        .menu(&menu)
        // Left click shows or hides the chef; right click opens the menu.
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                position,
                rect,
                ..
            } = event
            {
                toggle(tray.app_handle(), position, rect);
            }
        })
        .on_menu_event(move |app, event| {
            let Some(window) = app.get_webview_window("main") else { return };
            match event.id.as_ref() {
                "quit" => app.exit(0),
                "tip" => open_tip(app.clone()),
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
                        tray_mode: tray_mode.is_checked().unwrap_or(false),
                        ..load_settings(app)
                    };
                    update(app, &window, settings);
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
