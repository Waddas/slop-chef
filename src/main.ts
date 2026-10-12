import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { Pixels } from "./art/pixels.ts";
import { CHEF_HEAD, composeScene, hitTest, SIZE, THROW_SECONDS, type SceneState } from "./art/scene.ts";
import { Sounds } from "./audio.ts";
import { blit, setSceneColours } from "./canvas.ts";
import { applyThemeColours, systemTheme, themeById } from "./themes.ts";
import {
  HATS,
  INGREDIENTS,
  KITCHENS,
  PET_COLOURS,
  RUSH_BONUS,
  starBonus,
  TEA_BONUS,
  type Layout,
  type Recipe,
} from "./data.ts";
import { Game } from "./game.ts";
import { PetWalker } from "./pet.ts";
import { quip } from "./quips.ts";
import { formatMoney, formatNumber, Ui, type CursorStatus, type Look, type PluginStatus } from "./ui.ts";

type SlopEvent =
  | { kind: "tokens"; session: string; agent: string | null; tokens: number; source: string }
  | { kind: "tool"; session: string; agent: string | null; name: string; command: string | null; source: string };

/**
 * Art size of each layout, in scene pixels. The panorama crops the empty wall above the kitchen
 * and shows a little scenery either side, so the scene fills the strip.
 */
const ART: Record<Layout, { width: number; height: number }> = {
  square: { width: SIZE, height: SIZE },
  panorama: { width: 240, height: 120 },
};

interface Settings {
  pinned: boolean;
  muted: boolean;
  panorama: boolean;
  trayMode: boolean;
  claude: boolean;
  codex: boolean;
}
/** Smallest card height, in CSS pixels. */
const MIN_HEIGHT = 140;
/** Transparent border around the card for its shadow; matches `--margin` in styles.css. */
const MARGIN = 14;
/** Height of the optional terminal title bar; matches `--bar` in styles.css. */
const TITLE_BAR = 28;
/** Cells in the text progress bar. */
const BAR_CELLS = 20;

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const app = $("#app");
const canvas = $<HTMLCanvasElement>("#scene");
const bubble = $("#bubble");
let pixels = new Pixels(SIZE, SIZE);
let scene: SceneState | undefined;
const game = new Game();
const sounds = new Sounds();
let layout: Layout = "square";
/** Whether the window stays on top; a tray setting the title bar can toggle. */
let pinned = true;
/** Tray mode: the window opens from the tray icon, anchored to it, without a title bar. */
let trayMode = false;
/** Whether Claude Code and Codex sessions count, and whether Codex is set up here to show its setting. */
let sources = { claude: true, codex: true };
let codexFound = false;
let cursor: CursorStatus = { found: false, installed: false, declined: false };
/** Shop items shown in place of the chosen ones while previewing them. */
let preview: Look = {};
const activePet = () => preview.pet ?? game.save.pets.active;
const ui = new Ui(game, sounds, {
  layout: () => layout,
  trayMode: () => trayMode,
  sources: () => sources,
  codexFound: () => codexFound,
  findCodex: async () => {
    codexFound = await invoke<boolean>("codex_found");
    ui.refresh();
  },
  cursor: () => cursor,
  findCursor: async () => {
    cursor = await invoke<CursorStatus>("cursor_status");
    ui.refresh();
  },
  setTheme: (id) => applyTheme(id),
  setTitleBar: (on, style) => applyTitleBar(() => game.setTitleBar(on, style)),
  preview: (look) => (preview = look),
});
const pet = new PetWalker();
const appWindow = getCurrentWindow();

const dpr = () => window.devicePixelRatio || 1;

/** The title bar shows when switched on, except in tray mode. */
const showTitleBar = () => game.save.titleBar && !trayMode;
const titleBarHeight = () => (showTitleBar() ? TITLE_BAR : 0);
/** Height of the card below the title bar, where the scene is drawn. */
const stageHeight = () => app.clientHeight - titleBarHeight();

/** Device pixels per art pixel that best fits the current stage height. */
const pixelScale = () => Math.max(1, Math.round((stageHeight() * dpr()) / ART[layout].height));

