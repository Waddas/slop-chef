import { setEventPace } from "../src/art/kitchens.ts";
import { setSceneColours } from "../src/canvas.ts";
import { dishName, RECIPES } from "../src/data.ts";
import { applyThemeColours, systemTheme, THEMES, themeById } from "../src/themes.ts";
import icon from "../src-tauri/icons/128x128@2x.png";
import { Demo } from "./demo.ts";
import { Wordmark } from "./logo.ts";
import { finale, howItWorks, kitchens, modes, progression, refreshers, themes, wardrobe } from "./sections.ts";
import { redrawStages, runStages } from "./stage.ts";
import { $, clickPoint, dishSlug, el, money, onceVisible, reducedMotion, sleep } from "./util.ts";

/** The latest release's installers, under the fixed names the release workflow gives them. */
const LATEST = "https://github.com/Waddas/slop-chef/releases/latest/download";
const RELEASES: Record<"mac" | "windows", string> = {
  mac: `${LATEST}/SlopChef-macOS.dmg`,
  windows: `${LATEST}/SlopChef-Windows-setup.exe`,
};
const THEME_KEY = "slop-chef-site-theme";

const stored = () => {
  try {
    return localStorage.getItem(THEME_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};

let theme = themeById(stored() ?? systemTheme());

/** Mixes two #rrggbb colours, `t` of the way from `a` to `b`. */
function mix(a: string, b: string, t: number) {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
}
let wordmark: Wordmark | undefined;

function paintTheme(id: string) {
  theme = themeById(id);
  applyThemeColours(theme);
  setSceneColours(theme.paper, theme.ink);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.paper);
  $("#theme-name").textContent = theme.name;
  for (const button of document.querySelectorAll<HTMLElement>("#theme-menu button")) {
    button.classList.toggle("selected", button.dataset.theme === theme.id);
  }
  wordmark?.refresh();
  for (const refresh of refreshers) refresh();
  redrawStages();
}

/** Switches theme; with a click point, the new theme opens out from it in a circle. */
function chooseTheme(id: string, from?: { x: number; y: number }) {
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    // Private windows may refuse storage; the theme still applies for this visit.
  }
  const doc = document as Document & { startViewTransition?: (update: () => void) => unknown };
  if (!from || !doc.startViewTransition || reducedMotion()) return paintTheme(id);
  const root = document.documentElement.style;
  root.setProperty("--vt-x", `${from.x}px`);
  root.setProperty("--vt-y", `${from.y}px`);
  root.setProperty("--vt-r", `${Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y))}px`);
  doc.startViewTransition(() => paintTheme(id));
}

function themeMenu() {
  const button = $("#theme-button");
  const menu = $("#theme-menu");
  const group = (title: string, dark: boolean) => [
    el("h4", {}, `# ${title}`),
    ...THEMES.filter((t) => t.dark === dark).map((t) =>
      el(
        "button",
        {
          role: "menuitem",
          tabindex: "-1",
          "data-theme": t.id,
          onclick: (e: MouseEvent) => {
            const from = clickPoint(e);
            close(true);
            chooseTheme(t.id, from);
          },
        },
        el("span", { class: "swatch-pair", style: `background:linear-gradient(135deg, ${t.paper} 50%, ${t.prompt} 50%)` }),
        t.name,
      ),
    ),
  ];
  menu.replaceChildren(...group("light", false), ...group("dark", true));
  const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const open = () => {
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    (items.find((i) => i.dataset.theme === theme.id) ?? items[0]).focus();
  };
  const close = (refocus = false) => {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
  };
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.hidden) open();
    else close();
  });
  // Arrow keys move through the themes; Escape closes the menu and returns to its button.
  menu.addEventListener("keydown", (e) => {
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items[(next + items.length) % items.length].focus();
    } else if (e.key === "Tab") {
      close();
    }
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target as Node)) close();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && close(true));
}

function nav() {
  const bar = $("#nav");
  const update = () => bar.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", update, { passive: true });
  update();
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".nav-links a")];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const link of links) link.classList.toggle("active", link.hash === `#${entry.target.id}`);
      }
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  for (const link of links) {
    const section = document.querySelector(link.hash);
    if (section) observer.observe(section);
  }
}

