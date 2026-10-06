import type { KitchenId } from "../data.ts";
import { INK, KITCHEN, PAPER, type Pixels, type Sprite } from "./pixels.ts";
import { FIRE, RAIL } from "./sprites.ts";

/**
 * Background scenery per kitchen, drawn behind the chef, pot and pet. The top-left is kept
 * fairly clear for the money and progress text. `k` pixels take the kitchen's accent colour.
 */
export function drawKitchen(px: Pixels, id: KitchenId, floor: number, time: number) {
  switch (id) {
    case "home":
      return drawHome(px, floor, time);
    case "cabin":
      return drawCabin(px, floor, time);
    case "space":
      return drawSpace(px, floor, time);
    case "truck":
      return drawTruck(px, floor, time);
    case "galley":
      return drawGalley(px, floor, time);
    case "castle":
      return drawCastle(px, floor, time);
  }
}

/** The horizontal extent of the buffer in scene coordinates, so walls run edge to edge in any layout. */
function span(px: Pixels) {
  return { left: -px.originX, right: px.width - px.originX };
}

/** The first x at or before `left` on a grid of `step` that passes through `offset`. */
function gridStart(left: number, step: number, offset = 0) {
  return offset + Math.floor((left - offset) / step) * step;
}

/** A framed box: ink outline with a paper inside. */
function box(px: Pixels, x: number, y: number, w: number, h: number) {
  px.rect(x, y, w, h, INK);
  px.rect(x + 1, y + 1, w - 2, h - 2, PAPER);
}

const JAR: Sprite = [".###.", "#ooo#", "#;;;#", "#;;;#", "#####"];

// ---------------------------------------------------------------- Occasional little events

let eventPace = 1;

/** Makes the occasional events happen `pace` times as often (a debug aid). */
export function setEventPace(pace: number) {
  eventPace = pace;
}

