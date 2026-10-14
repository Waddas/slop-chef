# Slop Chef

A desktop companion (Tauri v2, macOS + Windows): a pixel-art
chef stirs a pot of "slop" that fills with the user's Claude Code output tokens. Idle-game loop: recipes →
money → upgrades, kitchens, hats, pets, Michelin-star prestige. Claude Code, plus OpenAI Codex session logs
(tested with Codex Desktop 0.153; debugging: `.claude/skills/codex-logs`) and Cursor hooks (tested with Cursor
3.24 and `agent` CLI 2026.10.01). No claude.ai / browser
extension (decided).

Active work and history: `.claude/tasks/slop-chef.md` (read it first).

## Commands

- `pnpm tauri dev` — run the app (Vite on :1420 + Rust). Rust changes rebuild/restart automatically.
- `npx tsc --noEmit` — type-check the frontend (and the website).
- `pnpm site` — run the marketing website (Vite on :1430); `pnpm site:build` → `website/dist` (static, relative paths).
- `cd src-tauri && cargo build` — build the backend.
- `claude plugin validate plugin` — validate the Claude Code plugin.
- `node scripts/preview.ts <dir>` — render scene frames to PPM for art review (convert/upscale with PIL).
- `node scripts/icon.ts src-tauri/icons` — render the app icon and macOS tray template from the game's toque
  and head; follow its header for `pnpm tauri icon` and clean-up.

## Layout

