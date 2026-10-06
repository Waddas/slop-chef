import { INK, PAPER, PET_LINE, Pixels } from "./pixels.ts";
import { ingredientOf, type KitchenId, type PetId } from "../data.ts";
import { drawKitchen, drawWings } from "./kitchens.ts";
import { HEART, PET_SPRITES, PET_ZZZ, TEACUP } from "./pets.ts";
import { CHEF, CHEF_EYES, CHEF_LEGS, CHEF_SHOULDER, CRATE, FIRE, HAT_SPRITES, INGREDIENT_SPRITES, SOUS_CHEF, ZZZ } from "./sprites.ts";

export const SIZE = 160;
export const THROW_SECONDS = 1.2;

export type ChefMood = "nap" | "idle" | "stir";

export interface SceneState {
  /** Seconds, monotonically increasing. */
  time: number;
  mood: ChefMood;
  /** How full the pot is, 0..1. */
  fill: number;
  /** Stirring speed multiplier (more sessions, faster stirring). */
  stirSpeed: number;
  /** In flight; `sous` ones were thrown by a sous-chef. */
  ingredients: readonly { tool: string; age: number; sous: boolean }[];
  /** Subagents at work, each drawn as a sous-chef (up to `MAX_SOUS_CHEFS`). */
  sousChefs: number;
  kitchen: KitchenId;
  hat: string;
  /** Several sessions at once: the fire roars. */
  rush: boolean;
  /** A cup of tea is waiting to be drunk. */
  tea: boolean;
  pet?: PetState;
}

export interface PetState {
  id: PetId;
  /** Left edge of the pet, in scene pixels. */
  x: number;
  facingLeft: boolean;
  asleep: boolean;
  walking: boolean;
  /** Seconds since it was last petted, or `undefined`. */
  heart?: number;
}

/** Floor area the pet wanders in. */
export const PET_RANGE = { min: 2, max: 30 };
export const MAX_SOUS_CHEFS = 3;
const TEA_X = 38;

const FLOOR = 142;
const PANORAMA_TOP = 32;
const CHEF_X = 56;
/** The chef stands on a crate to reach into the pot. */
const CHEF_Y = FLOOR - CRATE.length - CHEF.length;
const POT = { cx: 92, cy: FLOOR - 18, rx: 18, ry: 10 };
const RIM_Y = POT.cy - POT.ry + 2;
const TABLE = { x: 114, top: FLOOR - 8, spacing: 14 };

/**
 * Draws the scene; a buffer larger than `SIZE` gets the scene centred horizontally and
 * resting on the bottom edge, with the floor line running the full width.
 */
export function composeScene(px: Pixels, s: SceneState) {
  px.clear();
  px.originX = Math.floor((px.width - SIZE) / 2);
  // A buffer shorter than the scene (the panorama) shows it from PANORAMA_TOP down, keeping the floor
  // in view and a clear band above the walls for the money and menu.
  px.originY = px.height >= SIZE ? px.height - SIZE : -Math.min(PANORAMA_TOP, SIZE - px.height);
  px.line(-px.originX, FLOOR, px.width - px.originX - 1, FLOOR);

  drawKitchen(px, s.kitchen, FLOOR, s.time);
  // Only the panorama layout has room for the scenery beside the kitchen.
  if (px.originX >= SIZE / 4) drawWings(px, FLOOR, s.time);

  if (s.pet) drawPet(px, s.pet, s.time);
  if (s.tea) drawTea(px, s.time);
  const hand = handPosition(s);
  drawPot(px, s, hand);
  drawChef(px, s, hand);
  if (s.sousChefs > 0) drawSousChefs(px, Math.min(s.sousChefs, MAX_SOUS_CHEFS), s.time);
  drawIngredients(px, s);
  if (s.mood !== "nap") drawSteam(px, s);
}