/** Deterministic noise in 0..1 for an integer. */
function hash(n: number) {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A short event that happens once in every `period` seconds, at a random moment, lasting
 * `duration` seconds: its progress 0..1 while it runs, otherwise null. `seed` keeps events apart.
 */
function occasionally(time: number, period: number, duration: number, seed: number): number | null {
  period = Math.max(duration + 1, period / eventPace);
  const cycle = Math.floor(time / period);
  const start = cycle * period + hash(cycle * 31 + seed) * (period - duration);
  const t = (time - start) / duration;
  return t >= 0 && t <= 1 ? t : null;
}

const BIRD: readonly Sprite[] = [
  ["#...#", ".#.#.", "..#.."],
  [".....", "#####", "..#.."],
];
const CLOUD: Sprite = ["..###...", ".#ooo##.", "#oooooo#", ".######."];
const MOUSE: Sprite = [".#.......", "#o###....", "#oooo#.##", ".#.#.#..."];

function drawBird(px: Pixels, x: number, y: number, time: number) {
  px.sprite(BIRD[Math.floor(time * 6) % 2], x, y);
}

/** Now and then a mouse scurries across the floor, right to left. */
function drawMouse(px: Pixels, floor: number, time: number, seed: number) {
  const t = occasionally(time, 90, 4, seed);
  if (t === null) return;
  const x = 170 - t * 190;
  px.sprite(MOUSE, x, floor - MOUSE.length - (Math.floor(t * 30) % 2));
}

// ---------------------------------------------------------------- Home kitchen

const KETTLE: Sprite = [
  "....##......",
  "...#oo#.....",
  ".########...",
  "#oooooooo#..",
  "#oooooo:o##.",
  "#ooooo::o#.#",
  "#oooo:::o#..",
  ".########...",
];

function drawHome(px: Pixels, floor: number, time: number) {
  // Wallpaper: a sparse pattern of dots above the chair rail.
  const { left, right } = span(px);
  for (let row = 0, y = 52; y < floor - 20; row++, y += 9) {
    for (let x = gridStart(left, 12, row % 2 ? 6 : 0); x < right; x += 12) px.sprite([".#.", "#.#", ".#."], x, y);
  }

  // Wainscoting: a chair rail, panels and a skirting board.
  px.line(left, floor - 18, right, floor - 18);
  px.line(left, floor - 4, right, floor - 4);
  for (let x = gridStart(left, 12); x < right; x += 12) {
    px.line(x + 2, floor - 15, x + 10, floor - 15);
    px.line(x + 2, floor - 7, x + 10, floor - 7);
    px.line(x + 2, floor - 15, x + 2, floor - 7);
    px.line(x + 10, floor - 15, x + 10, floor - 7);
  }

  // Window onto the garden, with curtains.
  const w = { x: 106, y: 60, w: 44, h: 38 };
  box(px, w.x, w.y, w.w, w.h);
  px.ellipse(w.x + 34, w.y + 9, 4, 4);
  px.clipped(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => {
    const cloud = occasionally(time, 50, 25, 1);
    if (cloud !== null) px.sprite(CLOUD, w.x - 8 + cloud * (w.w + 8), w.y + 4);
    const bird = occasionally(time, 35, 4, 2);
    if (bird !== null) drawBird(px, w.x + w.w - bird * (w.w + 6), w.y + 10 + Math.round(Math.sin(bird * 9)), time);
  });
  for (let x = w.x + 1; x < w.x + w.w - 1; x++) {
    const hill = w.y + 24 + Math.round(Math.sin(x / 7) * 3);
    px.set(x, hill, INK);
    for (let y = hill + 1; y < w.y + w.h - 1; y++) if ((x + y) % 4 === 0) px.set(x, y, INK);
  }
  px.line(w.x + 12, w.y + 20, w.x + 12, w.y + 28);
  px.line(w.x + 11, w.y + 28, w.x + 13, w.y + 28);
  px.ellipse(w.x + 12, w.y + 15, 7, 6);
  colourInside(px, w.x + 12, w.y + 15, 6, 5);
  const leaf = occasionally(time, 25, 3, 3);
  if (leaf !== null) {
    px.set(w.x + 16 + Math.round(Math.sin(leaf * 12) * 2), w.y + 20 + Math.round(leaf * 14), KITCHEN);
  }
  px.line(w.x + w.w / 2, w.y, w.x + w.w / 2, w.y + w.h - 1);
  px.line(w.x, w.y + w.h / 2, w.x + w.w - 1, w.y + w.h / 2);
  px.rect(w.x - 3, w.y + w.h, w.w + 6, 3, INK);
  px.fill(w.x - 6, w.y - 3, 6, 30, ":");
  px.fill(w.x + w.w, w.y - 3, 6, 30, ":");
  px.line(w.x - 7, w.y - 4, w.x + w.w + 6, w.y - 4);

  // Shelf of jars under the window.
  px.line(108, 112, 150, 112);
  for (const x of [110, 118, 126, 140]) px.sprite(JAR, x, 112 - JAR.length);

  // Counter with cupboards, a kettle and a chopping board on top.
  const top = floor - 30;
  px.rect(0, top, 40, 3, INK);
  px.rect(0, top + 1, 39, 1, PAPER);
  box(px, 1, top + 3, 18, floor - top - 4);
  box(px, 19, top + 3, 19, floor - top - 4);
  px.set(15, top + 12, INK);
  px.set(23, top + 12, INK);
  px.sprite(KETTLE, 3, top - KETTLE.length);
  px.rect(22, top - 2, 15, 2, INK);
  px.line(32, top - 3, 37, top - 7);

  // Pans hanging above the counter.
  px.sprite(RAIL, 10, 82);
  drawMouse(px, floor, time, 4);
}

/** Paints the inside of an ellipse (not its outline) in the kitchen's accent colour. */
function colourInside(px: Pixels, cx: number, cy: number, rx: number, ry: number) {
  for (let y = cy - ry; y <= cy + ry; y++) {
    for (let x = cx - rx; x <= cx + rx; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 0.8) px.set(x, y, (x + y) % 3 === 0 ? INK : KITCHEN);
    }
  }
}

// ---------------------------------------------------------------- Food truck