/** Fades elements in as they scroll into view, staggering siblings. */
function reveals() {
  const items = [...document.querySelectorAll<HTMLElement>(".reveal")];
  if (reducedMotion()) return items.forEach((item) => item.classList.add("in"));
  const observer = new IntersectionObserver(
    (entries) => {
      const shown = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
      shown.forEach((item, i) => {
        item.style.setProperty("--delay", `${Math.min(i, 6) * 0.08}s`);
        item.classList.add("in");
        observer.unobserve(item);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
  );
  for (const item of items) observer.observe(item);
}

/** Section commands type themselves out when they come into view. */
function typedCommands() {
  for (const cmd of document.querySelectorAll<HTMLElement>("[data-type]")) {
    const text = cmd.textContent!;
    if (reducedMotion()) {
      cmd.classList.add("typed");
      continue;
    }
    cmd.textContent = "";
    onceVisible(cmd, async () => {
      cmd.classList.add("typing");
      for (let i = 1; i <= text.length; i++) {
        cmd.textContent = text.slice(0, i);
        await sleep(i < 2 ? 0 : 35 + Math.random() * 45);
      }
      cmd.classList.replace("typing", "typed");
    }, 0.6);
  }
}

/** A conveyor of sold dishes, seeded with made-up ones and fed by the demo. */
function ticker() {
  const track = $("#ticker");
  const entry = (dish: string, earned: number) =>
    el("span", {}, el("span", { class: "prompt" }, "❯ "), `sold "${dishSlug(dish)}" `, el("b", {}, `+${money(earned)}`));
  const items = Array.from({ length: 14 }, (_, i) => {
    const recipe = RECIPES[i % 4];
    return entry(dishName(), recipe.slop * recipe.pricePerSlop * (1 + 0.04 * (1 + (i % 6))));
  });
  // Two copies, so the loop is seamless at -50%.
  track.replaceChildren(...items, ...items.map((n) => n.cloneNode(true)));
}

/** Platform-aware download buttons. */
function downloads() {
  const windows = /Windows/i.test(navigator.userAgent);
  $<HTMLAnchorElement>("[data-download]").href = RELEASES[windows ? "windows" : "mac"];
  if (windows) {
    for (const os of document.querySelectorAll("[data-os]")) os.textContent = "Windows";
    for (const use of document.querySelectorAll(".hero .os-icon use")) use.setAttribute("href", "#i-windows");
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-release]")) {
    link.href = RELEASES[link.dataset.release as "mac" | "windows"];
  }
}

async function main() {
  for (const img of document.querySelectorAll<HTMLImageElement>("img[data-icon]")) img.src = icon;
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href = icon;
  paintTheme(theme.id);
  // Kitchen events (birds, whales, the dragon) happen more often here than in the app, so visitors see them.
  setEventPace(5);
  wordmark = new Wordmark($<HTMLCanvasElement>("#wordmark"), () => [theme.prompt, mix(theme.prompt, "#000000", 0.45), mix(theme.prompt, "#ffffff", 0.35)]);
  const fitWordmark = () => {
    const dpr = devicePixelRatio || 1;
    const available = $(".hero-copy").clientWidth;
    const scale = Math.max(1, Math.min(Math.floor((available * dpr) / wordmark!.width), Math.floor(5 * dpr)));
    const canvas = $<HTMLCanvasElement>("#wordmark");
    canvas.style.width = `${(canvas.width * scale) / dpr}px`;
    canvas.style.height = `${(canvas.height * scale) / dpr}px`;
  };
  fitWordmark();
  new ResizeObserver(fitWordmark).observe($(".hero-copy"));

  themeMenu();
  nav();
  downloads();
  ticker();
  new Demo();
  howItWorks();
  kitchens();
  wardrobe();
  progression();
  themes(() => theme.id, chooseTheme);
  modes();
  finale();
  // The pictures above were drawn in this theme's colours; mark the current theme card.
  paintTheme(theme.id);
  runStages();
  reveals();
  typedCommands();

  // Follow the system appearance until a theme is picked.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!stored()) paintTheme(systemTheme());
  });
}

main();
