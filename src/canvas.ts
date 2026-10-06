import { Pixels } from "./art/pixels.ts";

type Rgb = [number, number, number];

const hexToRgb = (hex: string): Rgb => {
  const h = hex.trim().replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
};

/** The theme's scene colours, used for paper and ink pixels. */
let paper: Rgb = [255, 255, 255];
let ink: Rgb = [0, 0, 0];

export function setSceneColours(paperHex: string, inkHex: string) {
  paper = hexToRgb(paperHex);
  ink = hexToRgb(inkHex);
}

/**
 * Copies a pixel buffer onto a canvas of the same size; `accents` are the hat and pet colours.
 * With `clearBackground`, paper connected to the edges is left transparent.
 */
export function blit(
  canvas: HTMLCanvasElement,
  pixels: Pixels,
  accents: string[],
  clearBackground = false,
  scene?: { paper: string; ink: string },
) {
  if (canvas.width !== pixels.width) canvas.width = pixels.width;
  if (canvas.height !== pixels.height) canvas.height = pixels.height;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(pixels.width, pixels.height);
  const base = scene ? [hexToRgb(scene.paper), hexToRgb(scene.ink)] : [paper, ink];
  const palette = [...base, ...accents.map(hexToRgb)];
  const background = clearBackground ? edgePaper(pixels) : undefined;
  pixels.data.forEach((value, i) => image.data.set([...palette[value], background?.[i] ? 0 : 255], i * 4));
  ctx.putImageData(image, 0, 0);
}

/** Marks the paper pixels reachable from the buffer's edges without crossing other colours. */
function edgePaper({ width, height, data }: Pixels) {
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || data[i] !== 0) continue;
    seen[i] = 1;
    const x = i % width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (i >= width) stack.push(i - width);
    if (i < width * (height - 1)) stack.push(i + width);
  }
  return seen;
}

/** Draws into a fresh canvas, for menu thumbnails. */
export function thumbnail(
  width: number,
  height: number,
  accents: string[],
  draw: (px: Pixels) => void,
  clearBackground = false,
  scene?: { paper: string; ink: string },
) {
  const pixels = new Pixels(width, height);
  draw(pixels);
  const canvas = document.createElement("canvas");
  blit(canvas, pixels, accents, clearBackground, scene);
  return canvas;
}

/**
 * Sizes a canvas to the largest whole number of device pixels per art pixel that fits,
 * so every art pixel is drawn the same size.
 */
export function fitCrisp(canvas: HTMLCanvasElement, width: number, height = Infinity) {
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min(width / canvas.width, height / canvas.height);
  const scale = Math.max(1, Math.floor(fit * dpr)) / dpr;
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
}
