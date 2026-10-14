//! Tails a folder of JSONL logs: watches it, keeps per-file read positions in the store and, at
//! launch, catches up on lines written while the app was closed. A `Format` turns lines into events.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime};

use notify::{RecursiveMode, Watcher};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::events::{emit, SlopEvent};
use crate::STORE_PATH;

/// Fires once the frontend is listening, with where to send the events read while catching up.
pub type Ready = mpsc::Receiver<mpsc::Sender<Vec<SlopEvent>>>;

const SAVE_EVERY: Duration = Duration::from_secs(1);
const POLL_EVERY: Duration = Duration::from_secs(1);

/// One tool's log format.
pub trait Format: Send + 'static {
    /// What the format remembers about a file between lines, saved with its read position.
    type State: Clone + Default + Serialize + DeserializeOwned + Send;
    /// Store key: per-file read positions, so the next launch resumes exactly where this one stopped.
    const CURSORS_KEY: &'static str;
    /// Store key: newest line timestamp counted; files first seen at launch are read from here.
    const SINCE_KEY: &'static str;
    /// A file first seen while running only counts lines newer than `since`, so one moved away and back
    /// isn't counted again. Only for formats that timestamp lines when they're written.
    const NEW_FILES_FROM_SINCE: bool = false;
    /// Also check known files for growth every `POLL_EVERY`, for writers that keep a log open: macOS
    /// reports their appends only when the file is closed.
    const POLL: bool = false;

    fn is_log(path: &Path) -> bool;

    /// State for a file skipped to its end at launch, untouched since `since`.
    fn skipped(&self, _path: &Path) -> Self::State {
        Self::State::default()
    }

    /// Whether events are sent; when not, lines are still read so they don't pile up for later.
    fn enabled(&self, _app: &AppHandle) -> bool {
        true
    }

    /// Adds the events for one line and returns its timestamp if it counts towards `since`.
    /// Lines at or before `cutoff` must not add events. `launched` is set while catching up.
    fn handle_line(
        &self,
        entry: &Value,
        state: &mut Self::State,
        cutoff: Option<&str>,
        launched: Option<&str>,
        events: &mut Vec<SlopEvent>,
    ) -> Option<String>;
}

/// Where a file has been read up to, and the format's state at that point.
#[derive(Clone, Default, Serialize, Deserialize)]
struct Cursor<S> {
    /// Bytes up to the end of the last complete line read.
    offset: u64,
    #[serde(flatten)]
    state: S,
}

#[derive(Default)]
struct FileState<S> {
    cursor: Cursor<S>,
    /// Bytes after the last newline, kept until the line is complete.
    partial: Vec<u8>,
}

struct Tailer<F: Format> {
    app: AppHandle,
    format: F,
    files: HashMap<PathBuf, FileState<F::State>>,
    since: String,
    /// When the frontend became ready; lines written before it were missed by live sources.
    launched: String,
    last_save: Instant,
}

fn now_rfc3339() -> String {
    humantime::format_rfc3339_millis(SystemTime::now()).to_string()
}

/// Tails `root` once it exists and `ready` fires, which the frontend triggers when it is listening.
pub fn start<F: Format>(app: AppHandle, root: PathBuf, format: F, ready: Ready) {
    std::thread::spawn(move || {
        let Ok(reply) = ready.recv() else { return };
        // A folder that appears later has nothing to catch up on yet.
        let reply = if root.is_dir() {
            Some(reply)
        } else {
            let _ = reply.send(Vec::new());
            None
        };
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
        .expect("log watcher");
        watcher.watch(&root, RecursiveMode::Recursive).expect("watch logs");

        let mut tailer = Tailer::load(app, format);
        let caught = tailer.catch_up(&root);
        tailer.save();
        match reply {
            Some(reply) => {
                let _ = reply.send(caught);
            }
            None => caught.into_iter().for_each(|event| emit(&tailer.app, event)),
        }

        let mut last_poll = Instant::now();
        // Read since the last save, so lines read just after one are saved once the second is up.
        let mut unsaved = false;
        loop {
            let read = match rx.recv_timeout(POLL_EVERY) {
                Ok(path) if F::is_log(&path) => {
                    let new = F::NEW_FILES_FROM_SINCE && !tailer.files.contains_key(&path);
                    let cutoff = new.then(|| tailer.since.clone());
                    let events = tailer.read_new(&path, cutoff.as_deref(), false);
                    events.into_iter().for_each(|event| emit(&tailer.app, event));
                    true
                }
                Ok(_) | Err(mpsc::RecvTimeoutError::Timeout) => false,
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
            };
            let polled = F::POLL && last_poll.elapsed() >= POLL_EVERY && {
                last_poll = Instant::now();
                tailer.poll()
            };
            unsaved |= read || polled;
            if unsaved && tailer.last_save.elapsed() >= SAVE_EVERY {
                tailer.save();
                unsaved = false;
            }
        }
    });
}

