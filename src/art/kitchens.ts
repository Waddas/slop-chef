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
    case "diner":
      return drawDiner(px, floor, time);
    case "ramen":
      return drawRamen(px, floor, time);
    case "tiki":
      return drawTiki(px, floor, time);
    case "train":
      return drawTrain(px, floor, time);
    case "manor":
      return drawManor(px, floor, time);
    case "lab":
      return drawLab(px, floor, time);
    case "lair":
      return drawLair(px, floor, time);
    case "server":
      return drawServer(px, floor, time);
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

// ---------------------------------------------------------------- 50s diner

const DINER_CAR: Sprite = [
  ".....######.......",
  "....#oo#ooo#......",
  "...#ooo#oooo#.....",
  "#################.",
  "#kkkkkkkkkkkkkkkk#",
  "#kkk#####kkkkkk###",
  ".##oo#########oo#.",
  "...##.........##..",
];

const NOTE: Sprite = ["..##", "..#.", "..#.", "###.", "##.."];

const LETTERS: Record<string, Sprite> = {
  E: ["####", "#...", "###.", "#...", "####"],
  A: [".##.", "#..#", "####", "#..#", "#..#"],
  T: ["####", ".#..", ".#..", ".#..", ".#.."],
};

function drawDiner(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // A neon trim band, atomic-age starbursts on the wall, and a checkered band of tiles.
  px.line(left, 51, right, 51);
  px.rect(left, 52, right - left, 2, KITCHEN);
  px.line(left, 54, right, 54);
  for (let row = 0, y = 62; y < floor - 26; row++, y += 14) {
    for (let x = gridStart(left, 22, row % 2 ? 11 : 0); x < right; x += 22) px.sprite(["#.#", ".#.", "#.#"], x, y);
  }
  for (const y of [floor - 20, floor - 18]) px.line(left, y, right, y);
  for (let row = 0; row < 4; row++) {
    for (let x = gridStart(left, 8, (row % 2) * 4); x < right; x += 8) px.fill(x, floor - 17 + row * 4, 4, 4, ":");
  }

  // Window onto the car park; now and then a car pulls in, waits and drives off.
  const w = { x: 102, y: 66, w: 54, h: 42 };
  box(px, w.x, w.y, w.w, w.h);
  const ground = w.y + w.h - 8;
  for (let x = w.x + 1; x < w.x + w.w - 1; x++) {
    const hill = w.y + 22 + Math.round(Math.sin(x / 9) * 2 + Math.sin(x / 4) * 0.6);
    px.set(x, hill, INK);
    for (let y = hill + 3; y < ground - 2; y += 3) if ((x + y) % 6 === 0) px.set(x, y, INK);
  }
  box(px, w.x + 32, w.y + 6, 18, 9);
  px.line(w.x + 36, w.y + 15, w.x + 36, w.y + 21);
  px.line(w.x + 46, w.y + 15, w.x + 46, w.y + 21);
  px.fill(w.x + 34, w.y + 8, 14, 2, "k");
  px.line(w.x + 34, w.y + 12, w.x + 44, w.y + 12);
  px.line(w.x + 1, ground, w.x + w.w - 2, ground);
  for (let x = w.x + 3; x < w.x + w.w - 2; x += 6) px.set(x, ground + 3, INK);
  px.line(w.x + 9, ground, w.x + 9, w.y + 12);
  px.sprite(["#####", "#ooo#", ".#.#."], w.x + 7, w.y + 10);
  const car = occasionally(time, 45, 14, 18);
  if (car !== null) {
    const parked = w.x + 22;
    const x = car < 0.25 ? w.x + w.w + (parked - w.x - w.w) * (car / 0.25) : car < 0.75 ? parked : parked - ((car - 0.75) / 0.25) * 44;
    px.clipped(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => px.sprite(DINER_CAR, Math.round(x), ground - DINER_CAR.length + 1));
  }
  px.line(w.x + w.w / 2, w.y, w.x + w.w / 2, ground);
  px.rect(w.x - 2, w.y + w.h, w.w + 4, 3, INK);

  // A neon EAT sign above the window that flickers now and then.
  const flicker = occasionally(time, 20, 1.5, 19);
  const off = flicker !== null && Math.floor(flicker * 9) % 2 === 0;
  for (const [i, letter] of ["E", "A", "T"].entries()) {
    const sprite = LETTERS[letter].map((row) => row.replaceAll("#", off && i === 1 ? ";" : "k"));
    px.sprite(sprite, w.x + 15 + i * 9, w.y - 8);
  }

  // A wall clock.
  const clock = { x: 44, y: 74 };
  px.ellipse(clock.x, clock.y, 7, 7);
  px.ellipse(clock.x, clock.y, 5, 5);
  const minute = time / 6;
  px.line(clock.x, clock.y, clock.x + Math.round(Math.sin(minute) * 4), clock.y - Math.round(Math.cos(minute) * 4));
  px.line(clock.x, clock.y, clock.x + 2, clock.y);

  // A jukebox, puffing out notes now and then.
  const j = { x: 2, w: 24, top: floor - 42 };
  px.ellipse(j.x + j.w / 2, j.top + 10, j.w / 2, 10);
  px.rect(j.x, j.top + 10, j.w + 1, floor - j.top - 10, INK);
  px.fill(j.x + 1, j.top + 10, j.w - 1, floor - j.top - 11, "o");
  px.ellipse(j.x + j.w / 2, j.top + 11, j.w / 2 - 4, 7);
  for (let y = j.top + 8; y < j.top + 16; y += 2) px.line(j.x + 6, y, j.x + j.w - 6, y);
  const glow = Math.floor(time * 3) % 2;
  for (let y = j.top + 20; y < floor - 4; y += 3) {
    px.set(j.x + 2, y + glow, KITCHEN);
    px.set(j.x + j.w - 2, y + 1 - glow, KITCHEN);
  }
  box(px, j.x + 5, j.top + 22, j.w - 9, 10);
  for (let x = j.x + 7; x < j.x + j.w - 5; x += 2) px.line(x, j.top + 24, x, j.top + 29, KITCHEN);
  const tune = occasionally(time, 16, 4, 20);
  if (tune !== null) {
    px.sprite(NOTE, j.x + 16 + Math.round(Math.sin(tune * 8) * 2), j.top - 4 - Math.round(tune * 14));
    if (tune > 0.3) px.sprite(NOTE, j.x + 4 + Math.round(Math.sin(tune * 7) * 2), j.top - 2 - Math.round((tune - 0.3) * 14));
  }

  // A stool by the jukebox.
  px.rect(30, floor - 18, 9, 2, INK);
  px.fill(31, floor - 19, 7, 1, "k");
  px.line(34, floor - 16, 34, floor - 1);
  px.line(31, floor - 1, 37, floor - 1);
}

