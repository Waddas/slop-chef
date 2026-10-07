import { CHEF_HEAD, hitTest, THROW_SECONDS, type ChefMood } from "../src/art/scene.ts";
import { INGREDIENT_SPRITES } from "../src/art/sprites.ts";
import { Sounds } from "../src/audio.ts";
import { thumbnail } from "../src/canvas.ts";
import {
  dishName,
  flavourBonus,
  ingredientOf,
  RECIPES,
  RUSH_BONUS,
  RUSH_SESSIONS,
  TEA_BONUS,
  TEA_EVERY_MS,
  TEA_MS,
  UPGRADES,
} from "../src/data.ts";
import { PetWalker } from "../src/pet.ts";
import { quip } from "../src/quips.ts";
import { ageIngredients, Stage } from "./stage.ts";
import { $, bar, dishSlug, el, money, num, reducedMotion, setText, sleep } from "./util.ts";

/** The demo runs this many times faster than real life, so a dish sells every half a minute. */
const SPEED = 40;
const RECIPE = RECIPES[0];
/** A session counts as working for this long after its last token, like the app's. */
const ACTIVE_MS = 3000;
const NAP_MS = 9000;
const PET_NAME = "Miso";
/** Tools the chef mentions in quips: the last few thrown in. */
const RECENT_TOOLS = 5;

type Step =
  | { user: string }
  | { think: number; secs: number; session?: string }
  | { say: string; session?: string }
  | { tool: string; arg: string; result: string; session?: string }
  | { agent: string; tools: string[]; result: string }
  | { sessions: string[] }
  | { idle: number };

const SCRIPT: Step[] = [
  { user: "add a dark mode toggle to the settings page" },
  { think: 70, secs: 1.4 },
  { say: "I'll find where the settings page is rendered first." },
  { tool: "Grep", arg: '"Settings" src/', result: "Found 6 files" },
  { tool: "Read", arg: "src/pages/Settings.tsx", result: "Read 212 lines" },
  { say: "Settings already reads the theme from context, so this needs a switch and a stored preference." },
  { tool: "Edit", arg: "src/pages/Settings.tsx", result: "+24 −3" },
  { tool: "Write", arg: "src/hooks/useColorScheme.ts", result: "Wrote 31 lines" },
  { tool: "Bash", arg: "pnpm test", result: "48 passed" },
  { agent: "Review the diff", tools: ["Read", "Grep", "Read"], result: "No issues found" },
  { say: "Done. Dark mode lives under Settings → Appearance and remembers your choice." },
  { idle: 3 },
  { sessions: ["web", "api", "docs"] },
  { user: "add an end-to-end test for the toggle" },
  { think: 60, secs: 1.2 },
  { tool: "Bash", arg: "cargo test", result: "112 passed", session: "api" },
  { tool: "WebSearch", arg: "playwright emulate color scheme", result: "Did 1 search" },
  { say: "Rewriting the getting-started guide.", session: "docs" },
  { tool: "Glob", arg: "e2e/**/*.spec.ts", result: "Found 9 files" },
  { tool: "Write", arg: "e2e/dark-mode.spec.ts", result: "Wrote 44 lines" },
  { tool: "Edit", arg: "docs/getting-started.md", result: "+18 −40", session: "docs" },
  { tool: "Bash", arg: "pnpm e2e dark-mode", result: "3 passed" },
  { tool: "mcp__github__create_pull_request", arg: '"Add dark mode"', result: "Opened #128" },
  { say: "The test toggles dark mode, reloads, and checks it stuck. PR #128 is up." },
  { sessions: ["web"] },
  { idle: 14 },
];

const toolLabel = (tool: string) => (tool.startsWith("mcp__") ? tool.split("__").slice(1).join(" - ") + " (MCP)" : tool);

/** The hero: a scripted Claude Code session in a terminal, cooked live by the real chef. */
export class Demo {
  readonly stage: Stage;
  private body = $("#term-body");
  private sounds?: Sounds;
  private pet = new PetWalker();
  private hudEl = {
    money: $("#hud-money"),
    dish: $("#hud-dish"),
    bar: $("#hud-bar"),
    amount: $("#hud-amount"),
    bonuses: $("#hud-bonuses"),
    badge: $("#hud-badge"),
    tabs: $("#sessions"),
  };
  private soundButton = $("#sound-toggle");
  private progress = 0;
  private cash = 0;
  private pending = 0;
  private dish = dishName();
  private flavours = new Set<string>();
  private sessions = new Map<string, number>([["web", 0]]);
  private tabs = ["web"];
  private agents = 0;
  private lastActivity = 0;
  private recentTools: string[] = [];
  private teaAt = performance.now() + 20_000;
  private teaUntil = 0;
  private bubbleTimer = 0;
  private visible = () => this.stage.visible;