const MENU_BOARD: Sprite = [
  "######################",
  "#;;;;;;;;;;;;;;;;;;;;#",
  "#;###;;#;;;;;;;;;###;#",
  "#;#;;;;#;;;;;;;;;#;#;#",
  "#;###;;#;;;;;;;;;###;#",
  "#;;;#;;#;;;;;;;;;#;;;#",
  "#;###;;###;;;;;;;#;;;#",
  "#;;;;;;;;;;;;;;;;;;;;#",
  "#;####;;;;;;;;;;##;;;#",
  "#;;;;;;;;;;;;;;;;;;;;#",
  "#;###;;;;;;;;;;;###;;#",
  "#;;;;;;;;;;;;;;;;;;;;#",
  "######################",
  "..#................#..",
  "..#................#..",
];

const CAR: Sprite = [
  "...#######....",
  "..#oo#oo#o#...",
  "#############.",
  "#ooooooooooo##",
  "##..######..##",
  ".#oo#....#oo#.",
];

/** A customer's head and shoulders, seen through the hatch. */
const CUSTOMER: Sprite = ["..####..", ".#oooo#.", ".#o#o##.", ".#oooo#.", "..####..", ".######.", "#oooooo#"];

function drawTruck(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Riveted panel seams.
  for (const y of [52, 66, floor - 20]) {
    px.line(left, y, right, y);
    for (let x = gridStart(left, 6, 3); x < right; x += 6) px.set(x, y + 2, INK);
  }

  // Serving hatch onto the street: buildings, a lamp post and a queue.
  const h = { x: 98, y: 66, w: 60, h: 46 };
  box(px, h.x, h.y, h.w, h.h);
  for (let i = 0; i < 6; i++) {
    const bx = h.x + 2 + i * 9;
    const top = h.y + 10 + ((i * 5) % 9);
    px.rect(bx, top, 8, h.y + h.h - top - 1, INK);
    px.fill(bx + 1, top + 1, 6, h.y + h.h - top - 2, ";");
    for (let wy = top + 3; wy < h.y + h.h - 12; wy += 5) px.rect(bx + 2, wy, 2, 2, PAPER);
  }
  const road = h.y + h.h - 10;
  px.line(h.x + 1, road, h.x + h.w - 2, road);
  const car = occasionally(time, 25, 3, 5);
  if (car !== null) px.clipped(h.x + 1, h.y + 1, h.w - 2, h.h - 2, () => px.sprite(CAR, h.x - 14 + car * (h.w + 14), road - CAR.length));
  px.line(h.x + 7, h.y + 6, h.x + 7, road);
  px.sprite(["###", "#o#", ".#."], h.x + 6, h.y + 4);
  const bob = Math.floor(time * 1.5) % 2;
  const wave = occasionally(time, 18, 2, 6);
  for (const [i, cx] of [h.x + 16, h.x + 29, h.x + 42].entries()) {
    const y = h.y + h.h - CUSTOMER.length - 1 + ((i + bob) % 2);
    px.sprite(CUSTOMER, cx, y);
    if (wave !== null && i === 1) px.line(cx + 8, y + 5, cx + 9 + (Math.floor(wave * 8) % 2), y);
  }
  // Striped awning with a scalloped edge.
  for (let i = 0; i < 64; i++) {
    const x = h.x - 2 + i;
    px.set(x, h.y - 13, INK);
    for (let y = h.y - 12; y < h.y - 4; y++) px.set(x, y, Math.floor(i / 5) % 2 ? PAPER : KITCHEN);
    px.set(x, h.y - 4, i % 5 === 0 ? PAPER : INK);
  }
  // Sometimes a pigeon lands on the awning.
  const pigeon = occasionally(time, 40, 8, 7);
  if (pigeon !== null) {
    const peck = Math.floor(pigeon * 12) % 3 === 0 ? 1 : 0;
    px.sprite(["..##.", ".#oo#", "#ooo#", ".###.", "..#.."], h.x + 40, h.y - 18 + peck);
  }
  // Counter ledge with sauces.
  px.rect(h.x - 4, h.y + h.h, h.w + 6, 3, INK);
  px.sprite([".#.", "#k#", "#k#", "###"], h.x + 2, h.y + h.h - 4);
  px.sprite([".#.", "#;#", "#;#", "###"], h.x + 54, h.y + h.h - 4);

  // Chalkboard menu and a fridge.
  px.sprite(MENU_BOARD, 8, 72);
  const fridge = { x: 0, y: floor - 48, w: 24 };
  box(px, fridge.x, fridge.y, fridge.w, 48);
  px.line(fridge.x, fridge.y + 16, fridge.x + fridge.w - 1, fridge.y + 16);
  px.line(fridge.x + fridge.w - 5, fridge.y + 4, fridge.x + fridge.w - 5, fridge.y + 11);
  px.line(fridge.x + fridge.w - 5, fridge.y + 20, fridge.x + fridge.w - 5, fridge.y + 30);
  px.rect(fridge.x + 4, fridge.y + 22, 7, 8, INK);
  px.fill(fridge.x + 5, fridge.y + 23, 5, 6, "k");
}