- `src-tauri/src/`
  - `lib.rs` — setup, `claude_dir()` (honours `CLAUDE_CONFIG_DIR`), `codex_dir()` (honours `CODEX_HOME`), `frontend_ready`
    (starts the log sources and returns what they caught up on, which the frontend adds quietly and summarises).
  - `tailer.rs` — generic JSONL tailer (watch, per-file byte cursors in store, catch-up, optional 1s growth
    poll) over a `Format` trait.
  - `transcripts.rs` — Claude fallback source: `<claude dir>/projects/**/*.jsonl`.
  - `codex.rs` — Codex source: `<codex dir>/sessions/**/rollout-*.jsonl`; maps Codex tool names to Claude's
    (`exec_command` → Bash, `apply_patch` → Edit, …) and counts code-mode (`exec` script) calls from their
    `item_completed` events; unit tests (`cargo test`).
  - `live.rs` — live source: axum on `127.0.0.1:47823/events`, fed by the plugin; `/cursor` takes Cursor hook payloads.
  - `cursor.rs` — Cursor source: installs/removes our entries in `~/.cursor/hooks.json` (merged with other tools'),
    maps hook payloads to slop events (tokens from `stop`, tools from `postToolUse*`, subagents by folder); unit
    tests replay captured hooks from `src-tauri/tests/cursor/`.
  - `plugin.rs` — install/detect the plugin (`claude plugin marketplace add` + `install`).
  - `tray.rs` — tray icon + menu, `Settings` (pinned, muted, panorama, trayMode, claude, codex) in store `save.json`; emits
    `settings`. Floating vs tray mode: left click toggles the window, tray mode anchors it to the icon and hides
    it on blur.
  - `events.rs` — the `slop` event (tokens / tool, with `session` and optional subagent `agent`).
- `plugin/` — the Claude Code plugin (also its own marketplace); `hooks/register.ts` hooks `turn.step` (a Bash tool
  event waits for its input and carries the command's first line).
- `src/`
  - `main.ts` — boot, render loop, HUD, clicks, window sizing (whole-pixel scaling), layouts.
  - `game.ts` — save (`game.json`, `SAVE_VERSION`; new fields merge with defaults), economy, sales (specials,
    secrets, orders), pets, tea, stars.
  - `data.ts` — recipes + specials, upgrades, kitchens, hats, pets, ingredients (`ingredientOf` sorts shell
    commands), secrets, orders, bonuses, goals (economy tuned to ~500k tokens/day, ~2.5 tool calls per 1k tokens).
  - `ui.ts` — the single modal and its pages (menu, recipes, upgrades, pantry, orders, cookbook, kitchens, hats,
    pets, goals, Michelin, stats, settings, plugin prompt, dish naming), shop previews.
  - `themes.ts` — terminal themes (14) + `applyThemeColours`; theme + title bar saved in `game.json`.
  - `canvas.ts` — blit (palette: theme paper/ink + hat/pet/kitchen accents), thumbnails, crisp sizing.
  - `audio.ts` — Web Audio (CC0 WAVs in `public/sounds`, credits there).
  - `art/` — `pixels.ts` (palette-indexed buffer, sprite grid format), `sprites.ts`, `pets.ts`,
    `kitchens.ts` (14 kitchens + panorama wings + occasional events), `scene.ts` (composition, hit tests).
- `website/` — the marketing site, its own Vite root. Draws every scene live with the game's renderer
  (`src/art`, `canvas.ts`, `themes.ts`, `data.ts`, `pet.ts`, `audio.ts`, `quips.ts`; nothing from Tauri).
  `stage.ts` (live canvas: crops, cover sizing, faded kitchen, dither dissolve), `demo.ts` (hero: scripted
  Claude Code session feeding the chef), `sections.ts`, `logo.ts` (pixel wordmark). Download links: `RELEASES`
  in `main.ts`.

## Conventions

- Art is drawn in code as character grids: `.` skip, `#` ink, `o` paper, `:` 50% dither, `;` 25% dither,
  `c` hat colour, `p` pet colour, `k` kitchen accent. Palette indices: 0 paper, 1 ink, 2 hat, 3 pet, 4 kitchen.
- Themes change only paper, ink and UI colours; hats, pets and kitchen accents keep their own colours.
- Scene is 160×160 art pixels (`SIZE`), floor at y=142; panorama is 240×120 cropped from y=32. Everything is
  scaled by whole device pixels — never fractional (window resizes snap to valid sizes).
- Imports between TS files use `.ts` extensions (scripts run under node's type stripping; `erasableSyntaxOnly`).
- Comments: concise, no change narration. Reuse existing helpers; avoid one-off abstractions.
- Review art by rendering previews (scripts or ad-hoc node + PIL) and viewing the PNGs, not by clicking the
  user's screen.

## Gotchas

- macOS FSEvents reports appends to a file held open only when it's closed. Codex keeps its rollout open,
  so its tailer polls file sizes (`Format::POLL`); Claude Code closes its transcript after each write.
- Website: anything it imports from `src/` must stay free of Tauri calls at module level (it imports
  `data.ts`, `themes.ts`, `canvas.ts`, `pet.ts`, `audio.ts`, `quips.ts` and `art/*`, never `game.ts` or `ui.ts`).
  A crop wider than 160 needs `full` on the `Stage`; `fade` composes the scene in two other kitchens each frame.
- Transcripts: main transcripts write a message's lines when it finishes, each carrying final `usage`; subagent
  transcripts write per block with start-of-message usage → count `max(output_tokens, chars/4)` per message id.
- macOS: activation policy Accessory (no dock icon); window is transparent with a 14px margin for the CSS
  shadow (`--margin` in CSS must match `MARGIN` in `main.ts` and `tray.rs`); `resizable: false` — the grip
  resizes. The window starts hidden (`visible: false`); setup shows it unless in tray mode.
- macOS tray click/rect coordinates are physical px at the icon screen's scale while screens are laid out in
  points: position the tray window in logical pixels (see `place_by_icon`).
- The tray image is embedded with `include_image!`: touch `tray.rs` after regenerating `icons/tray.png`.
- Cursor's `agent` CLI parses hooks.json as JSON with comments and treats `//` inside strings as a comment, so a
  command containing `http://` makes it silently run no hooks; hook commands use `127.0.0.1:47823/cursor`.
- Cursor subagents get no `sessionStart`/`stop` and no link to their parent: a conversation not known to be main
  is a subagent of the latest active main conversation in the same folder. In `agent -p`, main tool calls share
  the subagent tell (`generation_id == conversation_id`), so `sessionStart` decides. `agent -p` has no `stop`, so
  no tokens.
- The plugin is read from the app data copy (`~/Library/Application Support/dev.slopchef.app/plugin`), refreshed
  at launch; users run `/reload-plugins` to pick up changes.
