//! Cursor source: hooks in `~/.cursor/hooks.json`, run by both the desktop app's agent and the `agent`
//! CLI, pipe each event to the live endpoint's `/cursor` route, which maps it to slop events here.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

use crate::events::{command_line, SlopEvent, Source};
use crate::STORE_PATH;

/// The hook events forwarded to the app.
const HOOKS: [&str; 6] = ["sessionStart", "postToolUse", "postToolUseFailure", "afterAgentThought", "subagentStart", "stop"];
const DECLINED_KEY: &str = "cursorDeclined";
const MAX_ID: usize = 128;
const MAX_FOLDER: usize = 4096;
/// More output than any real turn; anything above is clamped.
const MAX_TURN_TOKENS: u64 = 1_000_000;
/// A main conversation can adopt a new subagent for this long after its last event.
const PARENT_TTL: Duration = Duration::from_secs(10 * 60);
/// Conversations are forgotten this long after their last event.
const CONVERSATION_TTL: Duration = Duration::from_secs(24 * 60 * 60);

/// Without `http://`: the `agent` CLI reads hooks.json as JSON with comments and takes `//`, even inside a
/// string, as the start of one, which breaks the whole file. curl assumes http.
fn hook_url() -> String {
    format!("127.0.0.1:{}/cursor", crate::live::PORT)
}

/// Posts the hook's JSON from stdin; quietly does nothing when the app isn't running. On Windows, `curl.exe`
/// because PowerShell 5.1 aliases `curl` to `Invoke-WebRequest`.
fn hook_command() -> String {
    let curl = if cfg!(windows) { "curl.exe" } else { "curl" };
    format!("{curl} -s -m 2 --data-binary @- {}", hook_url())
}

/// Cursor's config folder, `~/.cursor`.
fn cursor_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().home_dir().ok().map(|home| home.join(".cursor"))
}

/// `~/.cursor/hooks.json`, or the file it links to (e.g. in a dotfiles repo), so writes keep the link.
fn hooks_file(app: &AppHandle) -> Result<PathBuf, String> {
    let path = cursor_dir(app).ok_or("no home folder")?.join("hooks.json");
    Ok(std::fs::canonicalize(&path).unwrap_or(path))
}

/// The hooks file's contents, or an empty config when there is none yet.
fn read_hooks(path: &Path) -> Result<Value, String> {
    match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| format!("{} isn't valid JSON: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({ "version": 1, "hooks": {} })),
        Err(e) => Err(format!("reading {}: {e}", path.display())),
    }
}

fn is_ours(entry: &Value) -> bool {
    entry["command"].as_str().is_some_and(|command| command.contains(&hook_url()))
}

/// Whether the config has any of our hooks.
fn has_hooks(config: &Value) -> bool {
    config["hooks"].as_object().is_some_and(|hooks| hooks.values().filter_map(Value::as_array).flatten().any(is_ours))
}

/// `config` with our hooks removed, then added back when `install`. Other entries are left as they are.
fn with_hooks(mut config: Value, install: bool) -> Result<Value, String> {
    let root = config.as_object_mut().ok_or("hooks.json isn't a JSON object")?;
    root.entry("version").or_insert(json!(1));
    let hooks = root.entry("hooks").or_insert(json!({}));
    if hooks.is_null() {
        *hooks = json!({});
    }
    let hooks = hooks.as_object_mut().ok_or("hooks.json's \"hooks\" isn't an object")?;
    // Drop an event's list only when removing ours emptied it.
    let mut emptied = Vec::new();
    for (event, entries) in hooks.iter_mut() {
        if let Some(entries) = entries.as_array_mut() {
            let before = entries.len();
            entries.retain(|entry| !is_ours(entry));
            if entries.is_empty() && before > 0 {
                emptied.push(event.clone());
            }
        }
    }
    hooks.retain(|event, _| !emptied.contains(event));
    if install {
        for event in HOOKS {
            let entries = hooks.entry(event).or_insert(json!([]));
            let entries = entries.as_array_mut().ok_or(format!("hooks.json's \"{event}\" isn't a list"))?;
            entries.push(json!({ "command": hook_command() }));
        }
    }
    Ok(config)
}