// ---------------------------------------------------------------- Night ramen stall

const LANTERN: Sprite = [
  "...###...",
  ".#######.",
  "#kkkkkkk#",
  "#k#####k#",
  "#kkkkkkk#",
  "#kkkkkkk#",
  "#k#####k#",
  "#kkkkkkk#",
  ".#######.",
  "...###...",
  "....#....",
  "...#.#...",
];

const SCOOTER: Sprite = [
  "......##......",
  ".......#......",
  "..#####.#.....",
  ".#kkkkk###....",
  "##########....",
  "#oo#....#oo#..",
  ".##......##...",
];

const BOWL_STACK: Sprite = [
  "#ooooooo#",
  ".#######.",
  "#ooooooo#",
  ".#######.",
  "#ooooooo#",
  ".#######.",
];

const STRAY: Sprite = ["#...#", "##.##", "#####", "#o#o#", "#####"];

function drawRamen(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // The night street behind the stall: rooftops with lit windows, and a curb.
  const curb = floor - 28;
  // Drawn dotted, so the stall stands out in front.
  for (let x = gridStart(left, 16, 4); x < right; x += 16) {
    const top = 70 + Math.round(hash(Math.floor(x / 16) + 40) * 18);
    for (let dx = 0; dx <= 14; dx += 2) px.set(x + dx, top, INK);
    for (let y = top; y < curb; y += 2) {
      px.set(x, y, INK);
      px.set(x + 14, y, INK);
    }
    for (let wy = top + 4; wy < curb - 4; wy += 6) {
      for (let wx = x + 3; wx < x + 12; wx += 5) if (hash(wx * 7 + wy) > 0.65) px.sprite(["kk"], wx, wy);
    }
  }
  px.line(left, curb, right, curb);
  const scooter = occasionally(time, 35, 4, 21);
  if (scooter !== null) px.sprite(SCOOTER, Math.round(left - 14 + scooter * (right - left + 14)), curb - SCOOTER.length);

  // Now and then a shower of rain.
  const rain = occasionally(time, 60, 20, 22);
  if (rain !== null) {
    for (let i = 0; i < 40; i++) {
      const x = left + ((i * 47) % (right - left)) - Math.floor(time * 20 + i * 3) % 6;
      const y = 60 + ((i * 31 + Math.floor(time * 60)) % (curb - 62));
      px.set(x, y, INK);
      px.set(x - 1, y + 1, INK);
    }
  }

  // The stall's counter front: wooden slats.
  for (let x = gridStart(left, 6); x < right; x += 6) px.line(x, curb + 2, x, floor - 1);
  px.rect(left, curb + 1, right - left, 2, INK);

  // Roof beam and a cloth curtain with the shop's mark on every other panel.
  px.rect(left, 47, right - left, 3, INK);
  for (let x = gridStart(left, 14); x < right; x += 14) {
    const sway = Math.round(Math.sin(time * 1.4 + x / 20) * 0.6);
    box(px, x, 50, 13, 14 + sway);
    if (Math.floor(x / 14) % 2 === 0) {
      px.ellipse(x + 6, 56, 3, 3);
      px.set(x + 6, 56, KITCHEN);
    }
  }

  // Paper lanterns swaying from the beam.
  for (const [i, lx] of [44, 148].entries()) {
    const sway = Math.round(Math.sin(time * 1.1 + i * 2) * 1.5);
    px.line(lx + 4, 64, lx + 4 + sway, 67);
    px.sprite(LANTERN, lx + sway, 68);
  }

  // A tall shop flag, and a stack of bowls a stray cat peeks out from behind.
  px.line(34, 72, 34, floor - 1);
  px.rect(35, 74, 8, 30, INK);
  px.fill(36, 75, 6, 28, "k");
  for (let y = 78; y < 100; y += 6) px.line(37, y, 40, y + 2, INK);
  px.rect(2, floor - 14, 22, 14, INK);
  px.fill(3, floor - 13, 20, 13, "o");
  px.line(2, floor - 9, 23, floor - 9);
  px.sprite(BOWL_STACK, 6, floor - 14 - BOWL_STACK.length);
  const cat = occasionally(time, 40, 6, 23);
  if (cat !== null) {
    const peek = Math.min(1, cat * 4, (1 - cat) * 4);
    px.sprite(STRAY, 24, floor - 14 - Math.round(peek * 4));
  }
}