function handPosition(s: SceneState) {
  if (s.mood === "nap") return { x: POT.cx - 20, y: RIM_Y - 2 };
  const angle = s.mood === "stir" ? s.time * 5 * s.stirSpeed : 0;
  return { x: Math.round(POT.cx - 16 + Math.cos(angle) * 2), y: Math.round(RIM_Y - 3 + Math.sin(angle)) };
}

function drawPot(px: Pixels, s: SceneState, hand: { x: number; y: number }) {
  const { cx, cy, rx, ry } = POT;
  // Legs and fire under the belly.
  px.line(cx - 12, cy + 6, cx - 14, FLOOR - 1);
  px.line(cx + 12, cy + 6, cx + 14, FLOOR - 1);
  if (s.mood === "stir") {
    const frame = Math.floor(s.time * 4) % 2;
    const top = FLOOR - FIRE[0].length;
    px.sprite(FIRE[frame], cx - 8, top);
    if (s.rush) {
      px.sprite(FIRE[1 - frame], cx - 14, top);
      px.sprite(FIRE[1 - frame], cx - 2, top);
      px.sprite(FIRE[frame], cx - 8, top - 3);
    }
  }
  else px.sprite([".#.:.#..:.#.", "############"], cx - 6, FLOOR - 2);

  // Belly with dithered shading on its lower right.
  px.ellipse(cx, cy, rx, ry, (x, y) => (x - cx) / rx + (y - cy) / ry > 0.7);
  px.sprite(["####", "#oo.", "#o..", "####"], cx - rx - 3, cy - 5);
  px.sprite(["####", ".oo#", "..o#", "####"], cx + rx, cy - 5);

  // Slop surface above the rim once the pot is past half full.
  const mound = Math.max(0, Math.round((s.fill - 0.5) * 10));
  for (let x = cx - rx + 3; x <= cx + rx - 3; x++) {
    const t = (x - cx) / (rx - 3);
    const wobble = s.mood === "stir" ? Math.round(Math.sin(x / 3 + s.time * 3) * 0.6) : 0;
    const top = RIM_Y - Math.round(mound * Math.sqrt(Math.max(0, 1 - t * t))) + wobble;
    for (let y = top; y < RIM_Y; y++) px.set(x, y, y === top ? INK : (x + y) % 2 ? INK : PAPER);
  }

  // Ladle shaft, its handle poking out above the fist; the part inside the pot is hidden by the rim and belly.
  const top = { x: hand.x - 1, y: hand.y - 4 };
  const steps = RIM_Y + 6 - top.y;
  for (let i = 0; i <= steps; i++) {
    const y = top.y + i;
    if (y < RIM_Y - 1) px.set(Math.round(top.x + (6 * i) / steps), y, INK);
  }

  // Rim.
  px.rect(cx - rx - 2, RIM_Y - 1, 2 * rx + 5, 3, INK);
  px.rect(cx - rx - 1, RIM_Y, 2 * rx + 3, 1, PAPER);

  // Bubbles pop more often the fuller the pot.
  if (s.mood === "stir") {
    for (let i = 0; i < 4; i++) {
      const phase = (s.time * (0.7 + i * 0.23) + i * 0.37) % 1;
      if (phase > 0.25 + s.fill * 0.6) continue;
      const bx = cx - 12 + ((i * 7 + Math.floor(s.time * (0.7 + i * 0.23))) * 5) % 24;
      const by = RIM_Y - 3 - mound - Math.round(phase * 6);
      px.sprite([".#.", "#o#", ".#."], bx, by);
    }
  }
}

