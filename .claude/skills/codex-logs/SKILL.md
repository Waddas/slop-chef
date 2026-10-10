---
name: codex-logs
description: Use when changing or debugging how Slop Chef reads OpenAI Codex session logs (src-tauri/src/codex.rs, the tailer's polling) — replaying real rollout files through the parser, checking ingredient sorting of Codex shell commands, timing Codex log writes, or finding why the app misses Codex activity.
---

# Codex session logs

Codex writes `~/.codex/sessions/YYYY/MM/DD/rollout-<local ts>-<thread uuid>.jsonl` (`$CODEX_HOME` if set). Codex
Desktop ships inside ChatGPT.app; there may be no `codex` CLI on PATH. Format notes are in the header and comments
of `src-tauri/src/codex.rs`. Things learned from real logs (Codex Desktop 0.153):

- **Code mode** (≥0.144): the model writes a `custom_tool_call` named `exec` (a JS script). Each tool it calls logs
  `event_msg` `item_completed` with `item.id` `exec-…` (`CommandExecution`, `FileChange`, `ImageView`,
  `McpToolCall`, `Extension`). Direct calls also log `item_completed` (ids `call_…`) but count from their
  `response_item`. 0.144 logged nested FileChanges only.
- `token_usage_record` (≥0.153) gives exact per-response output tokens; `token_count` totals drop after compaction.
- Subagents: own file, `session_meta.parent_thread_id`, `forked_from_id` and `subagent_history_start_ordinal`
  (lines below it are the parent's copied history).
- Copied forks (not seen in real logs yet): new file with `forked_from_id`, the parent's items, then
  `event_msg` `thread_settings_applied`; tools before it are skipped. Forks from Codex <0.146 lack that marker
  and count nothing (accepted). `thread_settings_applied` also appears before every normal turn (harmless).
- Ignored: `write_stdin` (input to a running command), `.jsonl.zst` (cold archives), `archived_sessions/`.
- MCP namespaces are `mcp__<server>`; `collaboration` and `clock` are Codex's own.
- Codex keeps a loaded thread's file open. macOS FSEvents reports appends to an open file only when it's closed,
  so the Codex tailer polls file sizes every second (`Format::POLL` in `tailer.rs`). If the app misses live Codex
  activity but a restart catches it up, suspect the watcher, not the parser.

## Replay real logs through the parser

Paste `replay_test.rs` (this folder) into `mod tests` in `src-tauri/src/codex.rs`, run the command in its header,
then remove it. Compare per-file tokens with a direct sum of `token_usage_record.usage.output_tokens` for the
file's own `thread_id`.

## Ingredient mix of Codex shell commands

```sh
node .claude/skills/codex-logs/ingredients.ts /tmp/commands.txt   # file written by the replay test
```

Prints the share per ingredient and the most common program names that fell through to carrots (to spot
programs `SHELL` in `src/data.ts` should know).

## Time Codex's log writes

```sh
python3 -u .claude/skills/codex-logs/watch.py
```

Polls every rollout file and prints `<receive time> <file> <line timestamp> <type> <subtype>` for each new line;
run it while sending Codex a prompt. Lines arrived within ~0.2s of their timestamp in testing.

## See what reaches the app

Temporarily add to `emit` in `src-tauri/src/events.rs` (don't commit):

```rust
eprintln!("SLOPDEBUG {}", serde_json::to_string(&event).unwrap());
```

then run `pnpm tauri dev > dev.log 2>&1` and `grep '"source":"codex"' dev.log`. Saved read positions are in
`~/Library/Application Support/dev.slopchef.app/save.json` (`codexCursors`, `codexSince`).