/** Window size (CSS pixels) where the layout's art is drawn at exactly `scale` device pixels per pixel. */
function windowSize(layout: Layout, scale: number) {
  const art = ART[layout];
  const width = (art.width * scale) / dpr() + 2 * MARGIN;
  return new LogicalSize(width, (art.height * scale) / dpr() + titleBarHeight() + 2 * MARGIN);
}

function applyTheme(id: string) {
  const theme = themeById(id);
  game.setTheme(theme.id);
  applyThemeColours(theme);
  setSceneColours(theme.paper, theme.ink);
  ui.refresh();
}

/** Applies a change that shows or hides the title bar, keeping the art at the same pixel scale. */
function applyTitleBar(change: () => void) {
  const scale = pixelScale();
  change();
  document.body.dataset.titleBar = String(showTitleBar());
  document.body.dataset.titleBarStyle = game.save.titleBarStyle;
  appWindow.setSize(windowSize(layout, scale));
}

/** A text progress bar: full blocks, a half block, then dots. */
function progressBar(fraction: number) {
  const cells = Math.max(0, Math.min(1, fraction)) * BAR_CELLS;
  const full = Math.floor(cells);
  const half = cells - full >= 0.5 ? "▌" : "";
  return "█".repeat(full) + half + "·".repeat(BAR_CELLS - full - half.length);
}

/** Switches layout, keeping the art at the same pixel scale. */
function applyLayout(next: Layout) {
  const scale = pixelScale();
  layout = next;
  document.body.dataset.layout = next;
  appWindow.setSize(windowSize(next, scale));
}

/** Rebuilds the scene buffer so it covers the window at a whole-pixel scale. */
function fitScene() {
  const scale = pixelScale();
  const width = Math.ceil((app.clientWidth * dpr()) / scale);
  const height = Math.ceil((stageHeight() * dpr()) / scale);
  if (pixels.width !== width || pixels.height !== height) pixels = new Pixels(width, height);
  canvas.style.width = `${(width * scale) / dpr()}px`;
  canvas.style.height = `${(height * scale) / dpr()}px`;
}

function render(time: number) {
  const s = game.save;
  const recipe = game.recipe;
  const mood = game.mood();
  const petId = activePet();
  const kitchen = preview.kitchen ?? s.kitchen;
  const hat = preview.hat ?? s.hat;
  scene = {
    time,
    mood,
    fill: s.progress / recipe.slop,
    stirSpeed: 1 + 0.5 * Math.max(0, game.activeSessions() - 1),
    ingredients: game.ingredients,
    sousChefs: game.activeAgents(),
    kitchen,
    hat,
    rush: game.isRush(),
    tea: game.teaReady(),
    pet: petId ? pet.state(petId, mood === "nap") : undefined,
  };
  composeScene(pixels, scene);
  const hatColour = (HATS.find((h) => h.id === hat) ?? HATS[0]).colour;
  const petColour = (petId && s.pets.colours[petId]) || PET_COLOURS[1];
  const kitchenColour = (KITCHENS.find((k) => k.id === kitchen) ?? KITCHENS[0]).accent;
  blit(canvas, pixels, [hatColour, petColour, kitchenColour]);

  $("#money").textContent = formatMoney(s.money) + (s.stars ? ` ${"★".repeat(Math.min(s.stars, 5))}` : "");
  const dish = `"${s.dish.replace(/^The /, "").toLowerCase().replaceAll(" ", "-")}"`;
  const flag = `--recipe ${recipe.id}`;
  if ($("#dish").textContent !== dish || $("#recipe").textContent !== flag) {
    $("#dish").textContent = dish;
    $("#recipe").textContent = flag;
    fitCommand();
  }
  const fill = s.progress / recipe.slop;
  $("#bar").textContent = progressBar(fill);
  $("#amount").textContent = ` ${formatNumber(s.progress)}/${formatNumber(recipe.slop)} · ${Math.floor(fill * 100)}%`;

  const bonuses = [
    needsText(recipe),
    game.isRush() && `rush hour ×${RUSH_BONUS}`,
    game.teaActive() && `tea ×${TEA_BONUS}`,
    s.stars > 0 && `★ ×${starBonus(s.stars)}`,
  ].filter(Boolean);
  $("#bonuses").textContent = bonuses.length ? `# ${bonuses.join(" · ")}` : "";

  $("#badge").hidden = game.affordableUpgrades() === 0 && s.ordersSeen;
}

