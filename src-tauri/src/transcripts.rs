//! Fallback event source: Claude Code's JSONL transcripts in `<claude dir>/projects`.
//!
//! Main transcripts get each message's lines when it finishes, every line carrying the final
//! `usage`. Subagent transcripts get one line per finished block, usually with the usage from the
//! start of the message, so tokens are counted as the larger of `output_tokens` and an estimate
//! from the message's characters.

use std::path::Path;
use std::sync::mpsc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::events::{command_line, SlopEvent, Source};
use crate::live::PluginSessions;
use crate::tailer::{self, Format};

const CHARS_PER_TOKEN: u64 = 4;

/// The message being counted where a file has been read up to.
#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Message {
    message: Option<String>,
    /// Characters of the current message seen so far, for the estimate.
    chars: u64,
    /// Tokens already emitted for the current message.
    counted: u64,
}

struct Claude {
    app: AppHandle,
}

pub fn start(app: AppHandle, ready: mpsc::Receiver<()>) {
    let Some(root) = crate::claude_dir(&app).map(|dir| dir.join("projects")) else { return };
    tailer::start(app.clone(), root, Claude { app }, ready);
}

impl Format for Claude {
    type State = Message;
    const CURSORS_KEY: &'static str = "transcriptCursors";
    const SINCE_KEY: &'static str = "transcriptsSince";

    fn is_log(path: &Path) -> bool {
        path.extension().is_some_and(|ext| ext == "jsonl")
    }

    fn enabled(&self, app: &AppHandle) -> bool {
        crate::tray::load_settings(app).claude
    }

    /// Counts an assistant line and returns its timestamp.
    fn handle_line(
        &self,
        entry: &Value,
        cursor: &mut Message,
        cutoff: Option<&str>,
        launched: Option<&str>,
        events: &mut Vec<SlopEvent>,
    ) -> Option<String> {
        if entry["type"] != "assistant" {
            return None;
        }
        let timestamp = entry["timestamp"].as_str()?;
        if cutoff.is_some_and(|c| timestamp <= c) {
            return None;
        }
        let session = entry["sessionId"].as_str()?.to_string();
        // Lines written before launch were missed by the plugin, so catch-up counts them for every session.
        let written_before_launch = launched.is_some_and(|l| timestamp < l);
        if !written_before_launch && self.app.state::<PluginSessions>().contains(&session) {
            return Some(timestamp.to_string());
        }
        let agent = entry["agentId"].as_str().map(String::from);
        let msg = &entry["message"];
        let id = msg["id"].as_str()?;
        if cursor.message.as_deref() != Some(id) {
            *cursor = Message { message: Some(id.to_string()), ..Default::default() };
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
            events.push(SlopEvent::Tokens { session: session.clone(), agent: agent.clone(), tokens, source: Source::Transcript });
        }

        for block in blocks {
            if block["type"] == "tool_use" {
                if let Some(name) = block["name"].as_str() {
                    events.push(SlopEvent::Tool {
                        session: session.clone(),
                        agent: agent.clone(),
                        name: name.to_string(),
                        command: block["input"]["command"].as_str().map(command_line),
                        source: Source::Transcript,
                    });
                }
            }
        }
        Some(timestamp.to_string())
    }
}