// ---------------------------------------------------------------- Beach tiki bar

const TOTEM: Sprite = [
  ".##########.",
  "#oooooooooo#",
  "#o###oo###o#",
  "#o#k#oo#k#o#",
  "#o###oo###o#",
  "#ooooo#oooo#",
  "#oooo##oooo#",
  "#o########o#",
  "#o#oooooo#o#",
  "#o########o#",
  "#oooooooooo#",
  "############",
  "#;;;;;;;;;;#",
  "#;;;;;;;;;;#",
  "#;;;;;;;;;;#",
  "############",
];

const CRAB: readonly Sprite[] = [
  ["#.....#", "##...##", ".#####.", "#k#k#k#", ".#####.", "#.#.#.#"],
  ["#.....#", "##...##", ".#####.", "#k#k#k#", ".#####.", ".#.#.#."],
];

const SURFER: Sprite = ["..##..", "..##..", ".####.", "#.##.#", "..##..", ".#..#.", "######"];

const COCONUT: Sprite = ["...k...", "..kkk..", "....#..", ".####.", "#oooo#", "#o:oo#", ".####."];

function drawTiki(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // The sea at sunset, seen past the bar: the sun on the horizon, rolling waves and a surfer now and then.
  const horizon = 92;
  const sand = floor - 26;
  px.line(left, horizon, right, horizon);
  const sun = { x: 128, r: 9 };
  for (let y = horizon - sun.r; y < horizon; y++) {
    for (let x = sun.x - sun.r; x <= sun.x + sun.r; x++) {
      const d = (x - sun.x) ** 2 + (y - horizon) ** 2;
      if (d <= sun.r ** 2) px.set(x, y, d >= (sun.r - 1) ** 2 ? INK : KITCHEN);
    }
  }
  for (let y = horizon + 4; y < sand - 2; y += 5) {
    for (let x = left; x < right; x++) {
      const crest = Math.round(Math.sin(x / 4 + time * 2 + y) * 1.2);
      if ((x + y * 3) % 9 < 4) px.set(x, y + crest, INK);
    }
  }
  const surf = occasionally(time, 40, 7, 24);
  if (surf !== null) px.sprite(SURFER, Math.round(right - surf * (right - left + 8)), horizon + 6 + Math.round(Math.sin(surf * 10)));
  px.line(left, sand, right, sand);

  // Bamboo below the bar top.
  for (let x = gridStart(left, 6); x < right; x += 6) {
    px.line(x, sand + 2, x, floor - 1);
    for (let y = sand + 6 + (x % 4); y < floor - 2; y += 9) px.line(x - 1, y, x + 1, y);
  }
  px.rect(left, sand + 1, right - left, 2, INK);

  // A thatched roof fringe, and a string of lights under it.
  for (let x = left; x < right; x++) {
    const tip = 54 + ((x * 7) % 5);
    px.set(x, 46, INK);
    for (let y = 47; y < tip; y++) if ((x + Math.floor(y / 3)) % 3 === 0) px.set(x, y, INK);
    px.set(x, tip, INK);
  }
  for (let x = 30; x < 104; x++) {
    const y = 62 + Math.round(Math.sin(((x - 30) / 74) * Math.PI) * 6);
    px.set(x, y, INK);
    if ((x - 30) % 9 === 4) px.sprite(Math.floor(time * 2 + x) % 4 === 0 ? ["#", "o"] : ["#", "k"], x, y + 1);
  }

  // A palm tree leaning over the bar.
  const trunk = { x: 150, top: 70 };
  for (let y = trunk.top; y < sand; y++) {
    const x = trunk.x + Math.round(((sand - y) / (sand - trunk.top)) ** 2 * -6);
    px.set(x, y, INK);
    px.set(x + 3, y, INK);
    if (y % 4 === 0) px.line(x + 1, y, x + 2, y);
  }
  for (const [dx, dy, len] of [[-14, 4, 14], [12, 6, 12], [-8, -4, 10], [8, -3, 10]]) {
    const sway = Math.sin(time * 1.3 + dx) * 1;
    for (let i = 0; i <= len; i++) {
      const t = i / len;
      const x = trunk.x - 4 + Math.round(dx * t);
      const y = trunk.top + Math.round(dy * t + t * t * 6 + sway * t);
      px.set(x, y, INK);
      if (i % 2 === 0) px.set(x, y + 1, KITCHEN);
    }
  }

  // A tiki totem and a coconut drink on a little shelf.
  px.sprite(TOTEM, 2, floor - TOTEM.length);
  px.rect(18, floor - 22, 16, 2, INK);
  px.line(20, floor - 20, 20, floor - 1);
  px.line(32, floor - 20, 32, floor - 1);
  px.sprite(COCONUT, 22, floor - 22 - COCONUT.length);

  // Now and then a crab scuttles across, sideways.
  const crab = occasionally(time, 50, 8, 25);
  if (crab !== null) px.sprite(CRAB[Math.floor(time * 8) % 2], Math.round(left + crab * (right - left)), floor - 6);
}