/** For a special: what the pantry is short of to cook it again after this one. */
function needsText(recipe: Recipe) {
  const short = game
    .shortfall(recipe, false)
    .map(([id, n]) => `${formatNumber(n)} ${INGREDIENTS.find((i) => i.id === id)!.name.toLowerCase()}`);
  return short.length ? `next one short of ${short.join(", ")}` : "";
}

/** Shrinks the cook command's text when it is too long for one line, so it is never cut off. */
function fitCommand() {
  const line = $(".command");
  line.style.fontSize = "";
  if (line.scrollWidth > line.clientWidth) {
    line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * line.clientWidth) / line.scrollWidth}px`;
  }
}

/** Shows a speech bubble above a point in scene coordinates. */
let bubbleTimer = 0;
function say(text: string, at: { x: number; y: number }) {
  // The bubble is positioned inside the card, so offsets are relative to it.
  const rect = canvas.getBoundingClientRect();
  const card = app.getBoundingClientRect();
  const scale = rect.width / pixels.width;
  bubble.textContent = text;
  bubble.style.left = `${rect.left - card.left + (at.x + pixels.originX) * scale}px`;
  bubble.style.top = `${rect.top - card.top + (at.y + pixels.originY) * scale}px`;
  bubble.hidden = false;
  clearTimeout(bubbleTimer);
  bubbleTimer = window.setTimeout(() => (bubble.hidden = true), 4000);
}

/** Handles a click on the scene; returns false when nothing was hit, so the window can be dragged. */
function clickScene(e: MouseEvent) {
  if (!scene) return false;
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * pixels.width - pixels.originX;
  const y = ((e.clientY - rect.top) / rect.height) * pixels.height - pixels.originY;
  switch (hitTest(scene, x, y)) {
    case "chef":
      say(quip(game), CHEF_HEAD);
      return true;
    case "tea":
      if (game.drinkTea()) {
        sounds.play("plop", { volume: 0.5 });
        say(`Ahh, tea. Stirring ×${TEA_BONUS} for ten minutes!`, CHEF_HEAD);
      }
      return true;
    case "pet": {
      const id = scene.pet!.id;
      pet.pet();
      const name = game.save.pets.names[id];
      if (name) say(`${name} ♥`, { x: scene.pet!.x + 6, y: CHEF_HEAD.y + 18 });
      return true;
    }
    default:
      return false;
  }
}

function wireWindow() {
  // No browser context menu (Reload, Inspect Element) in the companion window.
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("mousedown", (e) => {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || target.closest("button, input, .modal, #grip, #dish")) return;
    // In tray mode the window stays anchored to the tray icon.
    if (!clickScene(e) && !trayMode) appWindow.startDragging();
  });
  $("#menu").addEventListener("click", () => (ui.isOpen ? ui.close() : ui.menu()));
  $("#dish").addEventListener("click", () => ui.nameDish());
  $("#tb-close").addEventListener("click", () => appWindow.hide());
  $("#tb-pin").addEventListener("click", () => {
    pinned = !pinned;
    invoke("set_pinned", { pinned });
  });
  $("#tb-pano").addEventListener("click", () => invoke("set_panorama", { panorama: layout !== "panorama" }));
  wireTitleHints();
  wireResize();
  window.addEventListener("resize", () => {
    fitScene();
    fitCommand();
  });
}

/** Hovering a title bar button shows what it does in place of the path. */
function wireTitleHints() {
  const title = $("#titlebar span");
  const path = title.textContent!;
  const hints: [string, () => string][] = [
    ["#tb-close", () => "hide to tray"],
    ["#tb-pin", () => (pinned ? "unpin" : "pin on top")],
    ["#tb-pano", () => (layout === "panorama" ? "square view" : "panorama view")],
  ];
  for (const [selector, hint] of hints) {
    const button = $(selector);
    const show = () => (title.textContent = `slop-chef — ${hint()}`);
    button.addEventListener("mouseenter", show);
    button.addEventListener("mouseleave", () => (title.textContent = path));
    // Pinning keeps the pointer on the button, so show its new action; the others hide or resize the window.
    button.addEventListener("click", () => (selector === "#tb-pin" ? show() : (title.textContent = path)));
  }
}

/** The grip resizes in whole-pixel steps, keeping the layout's shape. */
function wireResize() {
  const grip = $("#grip");
  let start: { x: number; y: number; height: number } | undefined;
  let current = 0;
  grip.addEventListener("pointerdown", (e) => {
    grip.setPointerCapture(e.pointerId);
    start = { x: e.screenX, y: e.screenY, height: app.clientHeight };
    current = pixelScale();
  });
  grip.addEventListener("pointermove", (e) => {
    if (!start) return;
    const art = ART[layout];
    const height = start.height + ((e.screenX - start.x) / (art.width / art.height) + (e.screenY - start.y)) / 2;
    const minScale = Math.ceil((MIN_HEIGHT * dpr()) / art.height);
    const scale = Math.max(minScale, Math.round((height * dpr()) / art.height));
    if (scale !== current) {
      current = scale;
      appWindow.setSize(windowSize(layout, scale));
    }
  });
  grip.addEventListener("pointerup", () => (start = undefined));
}

async function main() {
  await game.load();
  // The first start follows the system appearance; after that the saved theme sticks.
  applyTheme(game.save.theme ?? systemTheme());
  game.onSold = (sale) => {
    sounds.play("coins");
    ui.sold(sale);
    ui.refresh();
  };
  await listen<SlopEvent>("slop", ({ payload }) => {
    if (payload.kind === "tokens") game.addTokens(payload.session, payload.tokens, payload.agent);
    else {
      game.addTool(payload.session, payload.name, payload.agent, payload.command);
      sounds.play("plop", { volume: 0.6, delay: THROW_SECONDS * 0.75 });
    }
  });
  const settings = await invoke<Settings>("settings");
  sounds.configure(game.save.sound, settings.muted);
  await listen<Settings>("settings", ({ payload }) => {
    sounds.configure(game.save.sound, payload.muted);
    pinned = payload.pinned;
    sources = { claude: payload.claude, codex: payload.codex };
    if (payload.trayMode !== trayMode) applyTitleBar(() => (trayMode = payload.trayMode));
    const next = payload.panorama ? "panorama" : "square";
    if (next !== layout) applyLayout(next);
    ui.refresh();
  });
  sounds.load().catch((err) => console.error("sounds failed to load", err));
  wireWindow();
  document.fonts.ready.then(fitCommand);
  layout = settings.panorama ? "panorama" : "square";
  pinned = settings.pinned;
  trayMode = settings.trayMode;
  sources = { claude: settings.claude, codex: settings.codex };
  document.body.dataset.layout = layout;
  document.body.dataset.titleBar = String(showTitleBar());
  document.body.dataset.titleBarStyle = game.save.titleBarStyle;
  appWindow.setSize(windowSize(layout, pixelScale()));
  fitScene();
  // Tokens produced while the app was closed are sent once the page is listening.
  await invoke("frontend_ready");

  const status = await invoke<PluginStatus>("plugin_status");
  cursor = await invoke<CursorStatus>("cursor_status");
  if (!status.installed && !status.declined) ui.plugin();
  else if (cursor.found && !cursor.installed && !cursor.declined) ui.cursorPrompt();

  let last = performance.now();
  const frame = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    game.update(dt);
    const active = activePet();
    if (active) pet.update(dt, active, game.mood() === "nap");
    sounds.update(game.mood());
    render(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main();