// ---------------------------------------------------------------- Ship's galley

const BARREL: Sprite = [
  "..##########..",
  ".#oooooooooo#.",
  "##############",
  "#oooooooooo::#",
  "#ooooooooo:::#",
  "#oooooooooo::#",
  "##############",
  "#ooooooooo:::#",
  "#oooooooooo::#",
  "#ooooooooo:::#",
  "##############",
  ".#oooooooooo#.",
  "..##########..",
];

const ROPE: Sprite = [
  "....####....",
  "..##oooo##..",
  ".#oo####oo#.",
  "#o##oooo##o#",
  "#o#o####o#o#",
  "#o#o#oo#o#o#",
  "#o#o####o#o#",
  "#o##oooo##o#",
  ".#oo####oo#.",
  "..##oooo##..",
  "....####....",
];

function drawGalley(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Plank walls between two beams.
  for (let y = floor - 10; y > 44; y -= 9) {
    for (let x = left; x < right; x++) if (((x % 7) + 7) % 7 !== 0) px.set(x, y, INK);
    for (let x = gridStart(left, 37, (y * 13) % 37); x < right; x += 37) px.line(x, y + 1, x, y + 8);
  }
  for (const bx of [44, 150]) {
    px.rect(bx, 44, 6, floor - 44, INK);
    px.fill(bx + 1, 44, 4, floor - 44, ";");
  }

  // Portholes onto the sea; now and then a gull or a whale goes by the big one.
  porthole(px, 124, 84, 12, time);
  porthole(px, 22, 86, 8, time + 1.3);
  px.clipped(116, 76, 17, 17, () => {
    const gull = occasionally(time, 30, 3, 8);
    if (gull !== null) drawBird(px, 134 - gull * 24, 78, time);
    const whale = occasionally(time, 60, 4, 9);
    if (whale !== null) {
      px.sprite(["#.#..", ".#...", ".#...", "####.", "#oo##"], 120, 87);
      if (whale < 0.6) px.sprite([".#.#.", "..#.."], 119, 83 - Math.round(whale * 4));
    }
  });
  // A drip from the deck above.
  const drip = occasionally(time, 12, 1.2, 10);
  if (drip !== null) {
    const y = 60 + drip * (floor - 61);
    if (drip < 0.95) px.sprite(["#", "#"], 157, y);
    else px.sprite(["#.#", ".#."], 156, floor - 2);
  }

  // A lantern swaying on its rope.
  const sway = Math.round(Math.sin(time * 1.2) * 2);
  px.line(96, 44, 96 + sway, 70);
  px.sprite(
    ["..###..", ".#ooo#.", "#######", "#o;o;o#", "#;o;o;#", "#o;o;o#", "#######", ".#...#."],
    93 + sway,
    71,
  );

  // Barrels and a coil of rope.
  px.sprite(BARREL, 0, floor - BARREL.length);
  px.sprite(BARREL, 14, floor - BARREL.length);
  px.sprite(BARREL, 7, floor - 2 * BARREL.length);
  px.sprite(ROPE, 136, 104);
}

