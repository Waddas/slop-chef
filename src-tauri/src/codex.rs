//! Event source: OpenAI Codex's JSONL session logs in `<codex dir>/sessions/YYYY/MM/DD/rollout-*.jsonl`.
//!
//! Codex appends and flushes each item as it happens. The first line is the thread's `session_meta`.
//! Tokens come from `token_usage_record` (one per model response, Codex 0.153 and later) or, before
//! that, from changes in the running total of `token_count` events. Tool calls are `response_item`s,
//! written when the model finishes one; in code mode (Codex 0.144 and later) the model writes a
//! script instead, whose tool calls each log an `item_completed` event when they finish. A forked thread's file starts with a copy of its parent's
//! history, which is skipped.

use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::sync::mpsc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

use crate::events::{command_line, SlopEvent, Source};
use crate::tailer::{self, Format};

/// The first Codex release that writes `token_usage_record`s.
const RECORDS_SINCE: (u64, u64) = (0, 153);

/// What a file's earlier lines said, for reading the rest.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Thread {
    /// This file's thread, from its first `session_meta`.
    thread: Option<String>,
    /// The root thread, which differs from `thread` for subagents.
    session: Option<String>,
    /// Counting `token_usage_record`s rather than `token_count` totals.
    records: bool,
    /// Running output total of `token_count` events; unknown until one is seen in a file read partway.
    total: Option<u64>,
    /// Reading a fork's copy of its parent's history, which ends at `thread_settings_applied`.
    copying: bool,
    /// Lines with a lower ordinal were inherited from the parent thread.
    inherited_below: Option<u64>,
}

struct Codex;

pub fn start(app: AppHandle, ready: mpsc::Receiver<()>) {
    let Some(root) = crate::codex_dir(&app).map(|dir| dir.join("sessions")) else { return };
    tailer::start(app, root, Codex, ready);
}

impl Format for Codex {
    type State = Thread;
    const CURSORS_KEY: &'static str = "codexCursors";
    const SINCE_KEY: &'static str = "codexSince";
    const NEW_FILES_FROM_SINCE: bool = true;
    // Codex keeps a thread's log open while the thread is loaded.
    const POLL: bool = true;

    fn is_log(path: &Path) -> bool {
        path.extension().is_some_and(|ext| ext == "jsonl")
            && path.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("rollout-"))
    }

    /// Reads the thread's `session_meta`, so a resumed session appended later is still known. A fork's
    /// copy of its parent's history is written all at once when the file is made, so it's long over.
    fn skipped(&self, path: &Path) -> Thread {
        let mut thread = Thread::default();
        let mut line = String::new();
        if File::open(path).and_then(|f| BufReader::new(f).read_line(&mut line)).is_ok() {
            if let Ok(entry) = serde_json::from_str::<Value>(&line) {
                read(&entry, &mut thread, Some("~"), &mut Vec::new());
            }
        }
        thread.total = None;
        thread.copying = false;
        thread
    }

    fn enabled(&self, app: &AppHandle) -> bool {
        crate::tray::load_settings(app).codex
    }

    fn handle_line(
        &self,
        entry: &Value,
        thread: &mut Thread,
        cutoff: Option<&str>,
        _launched: Option<&str>,
        events: &mut Vec<SlopEvent>,
    ) -> Option<String> {
        read(entry, thread, cutoff, events)
    }
}

