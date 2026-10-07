// Renders scene frames to PPM files for reviewing the art: node scripts/preview.ts <out-dir>
import { writeFileSync } from "node:fs";
import { Pixels } from "../src/art/pixels.ts";
import { composePetPortrait, composeScene, SIZE, type SceneState } from "../src/art/scene.ts";
import * as sprites from "../src/art/sprites.ts";

for (const [name, value] of Object.entries(sprites)) {
  const list = Array.isArray(value) && typeof value[0] === "string" ? [value] : Array.isArray(value) ? value : [];
  for (const sprite of list as string[][]) {
    if (new Set(sprite.map((r) => r.length)).size > 1) console.error(`ragged sprite ${name}:`, sprite.map((r) => r.length));
  }
}

const PALETTE = [[0xb8, 0xc4, 0xb9], [0x3e, 0x30, 0x2b], [0xb5, 0x53, 0x3c], [0xd6, 0xb4, 0x6a]];
const out = process.argv[2];
const base = { stirSpeed: 1, ingredients: [], sousChefs: 0, hat: "toque", kitchen: "home", rush: false, tea: false } as const;
const frames: [string, SceneState][] = [
  ["1-home-stir", { ...base, time: 0.3, mood: "stir", fill: 0.1, rush: true, tea: true, ingredients: [{ id: "carrot", age: 0.4, sous: true }], sousChefs: 3, pet: { id: "cat", x: 12, facingLeft: false, asleep: false, walking: false, heart: 0.5 } }],
  ["2-truck", { ...base, time: 1.1, mood: "stir", fill: 0.95, kitchen: "truck", hat: "beanie", sousChefs: 1, pet: { id: "dog", x: 20, facingLeft: true, asleep: false, walking: true } }],
  ["3-galley", { ...base, time: 2.0, mood: "idle", fill: 0.6, kitchen: "galley", hat: "pirate", pet: { id: "duck", x: 22, facingLeft: false, asleep: false, walking: false } }],
  ["4-castle", { ...base, time: 5.0, mood: "nap", fill: 0.3, kitchen: "castle", hat: "crown", pet: { id: "capybara", x: 20, facingLeft: false, asleep: true, walking: false } }],
];
for (const [name, state] of frames) {
  const px = new Pixels(SIZE, SIZE);
  composeScene(px, state);
  const body = Buffer.alloc(SIZE * SIZE * 3);
  px.data.forEach((v, i) => body.set(PALETTE[v], i * 3));
  writeFileSync(`${out}/${name}.ppm`, Buffer.concat([Buffer.from(`P6 ${SIZE} ${SIZE} 255\n`), body]));
}

// Pet portraits, one strip.
const PW = 20, PH = 14;
const strip = new Pixels(PW * 6, PH);
for (const [i, id] of (["cat", "dog", "duck", "frog", "snail", "capybara"] as const).entries()) {
  const one = new Pixels(PW, PH);
  composePetPortrait(one, id);
  for (let y = 0; y < PH; y++) strip.data.set(one.data.subarray(y * PW, (y + 1) * PW), y * strip.width + i * PW);
}
const body = Buffer.alloc(strip.width * PH * 3);
strip.data.forEach((v, i) => body.set(PALETTE[v], i * 3));
writeFileSync(`${out}/pets.ppm`, Buffer.concat([Buffer.from(`P6 ${strip.width} ${PH} 255\n`), body]));

// Landscape layout.
{
  const wide = new Pixels(SIZE * 2, SIZE);
  composeScene(wide, { ...base, time: 1.3, mood: "stir", fill: 0.7, sousChefs: 2, pet: { id: "cat", x: 12, facingLeft: false, asleep: false, walking: false } });
  const body = Buffer.alloc(wide.width * wide.height * 3);
  wide.data.forEach((v, i) => body.set(PALETTE[v], i * 3));
  writeFileSync(`${out}/landscape.ppm`, Buffer.concat([Buffer.from(`P6 ${wide.width} ${wide.height} 255\n`), body]));
}