// ---------------------------------------------------------------- Train dining car

const SUITCASE: Sprite = ["...##...", "..#..#..", "########", "#kkkkkk#", "#k#kk#k#", "#kkkkkk#", "########"];
const TREE: Sprite = ["..###..", ".#:::#.", "#:::::#", "#:::::#", ".#:::#.", "..###..", "...#...", "...#..."];
const FARMHOUSE: Sprite = ["....#.....", "...#o#....", "..#ooo#.##", ".#ooooo#k#", "#########.", ".#o#oo#o#.", ".#o#oo#o#.", ".#########"];
const TABLE_LAMP: Sprite = ["..###..", ".#kkk#.", "#kkkkk#", "#######", "...#...", "...#...", "..###.."];

function drawTrain(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Wood panelling below a brass rail, and a ceiling strip with lamps.
  px.line(left, 48, right, 48);
  for (let x = gridStart(left, 30, 18); x < right; x += 30) px.sprite(["#####", ".#o#.", "..#.."], x, 49);
  for (let x = gridStart(left, 32, 8); x < right; x += 32) for (let y = 52; y < floor - 25; y += 2) px.set(x, y, INK);
  for (const y of [floor - 24, floor - 22]) px.line(left, y, right, y);
  for (let x = gridStart(left, 8); x < right; x += 8) {
    px.line(x, floor - 20, x, floor - 1);
    if (Math.floor(x / 8) % 3 === 0) px.set(x + 4, floor - 12, INK);
  }

  // The window, with the countryside rushing past: hills, trees and telegraph poles.
  const w = { x: 98, y: 66, w: 58, h: 36 };
  box(px, w.x, w.y, w.w, w.h);
  px.clipped(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => {
    for (let x = w.x; x < w.x + w.w; x++) {
      const hill = w.y + 16 + Math.round(Math.sin((x + time * 6) / 11) * 3 + Math.sin((x + time * 6) / 5) * 1);
      px.set(x, hill, INK);
      for (let y = hill + 3; y < w.y + w.h; y += 3) if ((x + y) % 5 === 0) px.set(x, y, INK);
    }
    const house = w.x + w.w - ((time * 8) % (w.w + 60));
    px.sprite(FARMHOUSE, Math.round(house), w.y + 12);
    for (let i = 0; i < 3; i++) {
      const x = w.x + w.w - ((time * 30 + i * 23) % (w.w + 10));
      px.sprite(TREE, Math.round(x), w.y + w.h - TREE.length - 3);
    }
    const pole = w.x + w.w - ((time * 90) % (w.w + 60));
    px.line(Math.round(pole), w.y + 2, Math.round(pole), w.y + w.h);
    px.line(Math.round(pole) - 3, w.y + 5, Math.round(pole) + 3, w.y + 5);
    const station = occasionally(time, 70, 3, 26);
    if (station !== null) {
      const x = Math.round(w.x + w.w - station * (w.w + 80));
      px.rect(x, w.y + w.h - 10, 80, 9, INK);
      px.fill(x + 1, w.y + w.h - 9, 78, 7, ";");
      for (const sx of [x + 16, x + 52]) {
        box(px, sx, w.y + 6, 14, 8);
        px.fill(sx + 2, w.y + 8, 10, 4, "k");
        px.line(sx + 7, w.y + 14, sx + 7, w.y + w.h - 10);
      }
    }
    const tunnel = occasionally(time, 40, 3, 27);
    if (tunnel !== null) px.fill(w.x, w.y, w.w, w.h, ":");
  });
  px.line(w.x + w.w / 2, w.y, w.x + w.w / 2, w.y + w.h - 1);
  px.rect(w.x - 2, w.y + w.h, w.w + 4, 3, INK);
  // Luggage rack above the window, with suitcases.
  px.line(w.x - 4, 58, w.x + w.w + 4, 58);
  px.line(w.x - 4, 61, w.x + w.w + 4, 61);
  for (let x = w.x - 2; x < w.x + w.w + 4; x += 4) px.set(x, 60, INK);
  px.sprite(SUITCASE, w.x + 6, 58 - SUITCASE.length);
  px.sprite(SUITCASE, w.x + 36, 58 - SUITCASE.length);

  // A dining table with a white cloth and a lamp, by a small window of its own.
  box(px, 6, 70, 22, 18);
  px.clipped(7, 71, 20, 16, () => {
    for (let x = 7; x < 27; x++) px.set(x, 80 + Math.round(Math.sin((x + time * 6) / 6) * 2), INK);
    const pole = 27 - ((time * 90 + 30) % 80);
    px.line(Math.round(pole), 71, Math.round(pole), 87);
  });
  const table = { x: 4, top: floor - 20, w: 30 };
  px.rect(table.x, table.top, table.w, 2, INK);
  px.fill(table.x + 1, table.top + 2, table.w - 2, 6, "o");
  px.line(table.x, table.top + 2, table.x + 2, table.top + 8);
  px.line(table.x + table.w - 1, table.top + 2, table.x + table.w - 3, table.top + 8);
  px.line(table.x + 2, table.top + 8, table.x + table.w - 3, table.top + 8);
  px.line(table.x + table.w / 2, table.top + 9, table.x + table.w / 2, floor - 1);
  px.sprite(TABLE_LAMP, table.x + 4, table.top - TABLE_LAMP.length);
  px.sprite(["#ooo#", "#ooo#", ".###."], table.x + 18, table.top - 3);
}

