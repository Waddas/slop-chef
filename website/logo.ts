import { ACCENT, INK, KITCHEN, PAPER, PET, Pixels } from "../src/art/pixels.ts";
import { HAT_SPRITES } from "../src/art/sprites.ts";
import { blit } from "../src/canvas.ts";

/** 5×7 letters for the wordmark. */
const GLYPHS: Record<string, string[]> = {
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
};

const CELL = 4;
const LETTER = 5 * CELL;
const SPACING = 5;
const WORD_GAP = 12;
const HAT = HAT_SPRITES.toque;
/** Room above the letters for the toque, which rests on the O's outline, and around them for the outline and shadow. */
const TOP = HAT.length + 2;
const PAD = 2;
/** Depth of the extrusion under the letters. */
const DEPTH = 2;

/**
 * "SLOP CHEF" in chunky pixel letters filled with the theme's accent, outlined in ink and standing
 * on a darker extrusion. The O wears the chef's toque and blinks now and then.
 */
export class Wordmark {
  private pixels: Pixels;
  private mask: Uint8Array;
  private hatX = 0;
  private readonly letters = "SLOP CHEF";
  private readonly canvas: HTMLCanvasElement;
  /** Fill, extrusion and highlight colours. */
  private readonly colours: () => [string, string, string];

  constructor(canvas: HTMLCanvasElement, colours: () => [string, string, string]) {
    this.canvas = canvas;
    this.colours = colours;
    let width = PAD;
    for (const ch of this.letters) width += ch === " " ? WORD_GAP : LETTER + SPACING;
    const height = TOP + 7 * CELL + PAD + DEPTH + 1;
    this.pixels = new Pixels(width + PAD, height);
    this.mask = new Uint8Array(this.pixels.width * height);
    let x = PAD;
    for (const ch of this.letters) {
      if (ch === " ") {
        x += WORD_GAP;
        continue;
      }
      if (ch === "O" && !this.hatX) this.hatX = x + LETTER / 2;
      GLYPHS[ch].forEach((row, gy) => {
        for (let gx = 0; gx < 5; gx++) {
          if (row[gx] !== "#") continue;
          for (let dy = 0; dy < CELL; dy++)
            for (let dx = 0; dx < CELL; dx++) this.mask[(TOP + gy * CELL + dy) * this.pixels.width + x + gx * CELL + dx] = 1;
        }
      });
      x += LETTER + SPACING;
    }
    this.draw(false);
    let blinking = false;
    setInterval(() => {
      const blink = Date.now() % 4200 < 160;
      if (blink !== blinking) this.draw((blinking = blink));
    }, 40);
  }

  draw(blink: boolean) {
    const px = this.pixels;
    const w = px.width;
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < px.height && this.mask[y * w + x] === 1;
    const ring = (x: number, y: number) =>
      !at(x, y) && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => at(x + dx, y + dy)));
    const shape = (x: number, y: number) => at(x, y) || ring(x, y);
    const solid = (x: number, y: number) => shape(x, y) || [1, 2, 3].slice(0, DEPTH).some((d) => shape(x, y - d));
    px.clear();
    for (let y = 0; y < px.height; y++) {
      for (let x = 0; x < w; x++) {
        if (ring(x, y)) px.set(x, y, INK);
        // A highlight along the top of each stroke.
        else if (at(x, y)) px.set(x, y, at(x, y - 1) ? ACCENT : KITCHEN);
        // The letters stand on an extrusion in a darker shade, outlined like them.
        else if (solid(x, y)) px.set(x, y, PET);
        else if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => solid(x + dx, y + dy)))) px.set(x, y, INK);
      }
    }
    // Clear the extrusion from the O's face.
    const ox = this.hatX - LETTER / 2;
    px.rect(ox + CELL + 1, TOP + CELL + 1, 3 * CELL - 2, 5 * CELL - 2, PAPER);
    // The O is a face: toque on top, two dot eyes looking towards the P.
    px.sprite(HAT, Math.round(this.hatX - HAT[0].length / 2), TOP - HAT.length - 1);
    const ey = TOP + 10;
    for (const ex of [ox + 10, ox + 13]) {
      if (blink) px.rect(ex - 1, ey + 1, 2, 1, INK);
      else px.rect(ex, ey, 1, 2, INK);
    }
    const [fill, shadow, light] = this.colours();
    blit(this.canvas, px, [fill, shadow, light], true);
  }

  refresh() {
    this.draw(false);
  }

  get width() {
    return this.pixels.width;
  }
}