function porthole(px: Pixels, cx: number, cy: number, r: number, time: number) {
  px.ellipse(cx, cy, r, r);
  px.ellipse(cx, cy, r - 3, r - 3);
  const horizon = cy + 1;
  for (let y = horizon; y <= cy + r - 4; y++) {
    for (let x = cx - r + 4; x <= cx + r - 4; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 >= (r - 3.5) ** 2) continue;
      const wave = Math.round(Math.sin(x / 2 + time * 2));
      if (y >= horizon + wave) px.set(x, y, y === horizon + wave ? INK : KITCHEN);
    }
  }
  if (r > 10) {
    const boat = cx - 4 + Math.round(Math.sin(time / 3) * 2);
    px.sprite(["..#..", ".##..", "#.#..", "#####", ".###."], boat, horizon - 4);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    px.set(cx + Math.round(Math.cos(a) * (r - 1.5)), cy + Math.round(Math.sin(a) * (r - 1.5)), INK);
  }
}

// ---------------------------------------------------------------- Castle kitchen

const BANNER: Sprite = [
  "##################",
  "..#kkkkkkkkkkkk#..",
  "..#kkkkkkkkkkkk#..",
  "..#kkk######kkk#..",
  "..#kkk#oooo#kkk#..",
  "..#kk#oooooo#kk#..",
  "..#kk#oooooo#kk#..",
  "..#kkk######kkk#..",
  "..#kkkkkkkkkkkk#..",
  "..#kkkkkkkkkkkk#..",
  "..#kkkkk##kkkkk#..",
  "..#kkkk#..#kkkk#..",
  "..#kkk#....#kkk#..",
  "..#kk#......#kk#..",
  "..#k#........#k#..",
  "..##..........##..",
];

const HAM: Sprite = [
  "..###..",
  ".#ooo#.",
  "#ooooo#",
  "#oo:oo#",
  "#o:::o#",
  ".#:::#.",
  "..###..",
  "...#...",
  "..#.#..",
];

const SHIELD: Sprite = [
  "##############",
  "#kkkkkk#ooooo#",
  "#kkkkkk#ooooo#",
  "##############",
  "#::::::#kkkkk#",
  "#::::::#kkkkk#",
  ".#:::::#kkkk#.",
  "..#::::#kkk#..",
  "...#:::#kk#...",
  "....#::#k#....",
  ".....####.....",
];

function drawCastle(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Stone blocks, drawn with dotted mortar so they stay behind everything.
  for (let row = 0, y = 50; y < floor - 2; row++, y += 8) {
    for (let x = gridStart(left, 2); x < right; x += 2) px.set(x, y, INK);
    for (let x = gridStart(left, 14, row % 2 ? 7 : 0); x < right; x += 14) {
      for (let dy = 2; dy < 8; dy += 2) px.set(x, y + dy, INK);
    }
  }

  // Arched window onto mountains, with a dragon far away.
  const w = { x: 108, y: 58, w: 40, h: 52 };
  const cx = w.x + w.w / 2;
  px.ellipse(cx, w.y + 16, w.w / 2 + 4, 16, () => true);
  px.rect(w.x - 4, w.y + 16, w.w + 9, w.h - 16, INK);
  px.fill(w.x - 3, w.y + 16, w.w + 7, w.h - 16, ":");
  px.ellipse(cx, w.y + 16, w.w / 2, 13);
  px.rect(w.x, w.y + 16, w.w + 1, w.h - 16, PAPER);
  px.line(w.x, w.y + 16, w.x, w.y + w.h - 1);
  px.line(w.x + w.w, w.y + 16, w.x + w.w, w.y + w.h - 1);
  for (let x = w.x; x <= w.x + w.w; x++) {
    const peak = w.y + 34 - Math.abs(((x * 5) % 22) - 11) + Math.abs(((x * 3) % 14) - 7);
    px.set(x, peak, INK);
    for (let y = peak + 1; y < w.y + w.h; y++) if ((x + y) % 3 === 0) px.set(x, y, INK);
  }
  const dragon = occasionally(time, 30, 10, 11);
  if (dragon !== null) {
    const flap = Math.floor(time * 3) % 2;
    const sprite = flap ? ["#...#", ".#.#.", "..#..", ".###.", "....#"] : [".....", "#####", "..#..", ".###.", "....#"];
    px.clipped(w.x + 1, w.y + 4, w.w - 1, w.h - 5, () =>
      px.sprite(sprite, w.x - 6 + dragon * (w.w + 8), w.y + 14 + Math.round(Math.sin(dragon * 6) * 3)),
    );
  }
  px.line(cx, w.y + 3, cx, w.y + w.h - 1);
  px.rect(w.x - 6, w.y + w.h, w.w + 13, 4, INK);
  px.fill(w.x - 5, w.y + w.h + 1, w.w + 11, 2, ":");

  // Banner, a torch and hams hanging from a beam.
  px.sprite(BANNER, 4, 60);
  torch(px, 34, 92, time);
  px.rect(58, 58, 40, 3, INK);
  for (const [i, hx] of [60, 74, 88].entries()) {
    const len = 2 + (i % 2) * 4;
    px.line(hx + 3, 61, hx + 3, 61 + len);
    px.sprite(HAM, hx, 61 + len);
  }
  px.sprite(SHIELD, 2, floor - SHIELD.length);
  drawMouse(px, floor, time, 12);
}