// ---------------------------------------------------------------- Haunted manor

const GHOST: Sprite = [
  "..####..",
  ".#oooo#.",
  "#oo#o#o#",
  "#oooooo#",
  "#oo##oo#",
  "#oooooo#",
  "#oooooo#",
  "#o#oo#o#",
  ".#.##.#.",
];

const BAT: readonly Sprite[] = [
  ["#.....#", "##.#.##", ".#####.", "...#..."],
  [".......", "..#.#..", "#######", "#..#..#"],
];

const CANDLE_FLAME: readonly Sprite[] = [
  ["..#..", ".#k#.", ".#k#.", "#kkk#", ".###."],
  [".#...", ".#k#.", "#kk#.", "#kkk#", ".###."],
  ["...#.", ".#k#.", ".#kk#", "#kkk#", ".###."],
];

function drawManor(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Damask wallpaper above dark panelling.
  for (let row = 0, y = 52; y < floor - 26; row++, y += 10) {
    for (let x = gridStart(left, 14, row % 2 ? 7 : 0); x < right; x += 14) px.sprite(["..#..", ".#.#.", "#.:.#", ".#.#.", "..#.."], x, y);
  }
  px.line(left, floor - 22, right, floor - 22);
  px.line(left, floor - 20, right, floor - 20);
  for (let x = gridStart(left, 16); x < right; x += 16) {
    box(px, x + 2, floor - 17, 12, 13);
    px.fill(x + 3, floor - 16, 10, 11, ";");
  }

  // A pointed window: the full moon, drifting clouds, and now and then a flurry of bats.
  const w = { x: 110, y: 62, w: 38, h: 46 };
  const cx = w.x + w.w / 2;
  let prev: [number, number] | undefined;
  for (let y = w.y; y < w.y + w.h; y++) {
    const half = y < w.y + 16 ? Math.round((w.w / 2) * Math.sqrt(1 - ((w.y + 16 - y) / 16) ** 2)) : w.w / 2;
    const x0 = Math.round(cx - half);
    const x1 = Math.round(cx + half);
    px.line(x0, y, x1, y, PAPER);
    px.line(prev?.[0] ?? x0, y - 1, x0, y);
    px.line(prev?.[1] ?? x1, y - 1, x1, y);
    prev = [x0, x1];
  }
  px.line(w.x, w.y + w.h, w.x + w.w, w.y + w.h);
  px.ellipse(cx + 6, w.y + 16, 7, 7);
  px.set(cx + 4, w.y + 14, INK);
  px.set(cx + 8, w.y + 19, INK);
  for (let x = w.x + 1; x < w.x + w.w; x++) {
    const hill = w.y + 36 + Math.round(Math.sin(x / 6) * 2);
    for (let y = hill; y < w.y + w.h; y++) if ((x + y) % 2 === 0 || y === hill) px.set(x, y, INK);
  }
  px.clipped(w.x + 1, w.y + 1, w.w - 1, w.h - 1, () => {
    const cloud = occasionally(time, 45, 20, 28);
    if (cloud !== null) px.sprite(CLOUD, w.x - 8 + cloud * (w.w + 8), w.y + 20);
    const bats = occasionally(time, 30, 4, 29);
    if (bats !== null) {
      for (let i = 0; i < 3; i++) {
        const x = w.x + w.w - bats * (w.w + 20) + i * 7;
        px.sprite(BAT[Math.floor(time * 8 + i) % 2], Math.round(x), w.y + 10 + i * 5 + Math.round(Math.sin(bats * 12 + i) * 2));
      }
    }
  });
  px.line(cx, w.y + 1, cx, w.y + w.h - 1);
  px.rect(w.x - 3, w.y + w.h + 1, w.w + 7, 3, INK);
  // A cobweb in the corner above it.
  const web = { x: 158, y: 50 };
  for (let i = 0; i < 4; i++) px.line(web.x, web.y, web.x - 12 + i * 3, web.y + 12 - i * 3);
  for (const r of [4, 8]) for (let i = 0; i <= r; i += 2) px.set(web.x - r + i, web.y + i, INK);

  // A portrait whose eyes follow the room.
  box(px, 44, 62, 22, 26);
  box(px, 46, 64, 18, 22);
  px.ellipse(55, 72, 5, 6);
  px.line(50, 86, 51, 80);
  px.line(60, 86, 59, 80);
  px.line(51, 80, 59, 80);
  const look = Math.round(Math.sin(time / 3) * 1.5);
  px.set(53 + look, 72, INK);
  px.set(57 + look, 72, INK);

  // A candelabra with flickering candles.
  const c = { x: 16, top: floor - 44 };
  px.line(c.x, c.top + 10, c.x, floor - 1);
  px.line(c.x - 6, floor - 1, c.x + 6, floor - 1);
  px.line(c.x - 8, c.top + 10, c.x + 8, c.top + 10);
  for (const dx of [-8, 0, 8]) {
    const top = c.top + (dx === 0 ? -3 : 0);
    px.sprite(["#o#", "#o#", "#o#", "#o#", "###"], c.x + dx - 1, top + 6);
    px.sprite(CANDLE_FLAME[Math.floor(time * 7 + dx + 8) % 3], c.x + dx - 2, top + 1);
  }

  // Now and then a ghost drifts across the room.
  const ghost = occasionally(time, 55, 10, 30);
  if (ghost !== null) {
    const x = right - ghost * (right - left + 10);
    px.sprite(GHOST, Math.round(x), 76 + Math.round(Math.sin(ghost * 14) * 3));
  }
}