  constructor() {
    const box = $("#hero-stage");
    this.stage = new Stage($("canvas", box), { width: 160, height: 160, cover: true }, { kitchen: "home", mood: "idle", pet: undefined });
    this.stage.onFrame = (dt) => this.frame(dt);
    // Out of sight, the boil fades out until the chef is back on screen.
    this.stage.onVisibility = (visible) => !visible && this.sounds?.update("idle");
    box.addEventListener("click", (e) => this.click(e));
    box.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.interact(this.stage.scene.tea ? "tea" : "chef");
    });
    this.soundButton.addEventListener("click", () => this.toggleSound());
    this.line("comment", "# slop-chef plugin connected · the chef is listening");
    this.renderTabs();
    this.hud();
    this.run();
  }

  private now() {
    return performance.now();
  }

  private mood(): ChefMood {
    const now = this.now();
    if ([...this.sessions.values()].some((t) => now - t < ACTIVE_MS)) return "stir";
    return now - this.lastActivity > NAP_MS ? "nap" : "idle";
  }

  private activeSessions() {
    const now = this.now();
    return [...this.sessions.values()].filter((t) => now - t < ACTIVE_MS).length;
  }

  private isRush() {
    return this.activeSessions() >= RUSH_SESSIONS;
  }

  private teaActive() {
    return this.now() < this.teaUntil;
  }

  private touch(session = "web") {
    this.sessions.set(session, this.now());
    this.lastActivity = this.now();
  }

  private addTokens(tokens: number, session?: string) {
    this.touch(session);
    const slop = tokens * SPEED * (this.isRush() ? RUSH_BONUS : 1) * (this.teaActive() ? TEA_BONUS : 1);
    // Never more than a pot's worth waiting, so dishes sell one at a time.
    this.pending = Math.min(this.pending + slop, RECIPE.slop);
  }

  private throwIn(tool: string, sous: boolean) {
    this.touch();
    const id = ingredientOf(tool);
    this.stage.scene = { ...this.stage.scene, ingredients: [...this.stage.scene.ingredients, { id, age: 0, sous }] };
    this.flavours.add(id);
    this.recentTools = [...this.recentTools.slice(1 - RECENT_TOOLS), tool];
    this.sounds?.play("plop", { volume: 0.6, delay: THROW_SECONDS * 0.75 });
  }

  private frame(dt: number) {
    const s = this.stage.scene;
    ageIngredients(s, dt);
    if (this.pending > 0) {
      const pour = Math.min(this.pending, Math.max(150, this.pending * 2) * dt);
      this.pending -= pour;
      this.progress += pour;
      if (this.progress >= RECIPE.slop) this.sell();
    }
    const mood = this.mood();
    this.pet.update(dt, "cat", mood === "nap");
    this.stage.scene = {
      ...s,
      mood,
      fill: this.progress / RECIPE.slop,
      stirSpeed: 1 + 0.5 * Math.max(0, this.activeSessions() - 1),
      rush: this.isRush(),
      sousChefs: this.agents,
      tea: !this.teaActive() && this.now() >= this.teaAt,
      pet: this.pet.state("cat", mood === "nap"),
    };
    this.sounds?.update(mood);
    this.hud();
  }

  private sell() {
    const earned = Math.round(RECIPE.slop * RECIPE.pricePerSlop * flavourBonus(this.flavours.size));
    this.progress -= RECIPE.slop;
    this.cash += earned;
    const dish = this.dish;
    this.dish = dishName();
    this.flavours.clear();
    this.sounds?.play("coins");
    const toast = $("#hero-toast");
    toast.hidden = true;
    toast.replaceChildren(el("em", {}, dish), ` earned ${money(earned)}!`);
    void toast.offsetWidth;
    toast.hidden = false;
    const moneyEl = this.hudEl.money;
    moneyEl.classList.remove("bump");
    void moneyEl.offsetWidth;
    moneyEl.classList.add("bump");
    if (!reducedMotion()) {
      const r = moneyEl.getBoundingClientRect();
      const floater = el("div", { class: "floater", style: `left:${r.right + 8 + scrollX}px;top:${r.top + scrollY}px` }, `+${money(earned)}`);
      document.body.append(floater);
      setTimeout(() => floater.remove(), 1700);
    }
    document.dispatchEvent(new CustomEvent("dish-sold", { detail: { dish, earned } }));
  }

  private hud() {
    const fill = this.progress / RECIPE.slop;
    const hud = this.hudEl;
    setText(hud.money, money(this.cash));
    setText(hud.dish, `"${dishSlug(this.dish)}"`);
    setText(hud.bar, bar(fill));
    setText(hud.amount, ` ${num(this.progress)}/${num(RECIPE.slop)} · ${Math.floor(fill * 100)}%`);
    const bonuses = [this.isRush() && `rush hour ×${RUSH_BONUS}`, this.teaActive() && `tea ×${TEA_BONUS}`].filter(Boolean);
    setText(hud.bonuses, bonuses.length ? `# ${bonuses.join(" · ")}` : "");
    // The menu's dot: the first upgrade is affordable.
    hud.badge.hidden = this.cash < UPGRADES[0].baseCost;
    this.renderTabs();
  }

  private renderTabs() {
    const active = this.tabs.map((name) => `${name}:${this.now() - (this.sessions.get(name) ?? 0) < ACTIVE_MS}`).join();
    const host = this.hudEl.tabs;
    if (host.dataset.state === active) return;
    host.dataset.state = active;
    host.replaceChildren(
      ...this.tabs.map((name, i) =>
        el("span", { class: `tab${this.now() - (this.sessions.get(name) ?? 0) < ACTIVE_MS ? " on" : ""}` }, `${i + 1} ${name}`),
      ),
    );
  }

  // ------------------------------------------------------------ Clicks: chef, pet, tea

  private click(e: MouseEvent) {
    const p = this.stage.pixels;
    const rect = this.stage.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * p.width - p.originX;
    const y = ((e.clientY - rect.top) / rect.height) * p.height - p.originY;
    const hit = hitTest({ ...this.stage.scene, time: 0 }, x, y);
    if (hit) this.interact(hit);
  }

  private interact(target: "chef" | "tea" | "pet") {
    const scene = this.stage.scene;
    switch (target) {
      case "chef":
        this.say(
          quip({ mood: () => this.mood(), isRush: () => this.isRush(), recentToolNames: () => this.recentTools }),
          CHEF_HEAD,
        );
        break;
      case "tea":
        this.teaUntil = this.now() + TEA_MS / SPEED;
        this.teaAt = this.teaUntil + TEA_EVERY_MS / SPEED;
        this.sounds?.play("plop", { volume: 0.5 });
        this.say(`Ahh, tea. Stirring ×${TEA_BONUS} for ten minutes!`, CHEF_HEAD);
        break;
      case "pet":
        this.pet.pet();
        this.say(`${PET_NAME} ♥`, { x: scene.pet!.x + 6, y: CHEF_HEAD.y + 18 });
        break;
    }
  }

  private say(text: string, at: { x: number; y: number }) {
    const bubble = $("#hero-bubble");
    const box = $("#hero-stage").getBoundingClientRect();
    const point = this.stage.toClient(at.x, at.y);
    bubble.textContent = text;
    bubble.style.left = `${point.x - box.left}px`;
    bubble.style.top = `${point.y - box.top}px`;
    bubble.hidden = false;
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = window.setTimeout(() => (bubble.hidden = true), 3500);
  }

  private async toggleSound() {
    const button = this.soundButton;
    const on = () => button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!on()));
    $("span", button).textContent = on() ? "sound on" : "sound off";
    if (!this.sounds) {
      this.sounds = new Sounds();
      this.sounds.configure({ volume: 2, ambient: true }, true);
      await this.sounds.load().catch(() => {});
    }
    // Read the button again: it may have been toggled back while the sounds loaded.
    this.sounds.configure({ volume: 2, ambient: true }, !on());
  }

  // ------------------------------------------------------------ The terminal

  private line(className: string, ...children: (Node | string)[]) {
    const p = el("p", { class: className }, ...children);
    this.body.append(p);
    while (this.body.children.length > 40) this.body.firstElementChild!.remove();
    return p;
  }

  private tag(session?: string) {
    return session && session !== "web" ? el("span", { class: "comment" }, `[${session}] `) : "";
  }

  private async waitVisible() {
    while (!this.visible() || document.hidden) await sleep(250);
  }

  private async run() {
    await sleep(900);
    for (;;) {
      for (const step of SCRIPT) {
        await this.waitVisible();
        await this.step(step);
      }
    }
  }

  private async step(step: Step) {
    if ("user" in step) {
      const text = el("span");
      const caret = el("span", { class: "caret" });
      this.line("user", el("span", { class: "prompt" }, "❯ "), text, caret);
      await sleep(500);
      for (const ch of step.user) {
        text.textContent += ch;
        await sleep(28 + Math.random() * 40);
      }
      await sleep(350);
      caret.remove();
      this.touch();
    } else if ("think" in step) {
      const count = el("span");
      this.line("thinking", this.tag(step.session), "✻ Thinking… ", count);
      const ticks = Math.round(step.secs * 10);
      for (let i = 1; i <= ticks; i++) {
        this.addTokens(step.think / ticks, step.session);
        count.textContent = `(${Math.round((step.think * i) / ticks)} tokens)`;
        await sleep(100);
      }
    } else if ("say" in step) {
      const text = el("span");
      this.line("", this.tag(step.session), el("span", { class: "bullet" }, "⏺"), text);
      for (const word of step.say.split(/(?<= )/)) {
        text.textContent += word;
        this.addTokens(word.length / 4, step.session);
        await sleep(45 + Math.random() * 50);
      }
      await sleep(300);
    } else if ("tool" in step) {
      const bullet = el("span", { class: "bullet running" }, "⏺");
      this.line("", this.tag(step.session), bullet, el("span", { class: "tool-name" }, toolLabel(step.tool)), `(${step.arg})`);
      this.addTokens(step.arg.length / 4 + 12, step.session);
      if (step.session && step.session !== "web") this.throwIn(step.tool, false);
      else await this.handOver(step.tool, bullet);
      await sleep(500 + Math.random() * 400);
      bullet.classList.remove("running");
      this.line("result", "  ⎿  ", step.result);
      await sleep(300);
    } else if ("agent" in step) {
      const bullet = el("span", { class: "bullet running" }, "⏺");
      this.line("", bullet, el("span", { class: "tool-name" }, "Task"), `(${step.agent})`);
      await this.handOver("Agent", bullet);
      this.agents = 1;
      for (const tool of step.tools) {
        await sleep(700);
        this.line("result", "  ⎿  ", el("span", { class: "bullet sub" }, "⏺"), `${tool}(…)`);
        this.addTokens(40);
        this.throwIn(tool, true);
      }
      await sleep(900);
      this.agents = 0;
      bullet.classList.remove("running");
      this.line("result", "  ⎿  ", step.result);
      await sleep(300);
    } else if ("sessions" in step) {
      this.tabs = step.sessions;
      for (const name of step.sessions) this.touch(name);
      for (const name of [...this.sessions.keys()]) if (!step.sessions.includes(name)) this.sessions.delete(name);
      if (step.sessions.length > 1) {
        this.line("comment", `# ${step.sessions.length} sessions at once: rush hour`);
        this.keepBusy(step.sessions.slice(1));
      }
    } else {
      this.line("comment", "");
      await sleep(step.idle * 1000);
    }
  }

  /** Background sessions keep writing while they are open. */
  private async keepBusy(names: string[]) {
    while (names.every((n) => this.tabs.includes(n))) {
      await this.waitVisible();
      for (const name of names) this.addTokens(4 + Math.random() * 6, name);
      await sleep(600);
    }
  }

  /** Flies an ingredient from the terminal line to the chef's hand, who throws it in. */
  private async handOver(tool: string, from: HTMLElement) {
    const scale = this.stage.cssScale;
    const sprite = INGREDIENT_SPRITES[ingredientOf(tool)];
    if (reducedMotion()) return this.throwIn(tool, false);
    const canvas = thumbnail(sprite[0].length + 2, sprite.length + 2, [], (px) => px.sprite(sprite, 1, 1), true);
    canvas.style.width = `${canvas.width * scale}px`;
    canvas.style.height = `${canvas.height * scale}px`;
    canvas.className = "flyer";
    const start = from.getBoundingClientRect();
    // The chef throws from his hand, just below his head; land the sprite where his throw starts.
    const hand = this.stage.toClient(CHEF_HEAD.x - 3 - 3 - 1, CHEF_HEAD.y + 20 - 3 - 1);
    const sx = start.left + start.width / 2 - (canvas.width * scale) / 2 + scrollX;
    const sy = start.top + start.height / 2 - (canvas.height * scale) / 2 + scrollY;
    const dx = hand.x + scrollX - sx;
    const dy = hand.y + scrollY - sy;
    canvas.style.left = `${sx}px`;
    canvas.style.top = `${sy}px`;
    document.body.append(canvas);
    const frames = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const lift = Math.sin(t * Math.PI) * Math.min(120, 40 + Math.abs(dx) * 0.25);
      return { transform: `translate(${dx * t}px, ${dy * t - lift}px) rotate(${t * 360}deg)` };
    });
    const flight = canvas.animate(frames, { duration: 650, easing: "cubic-bezier(0.4, 0, 0.6, 1)" });
    await flight.finished.catch(() => {});
    canvas.remove();
    this.throwIn(tool, false);
  }
}
