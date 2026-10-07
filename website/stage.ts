import { PAPER, Pixels } from "../src/art/pixels.ts";
import { composeScene, SIZE, THROW_SECONDS, type SceneState } from "../src/art/scene.ts";
import { blit } from "../src/canvas.ts";
import { HATS, KITCHENS, PET_COLOURS } from "../src/data.ts";
import { reducedMotion } from "./util.ts";

export type SceneSetup = Omit<SceneState, "time">;

export const baseScene = (): SceneSetup => ({
  mood: "stir",
  fill: 0.4,
  stirSpeed: 1,
  ingredients: [],
  sousChefs: 0,
  kitchen: "home",
  hat: "toque",
  rush: false,
  tea: false,
});

type Crop = { x: number; y: number; w: number; h: number };

/** Copies the `crop` rectangle of a `width`-wide buffer into a buffer `crop.w` wide. */
export function copyCrop(from: Uint8Array, width: number, to: Uint8Array, crop: Crop) {
  for (let y = 0; y < crop.h; y++) {
    const start = (crop.y + y) * width + crop.x;
    to.set(from.subarray(start, start + crop.w), y * crop.w);
  }
}

/** Ages thrown ingredients and drops the landed ones. */
export function ageIngredients(scene: SceneSetup, dt: number) {
  scene.ingredients = scene.ingredients.map((i) => ({ ...i, age: i.age + dt })).filter((i) => i.age < THROW_SECONDS);
}

/** 4×4 ordered-dither thresholds, for the pixel dissolve between two pictures. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DISSOLVE_MS = 520;

export interface StageOptions {
  /** Art size in scene pixels; a crop's size when cropping. */
  width?: number;
  height?: number;
  /** Grow the buffer to cover its container (scaled by height), like the app window does. */
  cover?: boolean;
  /** Draw only this part of the scene, composed at `full` size (160×160 by default). */
  crop?: Crop;
  full?: { width: number; height: number };
  /** Fade the kitchen behind the chef, pot and pet, so they stand out. */
  fade?: boolean;
  /** Largest CSS height the art may take when not covering. */
  maxHeight?: () => number;
  /** Fewest device pixels per art pixel. */
  minScale?: number;
  /** CSS pixels per art pixel, whatever the container; shrinks only when it would not fit. */
  fixed?: number;
}

/**
 * A live scene on a canvas: composed and blitted every frame while on screen, scaled by whole
 * device pixels so every art pixel is the same size.
 */
export class Stage {
  readonly canvas: HTMLCanvasElement;
  scene: SceneSetup;
  pet = PET_COLOURS[1];
  /** Device pixels per art pixel. */
  scale = 1;
  visible = false;
  onFrame?: (dt: number, time: number) => void;
  /** Called when the stage scrolls into or out of view. */
  onVisibility?: (visible: boolean) => void;
  pixels: Pixels;
  /** Art size in scene pixels. */
  private art: { width: number; height: number };
  /** Which pixels are the kitchen's, before and after cropping. */
  private background?: Uint8Array;
  private croppedBackground?: Uint8Array;
  private full?: Pixels;
  /** The scene in two other kitchens, to tell the kitchen's pixels from everything else. */
  private others?: [Pixels, Pixels];
  private transition?: { from: ImageData; start: number };

  readonly options: StageOptions;

