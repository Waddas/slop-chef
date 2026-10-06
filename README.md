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

## Credits

- Sounds: CC0 — see `public/sounds/CREDITS.md`.
- Font: JetBrains Mono, SIL Open Font License — see `public/fonts/OFL.txt`.
