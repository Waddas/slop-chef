//! Live event source: the Claude Code plugin POSTs streamed output here as it is generated, and Cursor's
//! hooks POST each agent event (see `cursor.rs`).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use serde::Deserialize;
use tauri::{AppHandle, Manager};

use crate::cursor::Conversations;
use crate::events::{command_line, emit, SlopEvent, Source};

/// Must match `ENDPOINT` in `plugin/hooks/register.ts`.
pub const PORT: u16 = 47823;
/// Rough characters per token, used until the step's real usage arrives.
const CHARS_PER_TOKEN: u64 = 4;
const MAX_BODY: usize = 64 * 1024;
/// Cursor's hooks send whole tool outputs.
const CURSOR_MAX_BODY: usize = 4 * 1024 * 1024;
const MAX_ID: usize = 128;
/// Steps are forgotten this long after their last batch; finished ones are kept until then so
/// late batches are ignored.
const STEP_TTL: Duration = Duration::from_secs(10 * 60);
/// Sessions stop counting as plugin-covered after this long without a batch.
const SESSION_TTL: Duration = Duration::from_secs(24 * 60 * 60);

/// Sessions the plugin reports; the transcript tailer ignores them to avoid counting twice.
#[derive(Default)]
pub struct PluginSessions(Mutex<HashMap<String, Instant>>);

impl PluginSessions {
    pub fn contains(&self, session: &str) -> bool {
        self.0.lock().unwrap().contains_key(session)
    }

    pub fn any(&self) -> bool {
        !self.0.lock().unwrap().is_empty()
    }

    fn touch(&self, session: &str) {
        let mut sessions = self.0.lock().unwrap();
        sessions.retain(|_, seen| seen.elapsed() < SESSION_TTL);
        sessions.insert(session.to_string(), Instant::now());
    }
}

#[derive(Deserialize)]
struct Batch {
    session: String,
    step: String,
    agent: Option<String>,
    events: Vec<Event>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Event {
    Chars { count: u64 },
    Tool { name: String, command: Option<String> },
    #[serde(rename_all = "camelCase")]
    Stop { output_tokens: u64 },
}

struct Step {
    chars: u64,
    /// Tokens already emitted for this step.
    emitted: u64,
    finished: bool,
    seen: Instant,
}

#[derive(Clone)]
struct Live {
    app: AppHandle,
    steps: Arc<Mutex<HashMap<String, Step>>>,
    cursor: Arc<Mutex<Conversations>>,
}

pub fn start(app: AppHandle) {
    app.manage(PluginSessions::default());
    let live = Live { app, steps: Arc::default(), cursor: Arc::default() };
    tauri::async_runtime::spawn(async move {
        let router = Router::new()
            .route("/events", post(receive))
            .layer(DefaultBodyLimit::max(MAX_BODY))
            .route("/cursor", post(receive_cursor).layer(DefaultBodyLimit::max(CURSOR_MAX_BODY)))
            .with_state(live);
        match tokio::net::TcpListener::bind(("127.0.0.1", PORT)).await {
            Ok(listener) => {
                let _ = axum::serve(listener, router).await;
            }
            Err(err) => eprintln!("live plugin endpoint unavailable on port {PORT}: {err}"),
        }
    });
}

/// Only requests addressed to this endpoint by IP or `localhost`, which a DNS-rebinding page cannot forge.
fn local_host(headers: &HeaderMap) -> bool {
    let host = headers.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or_default();
    host == format!("127.0.0.1:{PORT}") || host == format!("localhost:{PORT}")
}

async fn receive(State(live): State<Live>, headers: HeaderMap, Json(batch): Json<Batch>) -> StatusCode {
    let agent_too_long = batch.agent.as_ref().is_some_and(|a| a.len() > MAX_ID);
    if !local_host(&headers) || batch.session.len() > MAX_ID || batch.step.len() > MAX_ID || agent_too_long {
        return StatusCode::BAD_REQUEST;
    }
    live.app.state::<PluginSessions>().touch(&batch.session);

    let mut tokens = 0;
    let mut tools = Vec::new();
    {
        let mut steps = live.steps.lock().unwrap();
        steps.retain(|_, step| step.seen.elapsed() < STEP_TTL);
        let step = steps
            .entry(format!("{}\n{}", batch.session, batch.step))
            .or_insert(Step { chars: 0, emitted: 0, finished: false, seen: Instant::now() });
        step.seen = Instant::now();
        for event in batch.events {
            match event {
                Event::Tool { name, command } => tools.push((name, command)),
                _ if step.finished => {}
                Event::Chars { count } => {
                    step.chars = step.chars.saturating_add(count);
                    let estimate = step.chars / CHARS_PER_TOKEN;
                    tokens += estimate.saturating_sub(step.emitted);
                    step.emitted = step.emitted.max(estimate);
                }
                Event::Stop { output_tokens } => {
                    tokens += output_tokens.saturating_sub(step.emitted);
                    step.emitted = step.emitted.max(output_tokens);
                    step.finished = true;
                }
            }
        }
    }

    // Turned off: still tracked, so the transcript tailer keeps skipping these sessions.
    if !crate::tray::load_settings(&live.app).claude {
        return StatusCode::NO_CONTENT;
    }
    for (name, command) in tools {
        let tool = SlopEvent::Tool {
            session: batch.session.clone(),
            agent: batch.agent.clone(),
            name,
            command: command.as_deref().map(command_line),
            source: Source::Plugin,
        };
        emit(&live.app, tool);
    }
    if tokens > 0 {
        emit(&live.app, SlopEvent::Tokens { session: batch.session, agent: batch.agent, tokens, source: Source::Plugin });
    }
    StatusCode::NO_CONTENT
}

/// One Cursor hook event: the JSON Cursor gave the hook on stdin, piped here by `curl`.
async fn receive_cursor(State(live): State<Live>, headers: HeaderMap, body: Bytes) -> StatusCode {
    // The raw body needs no JSON content type, so a web page could post it without a CORS preflight; browsers
    // always send `Origin` on such requests, and curl never does.
    if !local_host(&headers) || headers.contains_key(header::ORIGIN) {
        return StatusCode::BAD_REQUEST;
    }
    let Ok(payload) = serde_json::from_slice::<serde_json::Value>(&body) else { return StatusCode::BAD_REQUEST };
    let events = live.cursor.lock().unwrap().events(&payload, Instant::now());
    for event in events {
        emit(&live.app, event);
    }
    StatusCode::NO_CONTENT
}