impl<F: Format> Tailer<F> {
    fn load(app: AppHandle, format: F) -> Self {
        let store = app.store(STORE_PATH).expect("store");
        let cursors: HashMap<PathBuf, Cursor<F::State>> =
            store.get(F::CURSORS_KEY).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
        let files = cursors
            .into_iter()
            .filter(|(path, _)| path.exists())
            .map(|(path, cursor)| (path, FileState { cursor, partial: Vec::new() }))
            .collect();
        let launched = now_rfc3339();
        // First launch: count nothing that happened before install.
        let since = store.get(F::SINCE_KEY).and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| launched.clone());
        Tailer { app, format, files, since, launched, last_save: Instant::now() }
    }

    /// Reads what was written while the app was closed and returns its events.
    fn catch_up(&mut self, root: &Path) -> Vec<SlopEvent> {
        let mut caught = Vec::new();
        let since = humantime::parse_rfc3339_weak(&self.since).unwrap_or(SystemTime::now());
        let cutoff = self.since.clone();
        let mut stack = vec![root.to_path_buf()];
        while let Some(dir) = stack.pop() {
            let Ok(entries) = std::fs::read_dir(&dir) else { continue };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else if !F::is_log(&path) {
                    continue;
                } else if self.files.contains_key(&path) {
                    caught.extend(self.read_new(&path, None, true));
                } else {
                    let meta = entry.metadata().ok();
                    if meta.as_ref().and_then(|m| m.modified().ok()).is_some_and(|m| m >= since) {
                        caught.extend(self.read_new(&path, Some(&cutoff), true));
                    } else {
                        let offset = meta.map(|m| m.len()).unwrap_or(0);
                        let cursor = Cursor { offset, state: self.format.skipped(&path) };
                        self.files.insert(path, FileState { cursor, partial: Vec::new() });
                    }
                }
            }
        }
        caught
    }

    /// Reads every known file that has grown. Returns whether any had.
    fn poll(&mut self) -> bool {
        let grown: Vec<PathBuf> = self
            .files
            .iter()
            .filter(|(path, f)| std::fs::metadata(path).is_ok_and(|m| m.len() > f.cursor.offset + f.partial.len() as u64))
            .map(|(path, _)| path.clone())
            .collect();
        for path in &grown {
            let events = self.read_new(path, None, false);
            events.into_iter().for_each(|event| emit(&self.app, event));
        }
        !grown.is_empty()
    }

    fn save(&mut self) {
        self.last_save = Instant::now();
        let Ok(store) = self.app.store(STORE_PATH) else { return };
        let cursors: HashMap<&PathBuf, &Cursor<F::State>> = self.files.iter().map(|(p, f)| (p, &f.cursor)).collect();
        if let Ok(value) = serde_json::to_value(cursors) {
            store.set(F::CURSORS_KEY, value);
        }
        store.set(F::SINCE_KEY, self.since.clone());
    }

    /// Returns the events for complete lines appended since the last read. Lines at or before `cutoff` are skipped.
    fn read_new(&mut self, path: &Path, cutoff: Option<&str>, catching_up: bool) -> Vec<SlopEvent> {
        let Ok(mut file) = File::open(path) else {
            // Moved or deleted.
            self.files.remove(path);
            return Vec::new();
        };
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
            return Vec::new();
        }
        let mut data = std::mem::take(&mut state.partial);
        if file.read_to_end(&mut data).is_err() {
            return Vec::new();
        }
        let Some(last_newline) = data.iter().rposition(|&b| b == b'\n') else {
            state.partial = data;
            return Vec::new();
        };
        let mut cursor = std::mem::take(&mut state.cursor);
        cursor.offset += last_newline as u64 + 1;
        state.partial = data[last_newline + 1..].to_vec();

        let mut newest: Option<String> = None;
        let mut events = Vec::new();
        let launched = catching_up.then_some(self.launched.as_str());
        for line in data[..last_newline].split(|&b| b == b'\n').filter(|l| !l.is_empty()) {
            let Ok(entry) = serde_json::from_slice::<Value>(line) else { continue };
            if let Some(ts) = self.format.handle_line(&entry, &mut cursor.state, cutoff.as_deref(), launched, &mut events) {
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
        if events.is_empty() || self.format.enabled(&self.app) {
            events
        } else {
            Vec::new()
        }
    }
}
