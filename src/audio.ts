import type { ChefMood } from "./art/scene.ts";

type Sound = "boil" | "plop" | "clank1" | "clank2" | "clank3" | "coins";
const SOUNDS: Sound[] = ["boil", "plop", "clank1", "clank2", "clank3", "coins"];

/** Master gain for each volume setting: off, low, medium, high. */
export const VOLUME_LEVELS = ["Off", "Low", "Medium", "High"] as const;
const VOLUME_GAIN = [0, 0.25, 0.5, 1];

export interface SoundSettings {
  /** Index into `VOLUME_LEVELS`. */
  volume: number;
  /** Bubbling and ladle knocks while Claude is working. */
  ambient: boolean;
}

/** Boil loop gain while stirring; it fades in and out over a few seconds. */
const BOIL_GAIN = 0.6;
const BOIL_FADE = 1.5;

export class Sounds {
  private ctx = new AudioContext();
  private master = this.ctx.createGain();
  private boil = this.ctx.createGain();
  private buffers = new Map<Sound, AudioBuffer>();
  private nextClank = 0;
  private stirring = false;
  private muted = false;
  private settings: SoundSettings = { volume: 2, ambient: true };

  constructor() {
    this.master.connect(this.ctx.destination);
    this.boil.connect(this.master);
    this.master.gain.value = 0;
    this.boil.gain.value = 0;
    // Browsers may start audio suspended until the first click.
    document.addEventListener("mousedown", () => this.ctx.resume(), { once: true });
  }

  async load() {
    await Promise.all(
      SOUNDS.map(async (name) => {
        const data = await (await fetch(`${import.meta.env.BASE_URL}sounds/${name}.wav`)).arrayBuffer();
        this.buffers.set(name, await this.ctx.decodeAudioData(data));
      }),
    );
    const loop = this.ctx.createBufferSource();
    loop.buffer = this.buffers.get("boil")!;
    loop.loop = true;
    loop.connect(this.boil);
    loop.start();
    await this.ctx.resume().catch(() => {});
  }

  configure(settings: SoundSettings, muted = this.muted) {
    this.settings = settings;
    this.muted = muted;
    const gain = muted ? 0 : VOLUME_GAIN[settings.volume];
    this.master.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.3);
    this.updateBoil();
  }

  /** Follows the chef: the boil fades in while stirring, with an occasional ladle knock. */
  update(mood: ChefMood) {
    const stirring = mood === "stir" && this.settings.ambient;
    if (stirring !== this.stirring) {
      this.stirring = stirring;
      this.updateBoil();
    }
    const now = this.ctx.currentTime;
    if (!stirring) {
      this.nextClank = 0;
    } else if (this.nextClank === 0) {
      this.nextClank = now + 5 + Math.random() * 5;
    } else if (now >= this.nextClank) {
      this.play((["clank1", "clank2", "clank3"] as const)[Math.floor(Math.random() * 3)], { volume: 0.25 });
      this.nextClank = now + 6 + Math.random() * 8;
    }
  }

  play(name: Sound, { volume = 1, delay = 0 } = {}) {
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    const start = this.ctx.currentTime + delay;
    source.buffer = buffer;
    source.playbackRate.value = 0.92 + Math.random() * 0.16;
    // A short attack avoids clicks at the start of a sample.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.03);
    source.connect(gain).connect(this.master);
    source.start(start);
  }

  private updateBoil() {
    this.boil.gain.setTargetAtTime(this.stirring ? BOIL_GAIN : 0, this.ctx.currentTime, BOIL_FADE);
  }
}
