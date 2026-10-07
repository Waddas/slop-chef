//! Fallback event source: tails Claude Code's JSONL transcripts in `<claude dir>/projects`.
//!
//! Main transcripts get each message's lines when it finishes, every line carrying the final
//! `usage`. Subagent transcripts get one line per finished block, usually with the usage from the
//! start of the message, so tokens are counted as the larger of `output_tokens` and an estimate
//! from the message's characters.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime};

use notify::{RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

use crate::events::{command_line, emit, SlopEvent, Source};
use crate::live::PluginSessions;
use crate::STORE_PATH;

/// Store key: per-file read positions, so the next launch resumes exactly where this one stopped.
const CURSORS_KEY: &str = "transcriptCursors";
/// Store key: newest line timestamp counted; files first seen at launch are read from here.
const SINCE_KEY: &str = "transcriptsSince";
const CHARS_PER_TOKEN: u64 = 4;
const SAVE_EVERY: Duration = Duration::from_secs(1);

/// Where a file has been read up to, and the message being counted at that point.
#[derive(Clone, Default, Serialize, Deserialize)]
struct Cursor {
    /// Bytes up to the end of the last complete line read.
    offset: u64,
    message: Option<String>,
    /// Characters of the current message seen so far, for the estimate.
    chars: u64,
    /// Tokens already emitted for the current message.
    counted: u64,
}

#[derive(Default)]
struct FileState {
    cursor: Cursor,
    /// Bytes after the last newline, kept until the line is complete.
    partial: Vec<u8>,
}

struct Tailer {
    app: AppHandle,
    files: HashMap<PathBuf, FileState>,
    since: String,
    /// Lines written before launch were missed by the plugin, so catch-up counts them for every session.
    launched: String,
    last_save: Instant,
}

/// Starts tailing once `ready` fires, which the frontend triggers when it is listening for events.
pub fn start(app: AppHandle, ready: mpsc::Receiver<()>) {
    std::thread::spawn(move || {
        let Some(root) = crate::claude_dir(&app).map(|dir| dir.join("projects")) else { return };
        while !root.is_dir() {
            std::thread::sleep(Duration::from_secs(10));
        }

        // Watch before catching up so nothing written in between is missed.
        let (tx, rx) = mpsc::channel::<PathBuf>();
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(event) = res {
                for path in event.paths {
                    let _ = tx.send(path);
                }
            }
        })
        .expect("transcript watcher");
        watcher.watch(&root, RecursiveMode::Recursive).expect("watch transcripts");

        if ready.recv().is_err() {
            return;
        }
        let mut tailer = Tailer::load(app);
        tailer.catch_up(&root);
        tailer.save();

        for path in rx {
            if is_transcript(&path) {
                tailer.read_new(&path, None, false);
                if tailer.last_save.elapsed() >= SAVE_EVERY {
                    tailer.save();
                }
            }
        }
    });
}

fn is_transcript(path: &Path) -> bool {
    path.extension().is_some_and(|ext| ext == "jsonl")
}

fn now_rfc3339() -> String {
    humantime::format_rfc3339_millis(SystemTime::now()).to_string()
}

impl Tailer {
    fn load(app: AppHandle) -> Self {
        let store = app.store(STORE_PATH).expect("store");
        let cursors: HashMap<PathBuf, Cursor> =
            store.get(CURSORS_KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
        let since = store.get(SINCE_KEY).and_then(|v| v.as_str().map(String::from));
        let launched = now_rfc3339();
        let files = cursors
            .into_iter()
            .filter(|(path, _)| path.exists())
            .map(|(path, cursor)| (path, FileState { cursor, partial: Vec::new() }))
            .collect();
        // First launch: count nothing that happened before install.
        let since = since.unwrap_or_else(|| launched.clone());
        Tailer { app, files, since, launched, last_save: Instant::now() }
    }

    /// Reads what was written while the app was closed.
    fn catch_up(&mut self, root: &Path) {
        let since = humantime::parse_rfc3339_weak(&self.since).unwrap_or(SystemTime::now());
        let cutoff = self.since.clone();
        let mut stack = vec![root.to_path_buf()];
        while let Some(dir) = stack.pop() {
            let Ok(entries) = std::fs::read_dir(&dir) else { continue };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else if !is_transcript(&path) {
                    continue;
                } else if self.files.contains_key(&path) {
                    self.read_new(&path, None, true);
                } else {
                    let meta = entry.metadata().ok();
                    if meta.as_ref().and_then(|m| m.modified().ok()).is_some_and(|m| m >= since) {
                        self.read_new(&path, Some(&cutoff), true);
                    } else {
                        let offset = meta.map(|m| m.len()).unwrap_or(0);
                        let cursor = Cursor { offset, ..Default::default() };
                        self.files.insert(path, FileState { cursor, partial: Vec::new() });
                    }
                }
            }
        }
    }

