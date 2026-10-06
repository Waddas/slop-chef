/** Palette-indexed pixel buffer: paper, ink, or one of the accent colours. */
export const PAPER = 0;
export const INK = 1;
/** Per-frame accent colours: the hat, the pet, and the kitchen. */
export const ACCENT = 2;
export const PET = 3;
export const KITCHEN = 4;
/** Pet outline and eyes: ink, or a dark shade of a light pet's colour on dark themes (see `blit`). */
export const PET_LINE = 5;

/**
 * Sprites are rows of characters:
 * `.` leaves the pixel alone, `#` is ink, `o` is paper (hides what is behind),
 * `:` is a 50% checker dither, `;` a 25% dither, `c` is the hat colour, `p` the pet colour,
 * `k` the kitchen's accent colour.
 */
export type Sprite = readonly string[];

export class Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  /** Added to every coordinate drawn, so a scene can be placed inside a larger buffer. */
  originX = 0;
  originY = 0;
  /** When set, drawing outside this rectangle (in scene coordinates) is ignored. */
  private clipRect?: { x: number; y: number; w: number; h: number };

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height);
  }

  clear() {
    this.data.fill(PAPER);
  }

  set(x: number, y: number, value: number) {
    x = Math.round(x);
    y = Math.round(y);
    const c = this.clipRect;
    if (c && (x < c.x || y < c.y || x >= c.x + c.w || y >= c.y + c.h)) return;
    x += this.originX;
    y += this.originY;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[y * this.width + x] = value;
  }

  /** Draws a sprite with its top-left corner at (x, y), optionally mirrored horizontally; `#` draws `ink`. */
  sprite(sprite: Sprite, x: number, y: number, flip = false, ink = INK) {
    x = Math.round(x);
    y = Math.round(y);
    sprite.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        const px = x + (flip ? row.length - 1 - dx : dx);
        const py = y + dy;
        const c = row[dx];
        if (c === "#") this.set(px, py, ink);
        else if (c === "o") this.set(px, py, PAPER);
        else if (c === "c") this.set(px, py, ACCENT);
        else if (c === "p") this.set(px, py, PET);
        else if (c === "k") this.set(px, py, KITCHEN);
        else if (c === ":") this.set(px, py, (px + py) % 2 === 0 ? INK : PAPER);
        else if (c === ";") this.set(px, py, px % 2 === 0 && py % 2 === 0 ? INK : PAPER);
      }
    });
  }

  line(x0: number, y0: number, x1: number, y1: number, value = INK) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, value);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Draws with everything outside the rectangle masked off, e.g. scenery seen through a window. */
  clipped(x: number, y: number, w: number, h: number, draw: () => void) {
    this.clipRect = { x, y, w, h };
    try {
      draw();
    } finally {
      this.clipRect = undefined;
    }
  }

  /** Fills a rectangle with one sprite character (`#`, `o`, `:`, `;`, `k`, ...). */
  fill(x: number, y: number, w: number, h: number, char: string) {
    if (w > 0 && h > 0) this.sprite(Array(h).fill(char.repeat(w)), x, y);
  }

  rect(x: number, y: number, w: number, h: number, value = INK) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, value);
  }

  /** Paper-filled ellipse with an ink outline; `shade` dithers pixels where it returns true. */
  ellipse(cx: number, cy: number, rx: number, ry: number, shade?: (x: number, y: number) => boolean) {
    const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (!inside(x, y)) continue;
        const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
        if (edge) this.set(x, y, INK);
        else if (shade?.(x, y)) this.set(x, y, (x + y) % 2 === 0 ? INK : PAPER);
        else this.set(x, y, PAPER);
      }
    }
  }
}