fn write_hooks(app: &AppHandle, install: bool) -> Result<(), String> {
    let path = hooks_file(app)?;
    let current = read_hooks(&path)?;
    let config = with_hooks(current.clone(), install)?;
    if config == current {
        return Ok(());
    }
    let text = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())? + "\n";
    // Written beside it and renamed over it, so Cursor never reads a half-written file.
    let partial = path.with_extension("json.slop-chef");
    let written = std::fs::write(&partial, text).and_then(|()| std::fs::rename(&partial, &path));
    if written.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    written.map_err(|e| format!("writing {}: {e}", path.display()))
}

fn installed(app: &AppHandle) -> bool {
    hooks_file(app).and_then(|path| read_hooks(&path)).is_ok_and(|config| has_hooks(&config))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorStatus {
    /// Cursor is set up here, so its setting is worth showing.
    found: bool,
    installed: bool,
    declined: bool,
}

#[tauri::command]
pub fn cursor_status(app: AppHandle) -> CursorStatus {
    let declined = app.store(STORE_PATH).ok().and_then(|s| s.get(DECLINED_KEY)).is_some_and(|v| v == true);
    CursorStatus {
        found: cursor_dir(&app).is_some_and(|dir| dir.is_dir()),
        installed: installed(&app),
        declined,
    }
}

/// Adds our hooks to Cursor's, or removes them; removing them also stops the launch prompt.
#[tauri::command]
pub fn set_cursor(app: AppHandle, enabled: bool) -> Result<(), String> {
    write_hooks(&app, enabled)?;
    if !enabled {
        decline_cursor(app);
    }
    Ok(())
}

#[tauri::command]
pub fn decline_cursor(app: AppHandle) {
    if let Ok(store) = app.store(STORE_PATH) {
        store.set(DECLINED_KEY, true);
    }
}

/// Rewrites installed hooks at launch if they differ from this version's.
pub fn refresh_installed(app: &AppHandle) {
    if installed(app) {
        let _ = write_hooks(app, true);
    }
}

struct Conversation {
    folder: Option<String>,
    /// Known to be a main conversation rather than a subagent.
    main: bool,
    /// For a subagent, the main conversation it works for.
    parent: Option<String>,
    seen: Instant,
}

/// Cursor conversations seen so far, to tell subagents from main conversations. Subagents get no
/// `sessionStart` or `stop`, and no hook links them to their parent, so a conversation that isn't known
/// to be main is taken as a subagent of the most recently active main conversation in the same folder.
#[derive(Default)]
pub struct Conversations(HashMap<String, Conversation>);

impl Conversations {
    /// The slop events for one hook payload.
    pub fn events(&mut self, payload: &Value, now: Instant) -> Vec<SlopEvent> {
        let Some((session, agent)) = self.route(payload, now) else { return Vec::new() };
        let tokens = |tokens| SlopEvent::Tokens { session: session.clone(), agent: agent.clone(), tokens, source: Source::Cursor };
        let tool = |name, command| SlopEvent::Tool { session: session.clone(), agent: agent.clone(), name, command, source: Source::Cursor };
        match payload["hook_event_name"].as_str().unwrap_or_default() {
            "postToolUse" | "postToolUseFailure" => tool_call(payload).map(|(name, command)| tool(name, command)).into_iter().collect(),
            "subagentStart" => vec![tool("Task".to_string(), None)],
            // No tokens: the turn's real count arrives with `stop`. It keeps the chef stirring meanwhile.
            "afterAgentThought" => vec![tokens(0)],
            "stop" => vec![tokens(payload["output_tokens"].as_u64().unwrap_or(0).min(MAX_TURN_TOKENS))],
            _ => Vec::new(),
        }
    }

    /// The session and subagent an event belongs to.
    fn route(&mut self, payload: &Value, now: Instant) -> Option<(String, Option<String>)> {
        let id = payload["conversation_id"].as_str().filter(|id| !id.is_empty() && id.len() <= MAX_ID)?;
        let folder = payload["workspace_roots"][0].as_str().filter(|f| f.len() <= MAX_FOLDER).map(str::to_string);
        let event = payload["hook_event_name"].as_str().unwrap_or_default();
        // A subagent's tool calls share its conversation id as their generation id; a main agent's only
        // do in `agent -p`, which is why `sessionStart` comes first.
        let main_event = matches!(event, "sessionStart" | "stop" | "subagentStart")
            || (event.starts_with("postToolUse") && payload["generation_id"].as_str() != Some(id));
        self.0.retain(|_, c| now.duration_since(c.seen) < CONVERSATION_TTL);

        if let Some(conversation) = self.0.get_mut(id) {
            conversation.seen = now;
            if main_event {
                conversation.main = true;
                conversation.parent = None;
            }
            if conversation.folder.is_none() {
                conversation.folder = folder;
            }
            return Some(match &conversation.parent {
                Some(parent) => (parent.clone(), Some(id.to_string())),
                None => (id.to_string(), None),
            });
        }

        let parent = if main_event || folder.is_none() {
            None
        } else {
            self.0
                .iter()
                .filter(|(_, c)| c.main && c.folder == folder && now.duration_since(c.seen) < PARENT_TTL)
                .max_by_key(|(_, c)| c.seen)
                .map(|(parent, _)| parent.clone())
        };
        self.0.insert(id.to_string(), Conversation { folder, main: main_event, parent: parent.clone(), seen: now });
        Some(match parent {
            Some(parent) => (parent, Some(id.to_string())),
            None => (id.to_string(), None),
        })
    }
}

/// A tool call's name in Claude Code's terms, and a shell command's first line.
fn tool_call(payload: &Value) -> Option<(String, Option<String>)> {
    let name = payload["tool_name"].as_str().filter(|name| !name.is_empty())?;
    Some(match name {
        "Shell" => ("Bash".to_string(), payload["tool_input"]["command"].as_str().map(command_line)),
        "StrReplace" | "Delete" | "EditNotebook" => ("Edit".to_string(), None),
        _ => match name.strip_prefix("MCP:") {
            Some(tool) => (format!("mcp__cursor__{tool}"), None),
            None => (name.to_string(), None),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Replays a captured hooks log (one `{"event", "ms", "payload"}` per line) at its recorded pace.
    fn replay(log: &str) -> Vec<SlopEvent> {
        let mut conversations = Conversations::default();
        let start = Instant::now();
        let mut first = None;
        let mut events = Vec::new();
        for line in log.lines().filter(|line| !line.trim().is_empty()) {
            let entry: Value = serde_json::from_str(line).unwrap();
            let ms = entry["ms"].as_u64().unwrap();
            let at = start + Duration::from_millis(ms - *first.get_or_insert(ms));
            events.extend(conversations.events(&entry["payload"], at));
        }
        events
    }

    fn tokens(events: &[SlopEvent]) -> u64 {
        events.iter().map(|e| if let SlopEvent::Tokens { tokens, .. } = e { *tokens } else { 0 }).sum()
    }

    /// `(session prefix, agent prefix, tool, command)` for each tool event.
    fn tools(events: &[SlopEvent]) -> Vec<(String, Option<String>, String, Option<String>)> {
        events
            .iter()
            .filter_map(|e| match e {
                SlopEvent::Tool { session, agent, name, command, .. } => {
                    Some((session[..8].to_string(), agent.as_ref().map(|a| a[..8].to_string()), name.clone(), command.clone()))
                }
                _ => None,
            })
            .collect()
    }

    const DESKTOP: &str = include_str!("../tests/cursor/desktop.jsonl");
    const CLI: &str = include_str!("../tests/cursor/cli.jsonl");
    const CLI_PRINT: &str = include_str!("../tests/cursor/cli-print.jsonl");

    #[test]
    fn desktop_turn_counts_real_tokens_and_tools() {
        let events = replay(DESKTOP);
        assert_eq!(tokens(&events), 2293);
        let tools = tools(&events);
        assert!(tools.iter().all(|(session, agent, ..)| session == "33100855" && agent.is_none()));
        let names: Vec<&str> = tools.iter().map(|(_, _, name, _)| name.as_str()).collect();
        assert_eq!(names.iter().filter(|n| **n == "Task").count(), 3, "one per subagentStart");
        assert_eq!(names.iter().filter(|n| **n == "Bash").count(), 3);
        assert!(tools.contains(&("33100855".into(), None, "Bash".into(), Some("ls -la".into()))));
        assert!(names.contains(&"Read") && names.contains(&"Grep") && names.contains(&"Write"));
    }

    #[test]
    fn interactive_cli_subagent_is_a_sous_chef() {
        let events = replay(CLI);
        assert_eq!(tokens(&events), 338 + 598);
        let tools = tools(&events);
        let sous: Vec<_> = tools.iter().filter(|(_, agent, ..)| agent.is_some()).collect();
        assert_eq!(sous.len(), 9);
        assert!(sous.iter().all(|(session, agent, ..)| session == "efc688b7" && agent.as_deref() == Some("1a8ab513")));
        assert!(tools.iter().all(|(session, ..)| session == "efc688b7"));
        // Every event, thoughts included, lands on the main session.
        assert!(events.iter().all(|e| match e {
            SlopEvent::Tokens { session, .. } | SlopEvent::Tool { session, .. } => session.starts_with("efc688b7"),
        }));
    }

    #[test]
    fn print_mode_main_agent_is_not_a_subagent() {
        let events = replay(CLI_PRINT);
        assert_eq!(tokens(&events), 0, "no stop hook in -p");
        let tools = tools(&events);
        let main: Vec<_> = tools.iter().filter(|(_, agent, ..)| agent.is_none()).collect();
        assert_eq!(main.len(), 7, "a failed Read included");
        assert!(main.iter().all(|(session, ..)| session == "2e3a6ce3"));
        assert_eq!(tools.iter().filter(|(_, agent, ..)| agent.as_deref() == Some("1b82f9f5")).count(), 1);
    }

    /// A hook payload whose generation id is its conversation id, as on a subagent's tool calls.
    fn hook(event: &str, conversation: &str, folders: &[&str]) -> Value {
        json!({
            "hook_event_name": event, "conversation_id": conversation, "generation_id": conversation,
            "workspace_roots": folders, "tool_name": "Read", "tool_input": {}, "output_tokens": 10
        })
    }

    /// The session and agent of an event's first slop event.
    fn route(events: &[SlopEvent]) -> (String, Option<String>) {
        match &events[0] {
            SlopEvent::Tokens { session, agent, .. } | SlopEvent::Tool { session, agent, .. } => (session.clone(), agent.clone()),
        }
    }

    #[test]
    fn subagent_joins_the_latest_main_conversation_in_its_folder() {
        let mut conversations = Conversations::default();
        let t = Instant::now();
        conversations.events(&hook("sessionStart", "a", &["/a"]), t);
        conversations.events(&hook("sessionStart", "b", &["/b"]), t + Duration::from_secs(1));
        let sub = conversations.events(&hook("postToolUse", "sub", &["/a"]), t + Duration::from_secs(2));
        assert_eq!(route(&sub), ("a".into(), Some("sub".into())));
        // It stays with its parent once adopted.
        conversations.events(&hook("sessionStart", "c", &["/a"]), t + Duration::from_secs(3));
        let again = conversations.events(&hook("postToolUse", "sub", &["/a"]), t + Duration::from_secs(4));
        assert_eq!(route(&again), ("a".into(), Some("sub".into())));
    }

    #[test]
    fn no_parent_after_the_main_conversation_went_quiet() {
        let mut conversations = Conversations::default();
        let t = Instant::now();
        conversations.events(&hook("sessionStart", "a", &["/a"]), t);
        let late = conversations.events(&hook("postToolUse", "sub", &["/a"]), t + PARENT_TTL + Duration::from_secs(1));
        assert_eq!(route(&late), ("sub".into(), None));
    }

    #[test]
    fn no_parent_without_a_folder() {
        let mut conversations = Conversations::default();
        let t = Instant::now();
        conversations.events(&hook("sessionStart", "a", &[]), t);
        assert_eq!(route(&conversations.events(&hook("postToolUse", "sub", &[]), t)), ("sub".into(), None));
    }

    #[test]
    fn forgets_quiet_conversations() {
        let mut conversations = Conversations::default();
        let t = Instant::now();
        conversations.events(&hook("sessionStart", "a", &["/a"]), t);
        conversations.events(&hook("sessionStart", "b", &["/b"]), t + CONVERSATION_TTL);
        assert_eq!(conversations.0.keys().collect::<Vec<_>>(), ["b"]);
    }

    #[test]
    fn clamps_turn_tokens() {
        let mut conversations = Conversations::default();
        let mut stop = hook("stop", "a", &["/a"]);
        stop["output_tokens"] = json!(u64::MAX);
        assert_eq!(tokens(&conversations.events(&stop, Instant::now())), MAX_TURN_TOKENS);
    }

    #[test]
    fn unknown_conversation_without_a_parent_is_its_own_session() {
        let mut conversations = Conversations::default();
        let payload = json!({
            "hook_event_name": "postToolUse", "conversation_id": "abc", "generation_id": "abc",
            "workspace_roots": ["/work"], "tool_name": "Read", "tool_input": {}
        });
        let events = conversations.events(&payload, Instant::now());
        assert!(matches!(&events[..], [SlopEvent::Tool { session, agent: None, .. }] if session == "abc"));
    }

    #[test]
    fn maps_tool_names() {
        let call = |name: &str, input: Value| tool_call(&json!({ "tool_name": name, "tool_input": input }));
        assert_eq!(call("Shell", json!({ "command": "cargo test\necho" })), Some(("Bash".into(), Some("cargo test".into()))));
        assert_eq!(call("StrReplace", json!({})), Some(("Edit".into(), None)));
        assert_eq!(call("MCP:search", json!({})), Some(("mcp__cursor__search".into(), None)));
        assert_eq!(call("Glob", json!({})), Some(("Glob".into(), None)));
        assert_eq!(call("", json!({})), None);
    }

    #[test]
    fn hook_commands_have_no_double_slash() {
        assert!(!hook_command().contains("//"));
        // Entries from builds that used the full URL are still ours.
        assert!(is_ours(&json!({ "command": "curl -s http://127.0.0.1:47823/cursor" })));
    }

    #[test]
    fn installs_beside_other_hooks_and_removes_only_ours() {
        let others = json!({
            "version": 1,
            "hooks": {
                "stop": [{ "command": "/other/hook.sh Stop" }],
                "beforeShellExecution": [{ "command": "/other/hook.sh Permission" }],
                "afterFileEdit": []
            }
        });
        let installed = with_hooks(others.clone(), true).unwrap();
        assert!(has_hooks(&installed));
        assert_eq!(installed["hooks"]["stop"][0]["command"], "/other/hook.sh Stop");
        assert!(is_ours(&installed["hooks"]["stop"][1]));
        for event in HOOKS {
            assert_eq!(installed["hooks"][event].as_array().unwrap().iter().filter(|e| is_ours(e)).count(), 1);
        }
        // Installing again doesn't duplicate.
        assert_eq!(with_hooks(installed.clone(), true).unwrap(), installed);
        assert_eq!(with_hooks(installed, false).unwrap(), others);
    }

    #[test]
    fn creates_a_config_and_rejects_odd_ones() {
        let created = with_hooks(json!({}), true).unwrap();
        assert_eq!(created["version"], 1);
        assert!(has_hooks(&created));
        assert!(with_hooks(json!([]), true).is_err());
        assert!(with_hooks(json!({ "hooks": { "stop": "x" } }), true).is_err());
    }
}