  constructor(canvas: HTMLCanvasElement, options: StageOptions, scene: Partial<SceneSetup> = {}) {
    this.canvas = canvas;
    this.options = options;
    this.scene = { ...baseScene(), ...scene };
    this.art = options.crop ? { width: options.crop.w, height: options.crop.h } : { width: options.width!, height: options.height! };
    this.pixels = new Pixels(this.art.width, this.art.height);
    // The fade reads the canvas back every frame.
    if (options.fade) canvas.getContext("2d", { willReadFrequently: true });
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === this.visible) return;
      this.visible = entry.isIntersecting;
      this.onVisibility?.(this.visible);
    }, { rootMargin: "120px" }).observe(canvas);
    new ResizeObserver(() => this.fit()).observe(canvas.parentElement!);
    stages.push(this);
    this.draw(0);
    this.fit();
  }

  get accents() {
    const hat = (HATS.find((h) => h.id === this.scene.hat) ?? HATS[0]).colour;
    const kitchen = (KITCHENS.find((k) => k.id === this.scene.kitchen) ?? KITCHENS[0]).accent;
    return [hat, this.pet, kitchen];
  }

  /** CSS pixels per art pixel. */
  get cssScale() {
    return this.scale / (window.devicePixelRatio || 1);
  }

  /** Where a scene coordinate lands on the page, in CSS pixels relative to the viewport. */
  toClient(x: number, y: number) {
    const rect = this.canvas.getBoundingClientRect();
    const s = rect.width / this.pixels.width;
    const { crop } = this.options;
    const origin = crop
      ? { x: this.full!.originX - crop.x, y: this.full!.originY - crop.y }
      : { x: this.pixels.originX, y: this.pixels.originY };
    return { x: rect.left + (x + origin.x) * s, y: rect.top + (y + origin.y) * s };
  }

  /** Resizes the art, e.g. switching between the square and panorama layouts. */
  setArt(width: number, height: number) {
    this.art = { width, height };
    this.fit();
  }

  fit() {
    const box = this.canvas.parentElement!;
    const dpr = window.devicePixelRatio || 1;
    const { cover, minScale = 1 } = this.options;
    const { width, height } = this.art;
    let w = width;
    let h = height;
    if (cover) {
      this.scale = Math.max(minScale, Math.round((box.clientHeight * dpr) / height));
      w = Math.max(width, Math.ceil((box.clientWidth * dpr) / this.scale));
      h = Math.ceil((box.clientHeight * dpr) / this.scale);
    } else {
      const maxHeight = this.options.maxHeight?.() ?? Infinity;
      const fit = Math.min((box.clientWidth * dpr) / width, (maxHeight * dpr) / height);
      this.scale = Math.max(minScale, Math.floor(this.options.fixed ? Math.min(fit, this.options.fixed * dpr) : fit));
    }
    if (this.pixels.width !== w || this.pixels.height !== h) {
      this.pixels = new Pixels(w, h);
      this.transition = undefined;
    }
    this.canvas.style.width = `${(w * this.scale) / dpr}px`;
    this.canvas.style.height = `${(h * this.scale) / dpr}px`;
    this.draw(performance.now() / 1000);
  }

  /** Dissolves from what is on the canvas now to whatever is drawn next. */
  dissolve() {
    if (this.canvas.width === 0 || reducedMotion()) return;
    const ctx = this.canvas.getContext("2d")!;
    this.transition = { from: ctx.getImageData(0, 0, this.canvas.width, this.canvas.height), start: performance.now() };
  }

  draw(time: number) {
    const { crop, fade } = this.options;
    const scene = { ...this.scene, time };
    const size = this.options.full ?? { width: SIZE, height: SIZE };
    if (crop && (this.full?.width !== size.width || this.full.height !== size.height)) {
      this.full = new Pixels(size.width, size.height);
      this.others = undefined;
    }
    const target = crop ? this.full! : this.pixels;
    composeScene(target, scene);
    let background: Uint8Array | undefined;
    if (fade) {
      if (this.others?.[0].width !== target.width || this.others[0].height !== target.height) {
        this.others = [new Pixels(target.width, target.height), new Pixels(target.width, target.height)];
      }
      const kitchens = KITCHENS.filter((k) => k.id !== scene.kitchen);
      const [a, b] = this.others;
      composeScene(a, { ...scene, kitchen: kitchens[0].id });
      composeScene(b, { ...scene, kitchen: kitchens[2].id });
      if (this.background?.length !== target.data.length) this.background = new Uint8Array(target.data.length);
      background = this.background;
      for (let i = 0; i < background.length; i++) background[i] = Number(target.data[i] !== a.data[i] || target.data[i] !== b.data[i]);
    }
    if (crop) {
      copyCrop(target.data, target.width, this.pixels.data, crop);
      if (background) {
        this.croppedBackground ??= new Uint8Array(crop.w * crop.h);
        copyCrop(background, target.width, this.croppedBackground, crop);
        background = this.croppedBackground;
      }
    }
    blit(this.canvas, this.pixels, this.accents);
    if (background) this.fadeBackground(background);
    if (this.transition) this.mix();
  }

  /** Blends the kitchen's pixels most of the way into the paper colour. */
  private fadeBackground(background: Uint8Array) {
    const ctx = this.canvas.getContext("2d")!;
    const image = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    const paperAt = this.pixels.data.indexOf(PAPER);
    if (paperAt < 0) return;
    const paper = image.data.slice(paperAt * 4, paperAt * 4 + 3);
    background.forEach((bg, i) => {
      if (!bg) return;
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = paper[c] + (image.data[i * 4 + c] - paper[c]) * 0.22;
    });
    ctx.putImageData(image, 0, 0);
  }

  private mix() {
    const { from, start } = this.transition!;
    const t = (performance.now() - start) / DISSOLVE_MS;
    if (t >= 1 || from.width !== this.canvas.width || from.height !== this.canvas.height) {
      this.transition = undefined;
      return;
    }
    const ctx = this.canvas.getContext("2d")!;
    const next = ctx.getImageData(0, 0, from.width, from.height);
    for (let y = 0; y < from.height; y++) {
      for (let x = 0; x < from.width; x++) {
        if ((BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 < t) continue;
        const i = (y * from.width + x) * 4;
        next.data.set(from.data.subarray(i, i + 4), i);
      }
    }
    ctx.putImageData(next, 0, 0);
  }
}

const stages: Stage[] = [];

/** One animation loop for every stage on the page; off-screen ones sit still. */
export function runStages() {
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const stage of stages) {
      if (!stage.visible) continue;
      stage.onFrame?.(dt, now / 1000);
      stage.draw(now / 1000);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Redraws every stage at once, e.g. after a theme change while the loop is idle. */
export function redrawStages() {
  for (const stage of stages) stage.draw(performance.now() / 1000);
}
