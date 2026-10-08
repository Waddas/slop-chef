// Renders the app icon and the macOS tray template from the game's own chef and toque, so all three
// match: node scripts/icon.ts src-tauri/icons
// Then `pnpm tauri icon src-tauri/icons/app-icon.png` generates the platform sizes; delete the
// android/, ios/ and 64x64.png it also writes, and app-icon.png itself. Touch src-tauri/src/tray.rs
// so the tray image is embedded again.
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { edgePaper } from "../src/canvas.ts";
import { HATS } from "../src/data.ts";
import { ACCENT, INK, PAPER, Pixels } from "../src/art/pixels.ts";
import { drawFigure } from "../src/art/scene.ts";
import { CHEF, HAT_SPRITES } from "../src/art/sprites.ts";

type Rgb = [number, number, number];

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;

/** Rows of `CHEF` that make up the head. */
const HEAD_ROWS = 9;
const figure = () => ({ width: CHEF[0].length, height: HAT_SPRITES.toque.length + HEAD_ROWS });

/** The chef's head in his toque as the game draws it, top-left at (x, y); the body is clipped off. */
function drawHead(px: Pixels, x: number, y: number) {
  const { width, height } = figure();
  px.clipped(x, y, width, height, () => drawFigure(px, x, y + HAT_SPRITES.toque.length, "toque", false));
}

function png(width: number, height: number, rgba: Uint8Array) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * App icon, 1024px: the chef white with dark lines, as in the light themes, on a rounded tile in the
 * Dark theme's background colour. The tile sits in Apple's icon grid (832px with a transparent margin)
 * and each art pixel is 32px square.
 */
export function appIcon() {
  const SIZE = 1024, CELLS = 26, CELL = 32, TILE = CELLS * CELL, MARGIN = (SIZE - TILE) / 2, RADIUS = 186;
  const background = hex("#1e1f22");
  const colours: Record<number, Rgb> = {
    [PAPER]: hex("#f2f3f5"),
    [INK]: background,
    [ACCENT]: hex(HATS.find((h) => h.id === "toque")!.colour),
  };
  const { width, height } = figure();
  const art = new Pixels(CELLS, CELLS);
  drawHead(art, (CELLS - width) / 2, Math.floor((CELLS - height) / 2));
  const outside = edgePaper(art);
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  // Fraction of a pixel inside the rounded tile, from a 4×4 supersample, for smooth corners.
  const coverage = (x: number, y: number) => {
    let inside = 0;
    for (let sy = 0; sy < 4; sy++) {
      for (let sx = 0; sx < 4; sx++) {
        const px = x + (sx + 0.5) / 4 - MARGIN, py = y + (sy + 0.5) / 4 - MARGIN;
        const dx = Math.max(RADIUS - px, px - (TILE - RADIUS), 0);
        const dy = Math.max(RADIUS - py, py - (TILE - RADIUS), 0);
        if (px >= 0 && py >= 0 && px < TILE && py < TILE && dx * dx + dy * dy <= RADIUS * RADIUS) inside++;
      }
    }
    return inside / 16;
  };
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const alpha = coverage(x, y);
      if (alpha === 0) continue;
      const cx = Math.min(CELLS - 1, Math.max(0, Math.floor((x - MARGIN) / CELL)));
      const cy = Math.min(CELLS - 1, Math.max(0, Math.floor((y - MARGIN) / CELL)));
      const i = cy * CELLS + cx;
      const colour = outside[i] ? background : colours[art.data[i]];
      rgba.set([...colour, Math.round(alpha * 255)], (y * SIZE + x) * 4);
    }
  }
  return png(SIZE, SIZE, rgba);
}

/**
 * macOS menu bar template: the game's line art in black on clear, which the system tints. macOS
 * shows it 18pt tall, so it is 18 rows and each art pixel is a whole point, drawn 2×2 for Retina.
 * Each stair step in a line gets a half-tone pixel in its corners, as pixel artists anti-alias by
 * hand, so it sits with the system's smooth icons and keeps its pixels.
 */
export function trayIcon() {
  const HEIGHT = 18, SCALE = 2, STEP_ALPHA = 140;
  const { width, height } = figure();
  if (height > HEIGHT) throw new Error(`toque too tall for the tray: ${height} rows`);
  const art = new Pixels(width, HEIGHT);
  drawHead(art, 0, Math.floor((HEIGHT - height) / 2));
  const ink = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < HEIGHT && art.data[y * width + x] === INK;
  // A stair step: ink beside and above or below, with the pixel diagonally between them and the two
  // opposite neighbours clear, so junctions and straight lines stay as they are.
  const step = (x: number, y: number) =>
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(
      ([dx, dy]) => ink(x + dx, y) && ink(x, y + dy) && !ink(x + dx, y + dy) && !ink(x - dx, y) && !ink(x, y - dy),
    );
  const alpha = (x: number, y: number) => (ink(x, y) ? 255 : step(x, y) ? STEP_ALPHA : 0);
  // Crop the empty columns either side.
  const used = [...Array(width).keys()].filter((x) => [...Array(HEIGHT).keys()].some((y) => ink(x, y)));
  const left = used[0], cropped = used.at(-1)! - left + 1;
  const rgba = new Uint8Array(cropped * HEIGHT * SCALE ** 2 * 4);
  for (let y = 0; y < HEIGHT * SCALE; y++) {
    for (let x = 0; x < cropped * SCALE; x++) {
      rgba[(y * cropped * SCALE + x) * 4 + 3] = alpha(left + Math.floor(x / SCALE), Math.floor(y / SCALE));
    }
  }
  return png(cropped * SCALE, HEIGHT * SCALE, rgba);
}

if (import.meta.main) {
  const out = process.argv[2];
  writeFileSync(`${out}/app-icon.png`, appIcon());
  writeFileSync(`${out}/tray.png`, trayIcon());
}