    fn save(&mut self) {
        self.last_save = Instant::now();
        let Ok(store) = self.app.store(STORE_PATH) else { return };
        let cursors: HashMap<&PathBuf, &Cursor> = self.files.iter().map(|(p, f)| (p, &f.cursor)).collect();
        if let Ok(value) = serde_json::to_value(cursors) {
            store.set(CURSORS_KEY, value);
        }
        store.set(SINCE_KEY, self.since.clone());
    }

    /// Counts complete lines appended since the last read. Lines at or before `cutoff` are skipped.
    fn read_new(&mut self, path: &Path, cutoff: Option<&str>, catching_up: bool) {
        let Ok(mut file) = File::open(path) else { return };
        let len = file.metadata().map(|m| m.len()).unwrap_or(0);
        let since = self.since.clone();
        let state = self.files.entry(path.to_path_buf()).or_default();
        let mut cutoff = cutoff.map(String::from);
        if len < state.cursor.offset + state.partial.len() as u64 {
            // Truncated or rewritten: start over, but only count lines newer than anything counted.
            *state = FileState::default();
            cutoff = Some(since);
        }
        if file.seek(SeekFrom::Start(state.cursor.offset + state.partial.len() as u64)).is_err() {
            return;
        }
        let mut data = std::mem::take(&mut state.partial);
        if file.read_to_end(&mut data).is_err() {
            return;
        }
        let Some(last_newline) = data.iter().rposition(|&b| b == b'\n') else {
            state.partial = data;
            return;
        };
        let mut cursor = std::mem::take(&mut state.cursor);
        cursor.offset += last_newline as u64 + 1;
        state.partial = data[last_newline + 1..].to_vec();

        let mut newest: Option<String> = None;
        for line in data[..last_newline].split(|&b| b == b'\n').filter(|l| !l.is_empty()) {
            let Ok(entry) = serde_json::from_slice::<Value>(line) else { continue };
            if let Some(ts) = self.handle_line(&entry, &mut cursor, cutoff.as_deref(), catching_up) {
                newest = newest.max(Some(ts));
            }
        }
        if let Some(state) = self.files.get_mut(path) {
            state.cursor = cursor;
        }
        if let Some(ts) = newest {
            if ts > self.since {
                self.since = ts;
            }
        }
    }

    /// Emits events for one transcript line and returns its timestamp if it was an assistant line.
    fn handle_line(&self, entry: &Value, cursor: &mut Cursor, cutoff: Option<&str>, catching_up: bool) -> Option<String> {
        if entry["type"] != "assistant" {
            return None;
        }
        let timestamp = entry["timestamp"].as_str()?;
        if cutoff.is_some_and(|c| timestamp <= c) {
            return None;
        }
        let session = entry["sessionId"].as_str()?.to_string();
        let written_before_launch = catching_up && timestamp < self.launched.as_str();
        if !written_before_launch && self.app.state::<PluginSessions>().contains(&session) {
            return Some(timestamp.to_string());
        }
        let agent = entry["agentId"].as_str().map(String::from);
        let msg = &entry["message"];
        let id = msg["id"].as_str()?;
        if cursor.message.as_deref() != Some(id) {
            *cursor = Cursor { offset: cursor.offset, message: Some(id.to_string()), ..Default::default() };
        }

        let blocks = msg["content"].as_array().map(Vec::as_slice).unwrap_or_default();
        for block in blocks {
            cursor.chars += match block["type"].as_str() {
                Some("text") => block["text"].as_str().map_or(0, str::len),
                Some("thinking") => block["thinking"].as_str().map_or(0, str::len),
                Some("tool_use") => block["input"].to_string().len(),
                _ => 0,
            } as u64;
        }
        let output = msg["usage"]["output_tokens"].as_u64().unwrap_or(0);
        let total = output.max(cursor.chars / CHARS_PER_TOKEN);
        if total > cursor.counted {
            let tokens = total - cursor.counted;
            cursor.counted = total;
            emit(
                &self.app,
                SlopEvent::Tokens { session: session.clone(), agent: agent.clone(), tokens, source: Source::Transcript },
            );
        }

        for block in blocks {
            if block["type"] == "tool_use" {
                if let Some(name) = block["name"].as_str() {
                    emit(
                        &self.app,
                        SlopEvent::Tool {
                            session: session.clone(),
                            agent: agent.clone(),
                            name: name.to_string(),
                            command: block["input"]["command"].as_str().map(command_line),
                            source: Source::Transcript,
                        },
                    );
                }
            }
        }
        Some(timestamp.to_string())
    }
}