function torch(px: Pixels, x: number, y: number, time: number) {
  px.sprite(["#######", ".#ooo#.", "..#o#..", "..#o#..", "..#o#..", "...#..."], x, y);
  const frames: Sprite[] = [
    ["...#...", "..#:#..", ".#:o:#.", ".#o:o#."],
    ["..#....", "..#:#..", ".#:o#..", ".#o:o#."],
    ["....#..", "..#:#..", "..#o:#.", ".#o:o#."],
  ];
  px.sprite(frames[Math.floor(time * 6) % 3], x, y - 4);
}

// ---------------------------------------------------------------- Mountain cabin

const ANTLERS: Sprite = [
  "#.#.......#.#",
  "#.#.#...#.#.#",
  ".###.#.#.###.",
  "...###.###...",
  ".....###.....",
  "....#ooo#....",
  "....#####....",
];

const DEER: Sprite = ["#.#......", ".#.......", "###......", "#o######.", ".#oooooo#", ".#######.", ".#.#..#.#"];

function drawCabin(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Log walls with a few knots.
  for (let y = 51; y < floor - 2; y += 7) {
    px.line(left, y, right, y);
    for (let x = gridStart(left, 29, (y * 11) % 29); x < right; x += 29) px.sprite([".#.", "#o#", ".#."], x, y + 2);
  }

  // Window onto snowy peaks and pines, with snow falling and now and then a deer.
  const w = { x: 108, y: 60, w: 42, h: 36 };
  box(px, w.x, w.y, w.w, w.h);
  px.clipped(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => {
    for (let x = w.x; x < w.x + w.w; x++) {
      const peak = w.y + 22 - Math.max(0, 12 - Math.abs(x - (w.x + 14))) + Math.max(0, 4 - Math.abs(x - (w.x + 32)) / 2);
      px.set(x, Math.round(peak), INK);
    }
    for (const tx of [w.x + 4, w.x + 30, w.x + 37]) px.sprite(["..#..", ".#:#.", "#:::#", ".#:#.", "#:::#", "..#.."], tx, w.y + 26);
    const deer = occasionally(time, 45, 8, 13);
    if (deer !== null) px.sprite(DEER, w.x + w.w - deer * (w.w + 10), w.y + w.h - DEER.length - 2);
    for (let i = 0; i < 14; i++) {
      const x = w.x + ((i * 37 + Math.round(Math.sin(time + i) * 2)) % w.w);
      const y = w.y + ((i * 53 + Math.floor(time * (6 + (i % 3) * 2))) % w.h);
      px.set(x, y, PAPER);
      px.set(x + 1, y, INK);
    }
  });
  px.line(w.x + w.w / 2, w.y, w.x + w.w / 2, w.y + w.h - 1);
  px.rect(w.x - 3, w.y + w.h, w.w + 6, 3, INK);

  // Stone fireplace with a crackling fire, sparks now and then, and antlers above.
  const f = { x: 0, y: floor - 48, w: 38 };
  box(px, f.x, f.y, f.w, 48);
  for (let y = f.y + 4; y < floor; y += 6) {
    for (let x = f.x + ((y / 6) % 2 ? 2 : 6); x < f.x + f.w - 2; x += 9) px.sprite(["####", "#;;#", "####"], x, y);
  }
  px.rect(f.x - 2, f.y, f.w + 4, 3, INK);
  const mouth = { x: f.x + 8, y: f.y + 18, w: 22 };
  px.ellipse(mouth.x + mouth.w / 2, mouth.y + 4, mouth.w / 2, 6);
  px.fill(mouth.x + 1, mouth.y + 4, mouth.w - 1, floor - mouth.y - 4, "o");
  px.line(mouth.x, mouth.y + 4, mouth.x, floor - 1);
  px.line(mouth.x + mouth.w, mouth.y + 4, mouth.x + mouth.w, floor - 1);
  const flames = FIRE[Math.floor(time * 5) % 2].map((row) => row.replaceAll(":", "k"));
  px.sprite(flames, mouth.x + 3, floor - flames.length);
  const spark = occasionally(time, 8, 1.5, 14);
  if (spark !== null) px.set(mouth.x + 11 + Math.round(Math.sin(spark * 9) * 2), floor - 8 - Math.round(spark * 10), KITCHEN);
  px.sprite(ANTLERS, f.x + 12, f.y - ANTLERS.length - 1);

  // Skis leaning on the wall.
  px.line(100, floor - 1, 94, floor - 40);
  px.line(103, floor - 1, 97, floor - 40);
  drawMouse(px, floor, time, 15);
}