function drawChef(px: Pixels, s: SceneState, hand: { x: number; y: number }) {
  px.sprite(CRATE, CHEF_X, FLOOR - CRATE.length);
  const bob = s.mood === "stir" ? Math.round(Math.abs(Math.sin(s.time * 5 * s.stirSpeed)) * 0.6) : 0;
  drawFigure(px, CHEF_X, CHEF_Y, s.hat, s.mood === "nap" || s.time % 4 < 0.15, bob);

  const sx = CHEF_X + CHEF_SHOULDER.x;
  const sy = CHEF_Y + CHEF_SHOULDER.y + bob;
  px.line(sx, sy, hand.x, hand.y);
  px.line(sx, sy + 1, hand.x, hand.y + 1);
  px.rect(hand.x - 1, hand.y - 1, 3, 3, INK);

  if (s.mood === "nap") {
    const rise = Math.floor((s.time * 3) % 6);
    px.sprite(ZZZ, CHEF_X + 14, CHEF_Y - 14 - rise);
  }
}

/** The chef's body, hat and eyes with the body's top-left at (x, y); arms are drawn by the caller. */
export function drawFigure(px: Pixels, x: number, y: number, hat: string, eyesClosed: boolean, bob = 0) {
  const hatSprite = HAT_SPRITES[hat] ?? HAT_SPRITES.toque;
  px.sprite(hatSprite, x, y + bob - hatSprite.length);
  px.sprite(CHEF.slice(0, CHEF_LEGS), x, y + bob);
  px.sprite(CHEF.slice(CHEF_LEGS), x, y + CHEF_LEGS);

  const ex = x + CHEF_EYES.x;
  const ey = y + CHEF_EYES.y + bob;
  if (eyesClosed) {
    px.rect(ex - 1, ey + 1, 2, 1);
    px.rect(ex + 2, ey + 1, 2, 1);
  } else {
    px.rect(ex, ey, 1, 2);
    px.rect(ex + 2, ey, 1, 2);
  }
}

/** Size of the buffer `composePortrait` draws into: the tallest hat plus the chef's head and shoulders. */
export const PORTRAIT = { width: CHEF[0].length + 2, height: 24 };

/** The chef's head and shoulders, for the hat shop. */
export function composePortrait(px: Pixels, hat: string) {
  px.clear();
  const tallestHat = Math.max(...Object.values(HAT_SPRITES).map((h) => h.length));
  drawFigure(px, 1, tallestHat + 1, hat, false);
}

function drawIngredients(px: Pixels, s: SceneState) {
  const to = { x: POT.cx, y: RIM_Y - 2 };
  for (const { tool, age, sous } of s.ingredients) {
    const from = sous ? { x: TABLE.x + 4, y: TABLE.top - 4 } : { x: CHEF_X + 6, y: CHEF_Y + 10 };
    const t = Math.min(1, age / (THROW_SECONDS * 0.75));
    if (t < 1) {
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 26;
      px.sprite(INGREDIENT_SPRITES[ingredientOf(tool)], x - 3, y - 3);
    } else {
      const splash = Math.round((age - THROW_SECONDS * 0.75) * 12);
      for (const dx of [-1, 1]) px.set(to.x + dx * (2 + splash), to.y - 3 - splash + Math.floor(splash / 2), INK);
    }
  }
}

function drawSteam(px: Pixels, s: SceneState) {
  const streams = s.mood === "stir" ? 3 : 1;
  for (let i = 0; i < streams; i++) {
    const base = POT.cx - 8 + i * 8;
    for (let h = 4; h < 22; h++) {
      const y = RIM_Y - h;
      if ((h + Math.floor(s.time * 10) + i * 2) % 5 === 0) continue;
      if (h > 14 && (h + i) % 2) continue;
      px.set(base + Math.round(Math.sin(y / 3 + s.time * 2 + i) * 1.5), y, INK);
    }
  }
}