// ---------------------------------------------------------------- Underwater lab

const FISH: Sprite = [".###.#", "#o#o##", ".###.#"];
const SHARK: Sprite = [
  "........#.........",
  ".......##.........",
  "......#o#.......#.",
  "..#####oo######.#.",
  ".#ooooooooooooo##.",
  "#o#oooooooooooooo#",
  ".##oo#ooooooooo##.",
  "...####.#####.#.#.",
];
const SUBMARINE: Sprite = [
  ".......##......",
  ".......#.......",
  ".....#####.....",
  "..###########..",
  ".#ooo#o#o#ooo#.",
  "#kkkkkkkkkkkkk#",
  ".#ooooooooooo#.",
  "..###########..",
];
const JELLY: readonly Sprite[] = [
  [".###.", "#ooo#", "#####", "#.#.#", ".#.#."],
  [".###.", "#ooo#", "#####", ".#.#.", "#.#.#"],
];

function drawLab(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Bolted wall plates under a run of pipes with valves.
  for (let y = 58; y < floor - 4; y += 16) {
    for (let x = gridStart(left, 2); x < right; x += 2) px.set(x, y, INK);
    for (let x = gridStart(left, 24, 6); x < right; x += 24) {
      for (let dy = 0; dy < 16; dy += 2) px.set(x, y + dy, INK);
      px.set(x + 3, y + 3, INK);
      px.set(x + 20, y + 3, INK);
    }
  }
  for (const y of [48, 53]) {
    px.rect(left, y, right - left, 3, INK);
    px.fill(left, y + 1, right - left, 1, "o");
  }
  for (let x = gridStart(left, 46, 20); x < right; x += 46) px.sprite([".###.", "#####", "..#..", ".###."], x, 44);

  // The viewport onto the sea floor: seaweed, fish, bubbles, and sometimes a shark or a submarine.
  const v = { x: 100, y: 62, w: 56, h: 44 };
  px.rect(v.x - 2, v.y - 2, v.w + 4, v.h + 4, INK);
  px.fill(v.x - 1, v.y - 1, v.w + 2, v.h + 2, "o");
  box(px, v.x, v.y, v.w, v.h);
  for (const [bx, by] of [[v.x - 1, v.y - 1], [v.x + v.w, v.y - 1], [v.x - 1, v.y + v.h], [v.x + v.w, v.y + v.h]]) px.set(bx, by, PAPER);
  px.clipped(v.x + 1, v.y + 1, v.w - 2, v.h - 2, () => {
    for (let x = v.x; x < v.x + v.w; x += 3) for (let y = v.y + 2; y < v.y + v.h; y += 6) if ((x + y) % 9 === 0) px.set(x, y, KITCHEN);
    const bed = v.y + v.h - 6;
    for (let x = v.x; x < v.x + v.w; x++) {
      const y = bed + Math.round(Math.sin(x / 5) * 1.5);
      px.set(x, y, INK);
      for (let dy = y + 2; dy < v.y + v.h; dy += 2) if ((x + dy) % 3 === 0) px.set(x, dy, INK);
    }
    for (const [i, sx] of [v.x + 8, v.x + 20, v.x + 44].entries()) {
      for (let h = 0; h < 12 + i * 3; h++) px.set(sx + Math.round(Math.sin(time * 1.5 + h / 3 + i) * 1.5), bed - h, h % 4 === 0 ? KITCHEN : INK);
    }
    for (let i = 0; i < 3; i++) {
      const x = v.x - 8 + ((time * (6 + i * 3) + i * 23) % (v.w + 16));
      px.sprite(FISH, Math.round(x), v.y + 8 + i * 9 + Math.round(Math.sin(time + i) * 1.5), true);
    }
    for (let i = 0; i < 4; i++) {
      const y = v.y + v.h - ((time * 8 + i * 13) % v.h);
      px.sprite([".#.", "#o#", ".#."], v.x + 30 + i * 4 + Math.round(Math.sin(time * 2 + i) * 1), Math.round(y));
    }
    const shark = occasionally(time, 50, 6, 31);
    if (shark !== null) px.sprite(SHARK, Math.round(v.x + v.w - shark * (v.w + 20)), v.y + 10);
    const sub = occasionally(time, 80, 9, 32);
    if (sub !== null) px.sprite(SUBMARINE, Math.round(v.x - 16 + sub * (v.w + 16)), v.y + 22);
  });

  // A pressure gauge, and a glowing specimen tank with a jellyfish.
  px.ellipse(44, 72, 6, 6);
  const needle = Math.sin(time * 0.7) * 0.8 - 0.6;
  px.line(44, 72, 44 + Math.round(Math.cos(needle) * 4), 72 - Math.round(Math.sin(needle) * 4));
  px.line(44, 78, 44, 84);
  const t = { x: 4, top: floor - 46, w: 20 };
  px.ellipse(t.x + t.w / 2, t.top + 3, t.w / 2, 3);
  px.rect(t.x, t.top + 3, 1, floor - t.top - 9, INK);
  px.rect(t.x + t.w, t.top + 3, 1, floor - t.top - 9, INK);
  for (let y = t.top + 8; y < floor - 6; y++) for (let x = t.x + 1; x < t.x + t.w; x++) if ((x + y) % 4 === 0) px.set(x, y, KITCHEN);
  px.sprite(JELLY[Math.floor(time * 2) % 2], t.x + 7, t.top + 14 + Math.round(Math.sin(time) * 3));
  for (let i = 0; i < 3; i++) px.set(t.x + 5 + i * 5, floor - 7 - ((time * 10 + i * 9) % (floor - t.top - 16)), INK);
  px.rect(t.x - 2, floor - 6, t.w + 5, 6, INK);
  px.fill(t.x - 1, floor - 5, t.w + 3, 4, ";");
}