// ---------------------------------------------------------------- Space station

const ASTRONAUT: Sprite = [".####.", "#oooo#", "#o::o#", "#oooo#", ".####.", "#oooo#", "#oooo#", ".#..#."];

function drawSpace(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Panelled walls with rivets, and a run of pipes.
  for (let y = 52; y < floor - 4; y += 20) {
    for (let x = gridStart(left, 32); x < right; x += 32) {
      px.line(x, y, x + 30, y);
      px.line(x, y, x, y + 18);
      for (const [dx, dy] of [[2, 2], [28, 2], [2, 16], [28, 16]]) px.set(x + dx, y + dy, INK);
    }
  }
  px.rect(left, 56, right - left, 2, INK);
  px.rect(left, 59, right - left, 1, INK);
  for (let x = gridStart(left, 40, 12); x < right; x += 40) px.rect(x, 54, 4, 8, INK);

  // Viewport onto a ringed planet and the stars.
  const v = { cx: 126, cy: 86, r: 22 };
  px.ellipse(v.cx, v.cy, v.r + 3, v.r + 3);
  px.ellipse(v.cx, v.cy, v.r, v.r, () => true);
  const inside = (x: number, y: number) => (x - v.cx) ** 2 + (y - v.cy) ** 2 < (v.r - 1) ** 2;
  for (let y = v.cy - v.r; y <= v.cy + v.r; y++) {
    for (let x = v.cx - v.r; x <= v.cx + v.r; x++) if (inside(x, y)) px.set(x, y, INK);
  }
  for (let i = 0; i < 18; i++) {
    const x = v.cx - v.r + ((i * 29) % (2 * v.r));
    const y = v.cy - v.r + ((i * 47) % (2 * v.r));
    if (inside(x, y) && (Math.floor(time * 2 + i) % 7 !== 0)) px.set(x, y, PAPER);
  }
  // A ringed planet: shaded on its night side, the ring passing behind it at the back.
  const planet = { x: v.cx - 5, y: v.cy + 5, r: 8 };
  for (let y = -planet.r; y <= planet.r; y++) {
    for (let x = -planet.r; x <= planet.r; x++) {
      if (x * x + y * y > planet.r ** 2 || !inside(planet.x + x, planet.y + y)) continue;
      const night = x + y > 5 && (x + y) % 2 === 0;
      px.set(planet.x + x, planet.y + y, night ? INK : KITCHEN);
    }
  }
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const x = Math.round(Math.cos(a) * 14);
    const y = Math.round(Math.sin(a) * 3 - Math.cos(a) * 2);
    const behind = Math.sin(a) < 0 && x * x + y * y <= planet.r ** 2;
    if (!behind && inside(planet.x + x, planet.y + y)) px.set(planet.x + x, planet.y + y, PAPER);
  }
  const comet = occasionally(time, 20, 1.2, 16);
  if (comet !== null) {
    const x = v.cx + 14 - comet * 30;
    const y = v.cy - 14 + comet * 10;
    for (let i = 0; i < 4; i++) if (inside(x + i, y - i / 3)) px.set(x + i, y - Math.round(i / 3), PAPER);
  }
  const astronaut = occasionally(time, 70, 14, 17);
  if (astronaut !== null) {
    const ax = v.cx - v.r + astronaut * (2 * v.r + 6) - 6;
    const ay = v.cy - 14 + Math.round(Math.sin(astronaut * 5) * 3);
    ASTRONAUT.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        if (row[dx] !== "." && inside(ax + dx, ay + dy)) px.set(ax + dx, ay + dy, row[dx] === "#" ? PAPER : row[dx] === ":" ? KITCHEN : INK);
      }
    });
  }

  // Console with a screen and blinking lights.
  const c = { x: 2, y: floor - 34, w: 40 };
  box(px, c.x, c.y, c.w, 34);
  box(px, c.x + 4, c.y + 4, 20, 12);
  for (let y = c.y + 6; y < c.y + 15; y += 2) px.line(c.x + 6, y, c.x + 6 + ((y * 7 + Math.floor(time * 2)) % 14), y);
  for (let i = 0; i < 4; i++) {
    const on = Math.floor(time * 2 + i * 1.7) % 3 !== 0;
    px.sprite(on ? ["###", "#k#", "###"] : ["###", "#o#", "###"], c.x + 27 + (i % 2) * 6, c.y + 4 + Math.floor(i / 2) * 6);
  }
  for (let x = c.x + 4; x < c.x + c.w - 4; x += 5) px.sprite(["###", "#;#", "###"], x, c.y + 22);
}

