# Slop Chef

A pixel-art desktop companion for macOS and Windows. A chef stirs a pot of slop that fills as Claude Code
writes: every output token adds slop, tool calls throw in ingredients, and subagents turn up as sous-chefs.
Sell dishes, buy upgrades, unlock kitchens, hats and pets, and earn Michelin stars.

## Running

```sh
pnpm install
pnpm tauri dev
```

On first launch the app offers to install its Claude Code plugin, which streams output live. Without it, the
app reads Claude Code's session transcripts instead (updates arrive when each message finishes).

## Using it

- **Floating** mode (default): the chef sits in his own window anywhere on the desktop; drag to move, drag the
  corner grip to resize.
- **Tray** mode: the window opens from the menu bar / tray icon, anchored to it, and hides when you click away.
- Left-click the tray icon to show or hide the chef; right-click it for the menu (mode, pin, panorama, mute, quit).
- Switch modes in Settings or from the tray menu.

## Credits

- Sounds: CC0 — see `public/sounds/CREDITS.md`.
- Font: JetBrains Mono, SIL Open Font License — see `public/fonts/OFL.txt`.
