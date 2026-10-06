//! Detects and installs the Claude Code plugin that feeds the live endpoint.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

use crate::live::PluginSessions;
use crate::STORE_PATH;

const PLUGIN_ID: &str = "slop-chef@slop-chef";
const DECLINED_KEY: &str = "pluginDeclined";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginStatus {
    installed: bool,
    declined: bool,
    /// The plugin has sent events since the app started.
    live: bool,
}

fn installed(app: &AppHandle) -> bool {
    crate::claude_dir(app)
        .and_then(|dir| std::fs::read_to_string(dir.join("settings.json")).ok())
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .is_some_and(|settings| settings["enabledPlugins"][PLUGIN_ID] == true)
}

#[tauri::command]
pub fn plugin_status(app: AppHandle) -> PluginStatus {
    let declined = app.store(STORE_PATH).ok().and_then(|s| s.get(DECLINED_KEY)).is_some_and(|v| v == true);
    PluginStatus { installed: installed(&app), declined, live: app.state::<PluginSessions>().any() }
}

#[tauri::command]
pub fn decline_plugin(app: AppHandle) {
    if let Ok(store) = app.store(STORE_PATH) {
        store.set(DECLINED_KEY, true);
    }
}

/// Where the installed plugin is read from: a stable copy of the bundled one, as its own marketplace.
fn plugin_copy(app: &AppHandle) -> Result<PathBuf, String> {
    let bundled = app.path().resource_dir().map_err(|e| e.to_string())?.join("plugin");
    let target = app.path().app_data_dir().map_err(|e| e.to_string())?.join("plugin");
    let _ = std::fs::remove_dir_all(&target);
    copy_dir(&bundled, &target).map_err(|e| format!("copying plugin: {e}"))?;
    Ok(target)
}

/// Claude Code reads a folder marketplace's plugin straight from the folder, so refreshing the copy
/// at launch updates an installed plugin (open sessions pick it up on `/reload-plugins`).
pub fn refresh_installed(app: &AppHandle) {
    if installed(app) {
        let _ = plugin_copy(app);
    }
}

#[tauri::command]
pub async fn install_plugin(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let marketplace = plugin_copy(&app)?.to_string_lossy().to_string();
        // Adding fails harmlessly when the marketplace is already known; only report it if install fails too.
        let added = claude(&app, &["plugin", "marketplace", "add", &marketplace]);
        claude(&app, &["plugin", "install", PLUGIN_ID, "--scope", "user"]).map_err(|e| match added {
            Err(add) => format!("{add}\n{e}"),
            Ok(()) => e,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The `claude` executable from its usual install locations, if it is in one.
fn find_claude(app: &AppHandle) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let mut candidates = vec![home.join(".local").join("bin").join(name), home.join(".claude").join("local").join(name)];
    if !cfg!(windows) {
        candidates.extend(["/opt/homebrew/bin/claude", "/usr/local/bin/claude"].map(PathBuf::from));
    }
    candidates.into_iter().find(|path| path.is_file())
}

/// Runs the `claude` CLI, falling back to the user's shell so their usual PATH applies.
fn claude(app: &AppHandle, args: &[&str]) -> Result<(), String> {
    let mut command = match find_claude(app) {
        Some(path) => {
            let mut command = Command::new(path);
            command.args(args);
            command
        }
        None if cfg!(windows) => {
            let mut command = Command::new("cmd");
            command.arg("/C").arg("claude").args(args);
            command
        }
        None => {
            // An interactive login shell also reads ~/.zshrc, where PATH is often set.
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
            let quoted: Vec<String> = args.iter().map(|a| format!("'{}'", a.replace('\'', r"'\''"))).collect();
            let mut command = Command::new(shell);
            command.arg("-ilc").arg(format!("claude {}", quoted.join(" ")));
            command
        }
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let output = command.output().map_err(|e| format!("running claude: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        Err(format!("claude {} failed: {}{}", args.join(" "), stderr.trim(), stdout.trim()))
    }
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let dest = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &dest)?;
        } else {
            std::fs::copy(entry.path(), dest)?;
        }
    }
    Ok(())
}