/// Updates `thread` from one line and adds its events unless it is at or before `cutoff` or copied
/// from a parent thread. Returns the line's timestamp.
fn read(entry: &Value, thread: &mut Thread, cutoff: Option<&str>, events: &mut Vec<SlopEvent>) -> Option<String> {
    let timestamp = entry["timestamp"].as_str()?;
    let payload = &entry["payload"];
    let inherited = thread.inherited_below.zip(entry["ordinal"].as_u64()).is_some_and(|(below, n)| n < below);
    let counts = !cutoff.is_some_and(|c| timestamp <= c) && !inherited;
    match entry["type"].as_str()? {
        "session_meta" if thread.thread.is_none() => {
            let id = payload["id"].as_str()?;
            thread.thread = Some(id.to_string());
            thread.session = Some(payload["session_id"].as_str().unwrap_or(id).to_string());
            thread.records = version(payload["cli_version"].as_str().unwrap_or_default()) >= RECORDS_SINCE;
            thread.inherited_below = payload["subagent_history_start_ordinal"].as_u64();
            // A fork referencing its parent's history rather than copying it has `history_base`.
            thread.copying = thread.inherited_below.is_none()
                && payload["forked_from_id"].is_string()
                && payload["history_base"].is_null();
            thread.total = if thread.copying { None } else { Some(0) };
        }
        "event_msg" => match payload["type"].as_str()? {
            "thread_settings_applied" => thread.copying = false,
            "item_completed" if counts && !thread.copying => {
                if let Some((name, command)) = nested_tool(&payload["item"]) {
                    events.extend(event(thread, |session, agent| SlopEvent::Tool { session, agent, name, command, source: Source::Codex }));
                }
            }
            "token_count" if !thread.records => {
                let total = payload["info"]["total_token_usage"]["output_tokens"].as_u64()?;
                let previous = thread.total.replace(total);
                // The total can drop (after a context window error); count from the new one.
                let tokens = previous.map_or(0, |p| total.saturating_sub(p));
                if counts && !thread.copying && tokens > 0 {
                    events.extend(event(thread, |session, agent| SlopEvent::Tokens { session, agent, tokens, source: Source::Codex }));
                }
            }
            _ => {}
        },
        "token_usage_record" if thread.records && counts => {
            // A fork's copied history can carry its parent's records.
            if payload["thread_id"].as_str() == thread.thread.as_deref() {
                let tokens = payload["usage"]["output_tokens"].as_u64().unwrap_or(0);
                if tokens > 0 {
                    events.extend(event(thread, |session, agent| SlopEvent::Tokens { session, agent, tokens, source: Source::Codex }));
                }
            }
        }
        "response_item" if counts && !thread.copying => {
            if let Some((name, command)) = tool(payload) {
                events.extend(event(thread, |session, agent| SlopEvent::Tool { session, agent, name, command, source: Source::Codex }));
            }
        }
        _ => {}
    }
    Some(timestamp.to_string())
}

/// An event for the thread's session, from a subagent when the thread isn't the root.
fn event(thread: &Thread, make: impl FnOnce(String, Option<String>) -> SlopEvent) -> Option<SlopEvent> {
    let (id, session) = (thread.thread.clone()?, thread.session.clone()?);
    let agent = (id != session).then_some(id);
    Some(make(session, agent))
}

/// Major and minor of a version such as `0.162.0`.
fn version(v: &str) -> (u64, u64) {
    let mut parts = v.split('.').map(|p| p.parse().unwrap_or(0));
    (parts.next().unwrap_or(0), parts.next().unwrap_or(0))
}

/// A tool call's name, as Claude Code would call it so the game sorts it the same way, and the
/// first line of its shell command. `None` for items that aren't new tool calls.
fn tool(item: &Value) -> Option<(String, Option<String>)> {
    let shell = |command: Option<String>| Some(("Bash".to_string(), command.as_deref().map(command_line)));
    match item["type"].as_str()? {
        "local_shell_call" => shell(argv(&item["action"]["command"])),
        "web_search_call" => Some(("WebSearch".to_string(), None)),
        kind @ ("function_call" | "custom_tool_call") => {
            let name = item["name"].as_str()?;
            let args = if kind == "function_call" {
                item["arguments"].as_str().and_then(|a| serde_json::from_str(a).ok()).unwrap_or(Value::Null)
            } else {
                Value::Null
            };
            match name {
                "exec_command" => shell(args["cmd"].as_str().map(String::from)),
                "shell_command" => shell(args["command"].as_str().map(String::from)),
                "shell" => shell(argv(&args["command"])),
                // Input to a command already running.
                "write_stdin" => None,
                // Code mode: a script whose tool calls are counted as they complete.
                "exec" if kind == "custom_tool_call" => None,
                "apply_patch" => Some(("Edit".to_string(), None)),
                "view_image" => Some(("Read".to_string(), None)),
                "spawn_agent" => Some(("Agent".to_string(), None)),
                // MCP tools are namespaced `mcp__<server>`, sometimes with a trailing `__`; Codex's own
                // namespaces (`collaboration`, `clock`) are not MCP.
                _ => match item["namespace"].as_str().and_then(|n| n.strip_prefix("mcp__")) {
                    Some(server) => Some((format!("mcp__{}__{name}", server.trim_end_matches("__")), None)),
                    None => Some((name.to_string(), None)),
                },
            }
        }
        _ => None,
    }
}