function drawPet(px: Pixels, pet: PetState, time: number) {
  const { sprite, eye } = PET_SPRITES[pet.id];
  const width = sprite[0].length;
  const hop = pet.walking && Math.floor(time * 8) % 2 === 0 ? 1 : 0;
  const y = FLOOR - sprite.length - hop;
  px.sprite(sprite, pet.x, y, pet.facingLeft, PET_LINE);
  const ex = pet.x + (pet.facingLeft ? width - 1 - eye.x : eye.x);
  if (pet.asleep) {
    px.rect(pet.facingLeft ? ex - 1 : ex, y + eye.y, 2, 1, PET_LINE);
    px.sprite(PET_ZZZ, pet.x + width / 2, y - PET_ZZZ.length - 1 - Math.floor((time * 2) % 3));
  } else {
    px.set(ex, y + eye.y, PET_LINE);
  }
  if (pet.heart !== undefined && pet.heart < 1.5) {
    px.sprite(HEART, pet.x + width / 2 - 2, y - 7 - Math.round(pet.heart * 4));
  }
}

function drawTea(px: Pixels, time: number) {
  const steam = Math.floor(time * 2) % 2;
  px.sprite(TEACUP.slice(3), TEA_X, FLOOR - 5);
  px.sprite(steam ? TEACUP.slice(0, 2) : TEACUP.slice(0, 2).map((r) => r.slice(1) + "."), TEA_X, FLOOR - 8);
}

/** What is under a point in scene coordinates, for clicks. */
export function hitTest(s: SceneState, x: number, y: number): "chef" | "pet" | "tea" | null {
  const inside = (left: number, top: number, w: number, h: number) =>
    x >= left && x < left + w && y >= top && y < top + h;
  if (s.tea && inside(TEA_X - 2, FLOOR - 10, 12, 12)) return "tea";
  if (s.pet) {
    const { sprite } = PET_SPRITES[s.pet.id];
    if (inside(s.pet.x - 2, FLOOR - sprite.length - 3, sprite[0].length + 4, sprite.length + 4)) return "pet";
  }
  if (inside(CHEF_X, CHEF_Y - 10, CHEF[0].length, FLOOR - CHEF_Y + 10)) return "chef";
  return null;
}

/** Where the chef's head is, in scene coordinates, for the speech bubble. */
export const CHEF_HEAD = { x: CHEF_X + 9, y: CHEF_Y - 10 };

/** The pet alone, for the pet shop. */
/** Size of the buffer `composePetPortrait` draws into: the largest pet with a pixel to spare and a floor. */
export const PET_PORTRAIT = { width: 21, height: 16 };

export function composePetPortrait(px: Pixels, id: PetId) {
  px.clear();
  const { sprite, eye } = PET_SPRITES[id];
  const x = Math.floor((px.width - sprite[0].length) / 2);
  const y = px.height - sprite.length - 2;
  px.sprite(sprite, x, y, false, PET_LINE);
  px.set(x + eye.x, y + eye.y, PET_LINE);
  px.line(0, px.height - 2, px.width - 1, px.height - 2);
}

/** Sous-chefs chop behind a prep table to the right of the pot. */
function drawSousChefs(px: Pixels, count: number, time: number) {
  const width = TABLE.spacing * count + 4;
  for (let i = 0; i < count; i++) {
    const x = TABLE.x + 2 + i * TABLE.spacing;
    const bob = Math.floor(time * 3 + i) % 2;
    px.sprite(SOUS_CHEF, x, FLOOR - SOUS_CHEF.length + bob);
    // Knife chopping on the board.
    const up = Math.floor(time * 6 + i * 2) % 2 === 0;
    px.line(x + 9, TABLE.top - (up ? 5 : 2), x + 12, TABLE.top - (up ? 7 : 3));
  }
  px.rect(TABLE.x, TABLE.top, width, 2, INK);
  px.rect(TABLE.x + 1, TABLE.top + 2, width - 2, FLOOR - TABLE.top - 2, PAPER);
  px.line(TABLE.x + 1, TABLE.top + 2, TABLE.x + 1, FLOOR - 1);
  px.line(TABLE.x + width - 2, TABLE.top + 2, TABLE.x + width - 2, FLOOR - 1);
  for (let x = TABLE.x + 2; x < TABLE.x + width - 2; x++) if ((x + TABLE.top) % 2) px.set(x, TABLE.top + 2, INK);
}