// ---------------------------------------------------------------- Volcano lair

function drawLair(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // Rough rock walls: uneven strata and cracks.
  for (let y = 54; y < floor - 4; y += 13) {
    for (let x = gridStart(left, 1); x < right; x++) {
      if (hash(Math.floor(x / 5) * 7 + y) > 0.35) px.set(x, y + Math.round(Math.sin(x / 7 + y) * 1.5), INK);
    }
    for (let x = gridStart(left, 37, (y * 7) % 37); x < right; x += 37) {
      px.line(x, y + 3, x + 2, y + 6);
      px.line(x + 2, y + 6, x + 1, y + 9);
    }
  }

  // A window onto the volcano: lava runs down its sides, smoke rises, and now and then it erupts.
  const w = { x: 100, y: 62, w: 56, h: 44 };
  box(px, w.x, w.y, w.w, w.h);
  px.clipped(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => {
    const peak = { x: w.x + 30, y: w.y + 18 };
    for (let x = w.x; x < w.x + w.w; x++) {
      const d = Math.abs(x - peak.x);
      const top = d < 5 ? peak.y : peak.y + Math.round((d - 5) * 0.9);
      px.set(x, top, INK);
      for (let y = top + 2; y < w.y + w.h; y += 2) if (x - peak.x > (y - peak.y) * 0.6 && (x + y) % 4 === 0) px.set(x, y, INK);
    }
    for (let x = peak.x - 4; x <= peak.x + 4; x++) px.set(x, peak.y + 1, KITCHEN);
    // Two streams of lava wind down the mountainside from the crater, the gaps in them moving downhill.
    for (const side of [-1, 1]) {
      for (let i = 0; i < w.y + w.h - peak.y - 2; i++) {
        if ((((i - Math.floor(time * 6)) % 7) + 7) % 7 === 0) continue;
        const x = peak.x + side * (2 + Math.round(i * 0.45 + Math.sin(i / 3 + side) * 1.2));
        px.set(x, peak.y + 2 + i, KITCHEN);
        px.set(x + side, peak.y + 2 + i, KITCHEN);
      }
    }
    for (let i = 0; i < 5; i++) {
      const rise = (time * 4 + i * 4) % 20;
      const x = peak.x + Math.round(Math.sin(time / 2 + i) * 2 + rise / 4);
      px.sprite([".#.", "#o#", ".#."], x, Math.round(peak.y - 3 - rise));
    }
    const erupt = occasionally(time, 35, 3, 33);
    if (erupt !== null) {
      for (let i = 0; i < 5; i++) {
        const vx = (i - 2) * 6;
        const x = peak.x + Math.round(vx * erupt);
        const y = peak.y - Math.round(18 * erupt - 20 * erupt * erupt) - 1;
        px.sprite(["#k#", "kkk", "#k#"], x - 1, y);
      }
    }
  });
  px.rect(w.x - 2, w.y + w.h, w.w + 4, 3, INK);

  // A lava pit in the floor that bubbles now and then.
  const pit = { x: 112, w: 36 };
  px.line(pit.x, floor - 3, pit.x + pit.w, floor - 3);
  for (let x = pit.x + 1; x < pit.x + pit.w; x++) px.sprite(["k", "k"], x, floor - 2);
  const pop = occasionally(time, 9, 1.2, 34);
  if (pop !== null) {
    const r = Math.round(pop * 3);
    px.ellipse(pit.x + 22, floor - 3 - r, r + 1, r);
  }

  // The villain's console: a screen with a globe, a big button and a lever.
  const c = { x: 2, y: floor - 38, w: 38 };
  box(px, c.x, c.y, c.w, 38);
  box(px, c.x + 4, c.y + 4, 18, 16);
  px.ellipse(c.x + 13, c.y + 12, 6, 6);
  px.line(c.x + 7, c.y + 12, c.x + 19, c.y + 12);
  px.line(c.x + 13 + Math.round(Math.sin(time) * 3), c.y + 6, c.x + 13 + Math.round(Math.sin(time) * 3), c.y + 18);
  if (Math.floor(time * 2) % 2 === 0) px.set(c.x + 15, c.y + 10, KITCHEN);
  px.ellipse(c.x + 30, c.y + 10, 4, 3);
  px.fill(c.x + 28, c.y + 9, 5, 2, "k");
  px.line(c.x + 30, c.y + 24, c.x + 34, c.y + 16);
  px.sprite(["##", "##"], c.x + 34, c.y + 15);
  for (let x = c.x + 4; x < c.x + 24; x += 5) px.sprite(["###", "#;#", "###"], x, c.y + 26);
}

