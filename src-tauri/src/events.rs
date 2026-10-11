use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Transcript,
    Plugin,
    Codex,
    Cursor,
}

/// Activity from a Claude Code, Codex or Cursor session, forwarded to the frontend as the `slop` event.
/// `agent` is set when the activity comes from one of the session's subagents.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SlopEvent {
    /// Output tokens produced by a session.
    Tokens {
        session: String,
        agent: Option<String>,
        tokens: u64,
        source: Source,
    },
    /// The model started a tool call. `command` is the first line of a shell command.
    Tool {
        session: String,
        agent: Option<String>,
        name: String,
        command: Option<String>,
        source: Source,
    },
}

/// The part of a shell command the frontend sorts into an ingredient: its first line, at most 200 characters.
pub fn command_line(command: &str) -> String {
    command.lines().next().unwrap_or_default().chars().take(200).collect()
}

pub fn emit(app: &AppHandle, event: SlopEvent) {
    let _ = app.emit("slop", event);
}