/// A tool call made by a code-mode script (its id starts `exec-`), from its `item_completed` event.
/// Direct calls also have these events, but are counted from their `response_item`.
fn nested_tool(item: &Value) -> Option<(String, Option<String>)> {
    if !item["id"].as_str()?.starts_with("exec-") {
        return None;
    }
    let name = match item["type"].as_str()? {
        "CommandExecution" => return Some(("Bash".to_string(), argv(&item["command"]).as_deref().map(command_line))),
        "FileChange" => "Edit".to_string(),
        "ImageView" => "Read".to_string(),
        "McpToolCall" => format!("mcp__{}__{}", item["server"].as_str()?, item["tool"].as_str()?),
        "Extension" => match item["kind"].as_str()? {
            "web.search" => "WebSearch".to_string(),
            // `clock.sleep` is `sleep` when called directly.
            kind => kind.rsplit('.').next().unwrap_or(kind).to_string(),
        },
        _ => return None,
    };
    Some((name, None))
}

/// A command given as arguments: the script of `bash -lc <script>`, otherwise the arguments joined.
fn argv(command: &Value) -> Option<String> {
    let args: Vec<&str> = command.as_array()?.iter().filter_map(Value::as_str).collect();
    match args.as_slice() {
        [_, flag, script] if flag.starts_with('-') && flag.ends_with('c') => Some(script.to_string()),
        _ if args.is_empty() => None,
        _ => Some(args.join(" ")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const ID: &str = "0199a000-0000-7000-8000-000000000001";
    const ROOT: &str = "0199a000-0000-7000-8000-000000000000";

    fn meta(extra: Value) -> Value {
        let mut payload = json!({ "id": ID, "session_id": ID, "cli_version": "0.162.0", "source": "cli" });
        payload.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        json!({ "timestamp": "2026-10-08T17:31:08.123Z", "type": "session_meta", "payload": payload })
    }

    fn line(ts: &str, kind: &str, payload: Value) -> Value {
        json!({ "timestamp": ts, "type": kind, "payload": payload })
    }

    fn record(thread: &str, output: u64) -> Value {
        line(
            "2026-10-08T17:32:00.000Z",
            "token_usage_record",
            json!({ "thread_id": thread, "response_id": "resp_1", "usage": { "input_tokens": 12000, "output_tokens": output, "reasoning_output_tokens": 200 } }),
        )
    }

    fn token_count(output: u64) -> Value {
        line(
            "2026-10-08T17:32:00.000Z",
            "event_msg",
            json!({ "type": "token_count", "info": { "total_token_usage": { "output_tokens": output }, "last_token_usage": { "output_tokens": 1 } } }),
        )
    }

    fn call(name: &str, arguments: Value) -> Value {
        let item = json!({ "type": "function_call", "name": name, "arguments": arguments.to_string(), "call_id": "call_1" });
        line("2026-10-08T17:32:00.000Z", "response_item", item)
    }

    fn run(lines: &[Value], cutoff: Option<&str>) -> (Thread, Vec<SlopEvent>) {
        let mut thread = Thread::default();
        let mut events = Vec::new();
        for entry in lines {
            read(entry, &mut thread, cutoff, &mut events);
        }
        (thread, events)
    }

    fn tokens(events: &[SlopEvent]) -> Vec<(String, Option<String>, u64)> {
        events
            .iter()
            .filter_map(|e| match e {
                SlopEvent::Tokens { session, agent, tokens, .. } => Some((session.clone(), agent.clone(), *tokens)),
                _ => None,
            })
            .collect()
    }

    fn tools(events: &[SlopEvent]) -> Vec<(String, Option<String>)> {
        events
            .iter()
            .filter_map(|e| match e {
                SlopEvent::Tool { name, command, .. } => Some((name.clone(), command.clone())),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn counts_usage_records_for_its_own_thread() {
        let (_, events) = run(&[meta(json!({})), record(ID, 350), record(ROOT, 999), token_count(5000)], None);
        assert_eq!(tokens(&events), vec![(ID.to_string(), None, 350)]);
    }

    #[test]
    fn counts_token_count_changes_before_records_existed() {
        let lines = [meta(json!({ "cli_version": "0.152.0" })), token_count(100), token_count(100), token_count(250), record(ID, 999)];
        let (_, events) = run(&lines, None);
        assert_eq!(tokens(&events).iter().map(|t| t.2).collect::<Vec<_>>(), vec![100, 150]);
    }

    #[test]
    fn token_count_drop_starts_again_from_the_new_total() {
        let lines = [meta(json!({ "cli_version": "0.100.0" })), token_count(500), token_count(0), token_count(40)];
        let (_, events) = run(&lines, None);
        assert_eq!(tokens(&events).iter().map(|t| t.2).collect::<Vec<_>>(), vec![500, 40]);
    }

    #[test]
    fn maps_tools_to_claude_names_with_commands() {
        let lines = [
            meta(json!({})),
            call("exec_command", json!({ "cmd": "cargo build\ncargo test", "workdir": "/x" })),
            call("shell", json!({ "command": ["bash", "-lc", "ls -la"] })),
            call("shell", json!({ "command": ["git", "status"] })),
            call("shell_command", json!({ "command": "npm test" })),
            call("write_stdin", json!({ "session_id": 1, "chars": "y\n" })),
            call("view_image", json!({ "path": "a.png" })),
            call("update_plan", json!({})),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "custom_tool_call", "name": "apply_patch", "input": "*** Begin Patch", "call_id": "c" })),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "local_shell_call", "status": "completed", "action": { "type": "exec", "command": ["bash", "-lc", "pwd"] } })),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "function_call", "name": "sleep", "namespace": "clock", "arguments": "{}", "call_id": "c" })),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "function_call", "name": "fetch", "namespace": "mcp__web__", "arguments": "{}", "call_id": "c" })),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "web_search_call", "status": "completed" })),
            line("2026-10-08T17:32:00.000Z", "response_item", json!({ "type": "message", "role": "assistant", "content": [] })),
        ];
        let (_, events) = run(&lines, None);
        let bash = |c: &str| ("Bash".to_string(), Some(c.to_string()));
        let plain = |n: &str| (n.to_string(), None);
        assert_eq!(
            tools(&events),
            vec![
                bash("cargo build"),
                bash("ls -la"),
                bash("git status"),
                bash("npm test"),
                plain("Read"),
                plain("update_plan"),
                plain("Edit"),
                bash("pwd"),
                plain("sleep"),
                plain("mcp__web__fetch"),
                plain("WebSearch"),
            ]
        );
    }

    #[test]
    fn counts_code_mode_tool_calls_as_they_complete() {
        let script = json!({ "type": "custom_tool_call", "name": "exec", "input": "await tools.exec_command({cmd:\"ls\"})", "call_id": "c" });
        let done = |item: Value| line("2026-10-08T17:32:00.000Z", "event_msg", json!({ "type": "item_completed", "thread_id": ID, "item": item }));
        let lines = [
            meta(json!({})),
            line("2026-10-08T17:32:00.000Z", "response_item", script),
            done(json!({ "type": "CommandExecution", "id": "exec-1", "command": ["/bin/zsh", "-lc", "rg foo\nls"], "source": "unified_exec_startup" })),
            done(json!({ "type": "FileChange", "id": "exec-2", "changes": {} })),
            done(json!({ "type": "ImageView", "id": "exec-3", "path": "file:///a.png" })),
            done(json!({ "type": "McpToolCall", "id": "exec-4", "server": "codex_app", "tool": "open_in_codex" })),
            done(json!({ "type": "Extension", "id": "exec-5", "kind": "web.search" })),
            done(json!({ "type": "Extension", "id": "exec-6", "kind": "image_gen.generation" })),
            done(json!({ "type": "Reasoning", "id": "rs_1" })),
            // A direct call's item, already counted from its response_item.
            done(json!({ "type": "CommandExecution", "id": "call_1", "command": ["/bin/zsh", "-lc", "pwd"] })),
        ];
        let (_, events) = run(&lines, None);
        let plain = |n: &str| (n.to_string(), None);
        assert_eq!(
            tools(&events),
            vec![
                ("Bash".to_string(), Some("rg foo".to_string())),
                plain("Edit"),
                plain("Read"),
                plain("mcp__codex_app__open_in_codex"),
                plain("WebSearch"),
                plain("generation"),
            ]
        );
    }

    #[test]
    fn subagent_reports_under_its_root_session() {
        let (_, events) = run(&[meta(json!({ "session_id": ROOT })), record(ID, 10), call("exec_command", json!({ "cmd": "ls" }))], None);
        assert_eq!(tokens(&events), vec![(ROOT.to_string(), Some(ID.to_string()), 10)]);
        assert!(events.iter().all(|e| matches!(e, SlopEvent::Tool { agent: Some(_), .. } | SlopEvent::Tokens { agent: Some(_), .. })));
    }

    #[test]
    fn skips_a_forks_copied_history() {
        let settings = line("2026-10-08T17:31:09.000Z", "event_msg", json!({ "type": "thread_settings_applied" }));
        let lines = [
            meta(json!({ "forked_from_id": ROOT, "cli_version": "0.120.0" })),
            // The parent's history, including its own session_meta and running total.
            line("2026-10-08T17:31:09.000Z", "session_meta", json!({ "id": ROOT, "session_id": ROOT })),
            call("exec_command", json!({ "cmd": "rm -rf parent" })),
            token_count(900),
            settings,
            call("exec_command", json!({ "cmd": "echo child" })),
            token_count(960),
        ];
        let (thread, events) = run(&lines, None);
        assert_eq!(thread.thread.as_deref(), Some(ID));
        assert_eq!(tools(&events), vec![("Bash".to_string(), Some("echo child".to_string()))]);
        assert_eq!(tokens(&events).iter().map(|t| t.2).collect::<Vec<_>>(), vec![60]);
    }

    #[test]
    fn skips_inherited_ordinals() {
        let mut inherited = call("exec_command", json!({ "cmd": "parent" }));
        inherited["ordinal"] = json!(3);
        let mut own = call("exec_command", json!({ "cmd": "child" }));
        own["ordinal"] = json!(5);
        let (_, events) = run(&[meta(json!({ "forked_from_id": ROOT, "subagent_history_start_ordinal": 5 })), inherited, own], None);
        assert_eq!(tools(&events), vec![("Bash".to_string(), Some("child".to_string()))]);
    }

    #[test]
    fn cutoff_keeps_state_but_sends_nothing() {
        let lines = [meta(json!({ "cli_version": "0.140.0" })), token_count(100), call("exec_command", json!({ "cmd": "ls" }))];
        let (thread, events) = run(&lines, Some("2026-10-08T17:40:00.000Z"));
        assert!(events.is_empty());
        assert_eq!(thread.thread.as_deref(), Some(ID));
        assert_eq!(thread.total, Some(100));
    }

    #[test]
    fn resumed_skipped_fork_counts_from_its_next_total() {
        let path = std::env::temp_dir().join(format!("rollout-slop-chef-test-{}.jsonl", std::process::id()));
        let fork = json!({ "session_id": ROOT, "cli_version": "0.140.0", "forked_from_id": ROOT });
        let lines = [meta(fork), token_count(5000)];
        std::fs::write(&path, lines.map(|l| l.to_string() + "\n").concat()).unwrap();
        let mut thread = Codex.skipped(&path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!((thread.thread.as_deref(), thread.session.as_deref(), thread.total), (Some(ID), Some(ROOT), None));
        let mut events = Vec::new();
        for entry in [token_count(5000), token_count(5040), call("exec_command", json!({ "cmd": "ls" }))] {
            read(&entry, &mut thread, None, &mut events);
        }
        assert_eq!(tokens(&events).iter().map(|t| t.2).collect::<Vec<_>>(), vec![40]);
        assert_eq!(tools(&events), vec![("Bash".to_string(), Some("ls".to_string()))]);
    }

    #[test]
    fn only_rollout_files_are_logs() {
        assert!(Codex::is_log(Path::new("/h/.codex/sessions/2026/10/08/rollout-2026-10-08T18-31-05-abc.jsonl")));
        assert!(!Codex::is_log(Path::new("/h/.codex/sessions/2026/10/08/rollout-2026-10-08T18-31-05-abc.jsonl.zst")));
        assert!(!Codex::is_log(Path::new("/h/.codex/session_index.jsonl")));
    }
}
