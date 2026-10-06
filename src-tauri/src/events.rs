use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Transcript,
    Plugin,
}

/// Activity from a Claude session, forwarded to the frontend as the `slop` event.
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
    /// The model started a tool call.
    Tool {
        session: String,
        agent: Option<String>,
        name: String,
        source: Source,
    },
}

pub fn emit(app: &AppHandle, event: SlopEvent) {
    let _ = app.emit("slop", event);
}
