# Slop Chef

A pixel-art desktop companion for macOS and Windows. A chef stirs a pot of slop that fills as Claude Code,
Codex or Cursor writes: every output token adds slop, tool calls throw in ingredients, and subagents turn up as sous-chefs.
Sell dishes, buy upgrades, unlock kitchens, hats and pets, and earn Michelin stars.

## Running

```sh
pnpm install
pnpm tauri dev
```

On first launch the app offers to install its Claude Code plugin, which streams output live. Without it, the
app reads Claude Code's session transcripts instead (updates arrive when each message finishes). Codex needs
no plugin: the app reads its session logs in `~/.codex/sessions` (or `$CODEX_HOME`). For Cursor (the app's agent
and the `agent` CLI), the app offers to add hooks to `~/.cursor/hooks.json` that post each agent event to it;
Cursor's token counts arrive when each turn ends. Any source can be turned off in Settings (for Cursor, that
removes the hooks).

## Website

The marketing site lives in `website/`. Every scene on it is drawn live by the game's own renderer, and it
offers the app's 14 themes.

```sh
pnpm site        # dev server on http://localhost:1430
pnpm site:build  # static build in website/dist, with relative paths so it can be hosted from any folder
```

The download buttons fetch the latest GitHub release's installers (`RELEASES` in `website/main.ts`).

## Releasing

Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push a tag such as
`v0.2.0`. The release workflow builds a signed, notarised universal macOS DMG and a Windows installer and publishes
them with the release.

## Using it

- **Floating** mode (default): the chef sits in his own window anywhere on the desktop; drag to move, drag the
  corner grip to resize.
- **Tray** mode: the window opens from the menu bar / tray icon, anchored to it, and hides when you click away.
- Left-click the tray icon to show or hide the chef; right-click it for the menu (mode, pin, panorama, mute, quit).
- Switch modes in Settings or from the tray menu.

## Credits

- Sounds: CC0 — see `public/sounds/CREDITS.md`.
- Font: JetBrains Mono, SIL Open Font License — see `public/fonts/OFL.txt`.

## Licence

Source available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): you can use, change and share it
for any noncommercial purpose, but not sell it or use it commercially.