// ---------------------------------------------------------------- Landscape wings

const STOOL: Sprite = ["########", ".#....#.", ".#....#.", ".#....#.", ".######.", ".#....#.", ".#....#."];
const BOWL: Sprite = ["#:::::#", ".#ooo#.", "..###.."];

/**
 * Scenery beside the kitchen for the panorama layout: a small table with a stool and a picture on
 * the left, a pantry shelf on the right. Coordinates run from -40 to 0 and from 160 to 200.
 */
export function drawWings(px: Pixels, floor: number, time: number) {
  // A small table with a steaming bowl, a stool and a picture of a pot.
  const table = { x: -30, w: 24, top: floor - 16 };
  px.rect(table.x, table.top, table.w, 3, INK);
  px.rect(table.x + 1, table.top + 1, table.w - 2, 1, PAPER);
  px.line(table.x + 3, table.top + 3, table.x + 3, floor - 1);
  px.line(table.x + table.w - 4, table.top + 3, table.x + table.w - 4, floor - 1);
  px.sprite(BOWL, table.x + 9, table.top - 3);
  px.set(table.x + 12, table.top - 5 - (Math.floor(time * 3) % 4), INK);
  px.sprite(STOOL, -40, floor - STOOL.length);
  box(px, -34, 74, 22, 18);
  px.ellipse(-23, 85, 6, 4);
  px.line(-29, 81, -17, 81);

  // Pantry shelf with jars.
  const shelf = { x: 166, w: 30, top: 74 };
  px.line(shelf.x, shelf.top, shelf.x, floor - 1);
  px.line(shelf.x + shelf.w, shelf.top, shelf.x + shelf.w, floor - 1);
  for (const [i, y] of [shelf.top, shelf.top + 22, shelf.top + 44].entries()) {
    px.line(shelf.x, y, shelf.x + shelf.w, y);
    for (let j = 0; j < 3; j++) px.sprite(JAR, shelf.x + 3 + j * 9 + (i % 2) * 3, y - JAR.length);
  }
  px.line(shelf.x, floor - 1, shelf.x + shelf.w, floor - 1);
}
