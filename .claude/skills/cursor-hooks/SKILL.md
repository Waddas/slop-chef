---
name: cursor-hooks
description: Use when changing or debugging Slop Chef's Cursor source (src-tauri/src/cursor.rs, the /cursor route) — capturing real Cursor hook payloads from the desktop app or the `agent` CLI, checking which hooks fire, turning captures into test fixtures, or finding why Cursor activity doesn't reach the app.
---

# Debugging Cursor hooks

Cursor runs the commands in `~/.cursor/hooks.json` with the event's JSON on stdin. Slop Chef's entries are
`curl -s -m 2 --data-binary @- 127.0.0.1:47823/cursor` (other tools, e.g. Superset, have entries there too —
always edit by merging, back the file up first, never overwrite).

## Capture what Cursor sends

1. Back up: `cp ~/.cursor/hooks.json /tmp/hooks.json.bak`.
2. Append `capture.sh` (next to this file) to the events you care about, keeping every existing entry:

   ```sh
   python3 - "$PWD/.claude/skills/cursor-hooks/capture.sh" <<'PY'
   import json, os, sys
   p = os.path.expanduser('~/.cursor/hooks.json'); c = json.load(open(p))
   for e in ["sessionStart","sessionEnd","postToolUse","postToolUseFailure","afterAgentResponse",
             "afterAgentThought","subagentStart","subagentStop","stop"]:
       c.setdefault("hooks", {}).setdefault(e, []).append({"command": f"{sys.argv[1]} {e}"})
   json.dump(c, open(p, 'w'), indent=2)
   PY
   ```
3. Run a prompt. Desktop: open a folder first (with none open the agent works in `~`). CLI:
   `agent -p --force --trust '<prompt>'` (one-off, fires no `stop`/`afterAgentResponse`) or interactive `agent`.
   Hooks.json changes are picked up without restarting either.
4. Read `$TMPDIR/cursor-events.jsonl` (one `{"event","ms","payload"}` per line), then restore the backup.
5. For fixtures, keep only the fields `cursor.rs` reads and anonymise paths (see `src-tauri/tests/cursor/`).

## Gotchas

- **No `//` anywhere in hooks.json commands.** The `agent` CLI parses the file as JSON with comments and treats
  `//` inside strings as a comment, so one `http://` makes it silently run *no* hooks (the desktop app is fine).
  Bisect a broken file by trying single entries like `echo a//b` with capture.sh alongside.
- Probe the app's route directly: `curl -s -o /dev/null -w '%{http_code}' --data-binary '{"hook_event_name":"afterAgentThought","conversation_id":"probe"}' 127.0.0.1:47823/cursor` → 204; with an `Origin` header → 400.
- Desktop/interactive CLI fire `afterAgentThought` twice per thought; `stop` carries the turn's `output_tokens`.
- The free plan hits its usage limit after ~25 runs; desktop subagents failed on it ("model restrictions").
- Open (2026-10): `agent -p` runs failed with `RetriableError: WritableIterable is closed` with all of Slop
  Chef's hooks installed, but not with any single one — unresolved; check the task doc / git log.