// ---------------------------------------------------------------- Server room

function drawServer(px: Pixels, floor: number, time: number) {
  const { left, right } = span(px);
  // A cable tray with drooping cables, and dotted wall panels.
  px.line(left, 48, right, 48);
  px.line(left, 52, right, 52);
  for (let x = gridStart(left, 4); x < right; x += 4) px.line(x, 48, x, 52);
  for (let x = gridStart(left, 34, 10); x < right; x += 34) {
    for (let i = 0; i <= 20; i++) px.set(x + i, 53 + Math.round(Math.sin((i / 20) * Math.PI) * 5), INK);
  }
  for (let x = gridStart(left, 20); x < right; x += 20) for (let y = 62; y < floor - 2; y += 2) px.set(x, y, INK);

  // Racks of servers with blinking lights; now and then one throws an alert.
  const alert = occasionally(time, 30, 4, 35);
  for (const [r, rx] of [100, 128].entries()) {
    const top = floor - 62;
    box(px, rx, top, 26, 62);
    px.rect(rx, top, 26, 3, INK);
    for (let u = 0; u < 9; u++) {
      const uy = top + 5 + u * 6;
      px.line(rx + 2, uy + 5, rx + 23, uy + 5);
      const failing = alert !== null && r === 1 && u === 3;
      for (let i = 0; i < 4; i++) {
        const on = failing ? Math.floor(time * 10) % 2 === 0 : hash(Math.floor(time * 3) * 13 + r * 97 + u * 7 + i) > 0.4;
        px.set(rx + 4 + i * 3, uy + 2, on ? KITCHEN : INK);
      }
      px.line(rx + 17, uy + 2, rx + 22, uy + 2);
    }
    if (alert !== null && r === 1) px.sprite(["..#..", ".#o#.", "#o#o#", "#ooo#", "#o#o#", "#####"], rx + 10, top - 8);
  }

  // A monitor with logs scrolling up.
  box(px, 40, 62, 30, 22);
  px.clipped(42, 64, 26, 18, () => {
    for (let i = 0; i < 8; i++) {
      const y = 82 - ((time * 6 + i * 3) % 24);
      const len = 6 + Math.round(hash(i + Math.floor((time * 6 + i * 3) / 24) * 8) * 16);
      px.line(43, Math.round(y), 43 + len, Math.round(y), i % 3 === 0 ? KITCHEN : INK);
    }
  });
  px.line(55, 84, 55, 88);
  px.line(50, 88, 60, 88);

  // An air conditioner whose fan whirs up now and then.
  const ac = { x: 2, top: floor - 44, w: 30 };
  box(px, ac.x, ac.top, ac.w, 44);
  for (let y = ac.top + 3; y < ac.top + 12; y += 2) px.line(ac.x + 3, y, ac.x + ac.w - 4, y);
  const fan = { x: ac.x + ac.w / 2, y: ac.top + 26, r: 9 };
  px.ellipse(fan.x, fan.y, fan.r, fan.r);
  const whir = occasionally(time, 25, 5, 36);
  const angle = time * (whir !== null ? 14 : 3);
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * Math.PI * 2) / 3;
    px.line(fan.x, fan.y, fan.x + Math.round(Math.cos(a) * 7), fan.y + Math.round(Math.sin(a) * 7));
  }
  px.rect(fan.x - 1, fan.y - 1, 3, 3, INK);
  if (whir !== null) {
    for (let i = 0; i < 3; i++) {
      const x = ac.x + ac.w + 2 + ((time * 30 + i * 5) % 14);
      px.line(Math.round(x), fan.y - 4 + i * 4, Math.round(x) + 3, fan.y - 4 + i * 4);
    }
  }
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
