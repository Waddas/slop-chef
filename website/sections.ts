import { Pixels } from "../src/art/pixels.ts";
import { CHEF_HEAD, composePetPortrait, composePortrait, composeScene, PET_PORTRAIT, PORTRAIT, SIZE } from "../src/art/scene.ts";
import { INGREDIENT_SPRITES } from "../src/art/sprites.ts";
import { fitCrisp, thumbnail } from "../src/canvas.ts";
import {
  GOALS,
  HATS,
  INGREDIENTS,
  KITCHENS,
  PET_COLOURS,
  PETS,
  RECIPES,
  UPGRADES,
  type IngredientId,
  type KitchenId,
  type PetId,
} from "../src/data.ts";
import { PetWalker } from "../src/pet.ts";
import { THEMES, type Theme } from "../src/themes.ts";
import { ageIngredients, baseScene, copyCrop, Stage } from "./stage.ts";
import { $, bar, clickPoint, el, money, num, onceVisible, reducedMotion, setText, sleep } from "./util.ts";

/** Called after a theme change, to redraw pictures that are not live. */
export const refreshers: (() => void)[] = [];

/** A stage whose pet wanders about on its own. */
function walkingPet(stage: Stage, id: PetId, asleep = () => false) {
  const walker = new PetWalker();
  walker.x = 4 + Math.random() * 10;
  return (dt: number) => {
    walker.update(dt, id, asleep());
    stage.scene.pet = walker.state(id, asleep());
  };
}

// ---------------------------------------------------------------- How it works

export function howItWorks() {
  // Tokens: the pot fills over and over.
  const tokens = new Stage($<HTMLCanvasElement>("#art-tokens"), { fade: true, fixed: 3, crop: { x: 44, y: 86, w: 108, h: 58 } }, { kitchen: "cabin" });
  const tokensBar = $("#tokens-bar");
  const tokensCount = $("#tokens-count");
  let fill = 0;
  tokens.onFrame = (dt) => {
    fill = (fill + dt / 9) % 1;
    tokens.scene.fill = fill;
    setText(tokensBar, bar(fill, 14));
    setText(tokensCount, `${num(fill * RECIPES[0].slop)} slop`);
  };

  // Tools: the chef throws in each ingredient in turn; the list lights up with it.
  const tools = new Stage($<HTMLCanvasElement>("#art-tools"), { fade: true, fixed: 4, crop: { x: 40, y: 78, w: 92, h: 66 } });
  const list = $("#tool-list");
  const TOOL_OF: Record<IngredientId, string> = {
    carrot: "Bash", onion: "Edit", potato: "Read", chilli: "Grep", fish: "WebFetch", mushroom: "Agent", mystery: "mcp__x", herb: "TodoWrite",
  };
  const rows = INGREDIENTS.map((ingredient) => {
    const button = el("button", { "aria-label": `${ingredient.tools}: ${ingredient.name}` });
    const icon = () => thumbnail(9, 7, [], (px) => px.sprite(INGREDIENT_SPRITES[ingredient.id], 0, 0), true);
    let canvas = icon();
    button.append(canvas, el("span", {}, ingredient.name), el("span", { class: "tool" }, ingredient.tools));
    const scale = () => fitCrisp(canvas, 22, 18);
    refreshers.push(() => {
      const next = icon();
      canvas.replaceWith(next);
      canvas = next;
      scale();
    });
    scale();
    list.append(el("li", {}, button));
    return { ingredient, button };
  });
  let next = 0;
  let wait = 0.6;
  const throwOne = (index: number) => {
    rows.forEach((r, i) => r.button.classList.toggle("lit", i === index));
    tools.scene.ingredients = [...tools.scene.ingredients, { tool: TOOL_OF[rows[index].ingredient.id], age: 0, sous: false }];
  };
  rows.forEach((r, i) =>
    r.button.addEventListener("click", () => {
      throwOne(i);
      next = (i + 1) % rows.length;
      wait = 2.4;
    }),
  );
  tools.onFrame = (dt) => {
    ageIngredients(tools.scene, dt);
    if ((wait -= dt) > 0) return;
    throwOne(next);
    next = (next + 1) % rows.length;
    wait = 1.5;
  };

  // Subagents: the prep table, three sous-chefs at work.
  const sous = new Stage($<HTMLCanvasElement>("#art-sous"), { fade: true, fixed: 3, crop: { x: 52, y: 90, w: 108, h: 54 } }, { sousChefs: 3, kitchen: "galley" });
  let sousWait = 1;
  sous.onFrame = (dt) => {
    ageIngredients(sous.scene, dt);
    if ((sousWait -= dt) > 0) return;
    sous.scene.ingredients = [...sous.scene.ingredients, { tool: ["Read", "Grep", "Bash"][Math.floor(Math.random() * 3)], age: 0, sous: true }];
    sousWait = 1.2 + Math.random();
  };

  // Rush hour: the fire roars.
  new Stage($<HTMLCanvasElement>("#art-rush"), { fade: true, fixed: 3, crop: { x: 40, y: 86, w: 108, h: 58 } }, { rush: true, stirSpeed: 2, fill: 0.8, kitchen: "castle" });

  // Idle: chef and cat asleep.
  const nap = new Stage($<HTMLCanvasElement>("#art-nap"), { fade: true, fixed: 3, crop: { x: 0, y: 86, w: 108, h: 58 } }, { mood: "nap", fill: 0.3, kitchen: "cabin" });
  nap.onFrame = walkingPet(nap, "cat", () => true);

  // Tea: click to drink, it comes back a little later.
  const tea = new Stage($<HTMLCanvasElement>("#art-tea"), { fade: true, fixed: 3, crop: { x: 14, y: 86, w: 108, h: 58 } }, { mood: "idle", tea: true, kitchen: "truck", hat: "beanie" });
  const teaButton = tea.canvas.parentElement!;
  teaButton.addEventListener("click", async () => {
    if (!tea.scene.tea) return;
    tea.scene.tea = false;
    tea.scene.mood = "stir";
    tea.scene.stirSpeed = 1.6;
    teaButton.setAttribute("aria-label", "Ahh. Stirring ×1.15!");
    await sleep(5000);
    tea.scene = { ...tea.scene, tea: true, mood: "idle", stirSpeed: 1 };
    teaButton.setAttribute("aria-label", "Drink the tea");
  });

  // Pets: a heart now and then, and on every click.
  const pet = new Stage($<HTMLCanvasElement>("#art-pet"), { fade: true, fixed: 4, crop: { x: 0, y: 104, w: 64, h: 40 } }, { kitchen: "home" });
  pet.pet = PET_COLOURS[2];
  const walker = new PetWalker();
  let love = 2;
  pet.onFrame = (dt) => {
    walker.update(dt, "dog", false);
    if ((love -= dt) <= 0) {
      walker.pet();
      love = 6;
    }
    pet.scene.pet = walker.state("dog", false);
  };
  pet.canvas.parentElement!.addEventListener("click", () => {
    walker.pet();
    love = 6;
  });
}

// ---------------------------------------------------------------- Kitchens

const KITCHEN_INFO: Record<KitchenId, { blurb: string; hat: string; pet: PetId }> = {
  home: { blurb: "Where it all begins. Wainscoting, a kettle, a window onto a tree, and a mouse who thinks nobody's noticed.", hat: "toque", pet: "cat" },
  truck: { blurb: "Hatch up, queue forming. Cars roll past, customers wave, and a pigeon has opinions about the awning.", hat: "beanie", pet: "dog" },
  cabin: { blurb: "Logs on the fire and snow at the window. Sparks crackle, and sometimes a deer wanders by to watch.", hat: "viking", pet: "capybara" },
  galley: { blurb: "Below deck with the barrels and the rope. Gulls outside the portholes, and a whale who keeps checking in.", hat: "pirate", pet: "duck" },
  castle: { blurb: "Torches, banners and hanging hams. Mind the window: the dragon drops by more often than you'd like.", hat: "crown", pet: "frog" },
  space: { blurb: "Zero-gravity slop. Blinking consoles, twinkling stars, the odd comet, and an astronaut drifting past.", hat: "tophat", pet: "snail" },
};
const DWELL_S = 9;

export function kitchens() {
  const box = $("#kitchen-stage");
  const stage = new Stage($<HTMLCanvasElement>("canvas", box), {
    full: { width: 240, height: SIZE },
    crop: { x: 0, y: 44, w: 240, h: 102 },
    maxHeight: () => Math.min(520, window.innerHeight * 0.6),
  }, { fill: 0.65 });
  const tabs = $("#kitchen-tabs");
  let current = 0;
  // Visitors who prefer less motion pick kitchens themselves.
  let auto = !reducedMotion();
  let dwell = 0;
  let petFrame = walkingPet(stage, "cat");
  let throwWait = 2;

  const buttons = KITCHENS.map((kitchen, i) => {
    const picture = () => {
      const canvas = thumbnail(96, 56, [HATS[0].colour, PET_COLOURS[1], kitchen.accent], (px) => {
        const scene = new Pixels(SIZE, SIZE);
        composeScene(scene, { ...baseScene(), time: 1, mood: "idle", kitchen: kitchen.id });
        copyCrop(scene.data, SIZE, px.data, { x: 56, y: 88, w: 96, h: 56 });
      });
      fitCrisp(canvas, 120);
      return canvas;
    };
    let canvas = picture();
    const button = el(
      "button",
      {
        class: "kitchen-tab",
        role: "tab",
        id: `kitchen-tab-${kitchen.id}`,
        "aria-controls": "kitchen-stage",
        "aria-selected": "false",
        onclick: () => select(i, true),
      },
      canvas,
      el("span", {}, kitchen.name),
      el("span", { class: "tag" }, kitchen.cost ? money(kitchen.cost) : "free"),
      el("span", { class: "timer" }),
    );
    refreshers.push(() => {
      const next = picture();
      canvas.replaceWith(next);
      canvas = next;
    });
    tabs.append(button);
    return button;
  });
  const timers = buttons.map((b) => $(".timer", b));

  // Arrow keys move between tabs, as in any tab list.
  tabs.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    select((current + step + KITCHENS.length) % KITCHENS.length, true);
    buttons[current].focus();
  });

  function select(index: number, byUser = false) {
    if (byUser) auto = false;
    if (index !== current || byUser) stage.dissolve();
    current = index;
    dwell = 0;
    const kitchen = KITCHENS[index];
    const info = KITCHEN_INFO[kitchen.id];
    stage.scene = { ...stage.scene, kitchen: kitchen.id, hat: info.hat, ingredients: [] };
    petFrame = walkingPet(stage, info.pet);
    buttons.forEach((b, i) => {
      b.classList.toggle("selected", i === index);
      b.classList.toggle("auto", i === index && auto);
      b.setAttribute("aria-selected", String(i === index));
      b.tabIndex = i === index ? 0 : -1;
    });
    box.setAttribute("aria-labelledby", buttons[index].id);
    $("#kitchen-title").textContent = `slop-chef — ~/kitchens/${kitchen.id}`;
    $("#kitchen-blurb").replaceChildren(el("b", {}, kitchen.name), ` · ${kitchen.cost ? money(kitchen.cost) : "free"}. `, info.blurb);
  }

  stage.onFrame = (dt) => {
    petFrame(dt);
    ageIngredients(stage.scene, dt);
    if ((throwWait -= dt) <= 0) {
      const tools = ["Bash", "Edit", "Read", "Grep", "WebFetch", "mcp__x"];
      stage.scene.ingredients = [...stage.scene.ingredients, { tool: tools[Math.floor(Math.random() * tools.length)], age: 0, sous: false }];
      throwWait = 2 + Math.random() * 3;
    }
    if (!auto) return;
    // The bar under the current tab follows the time until the next kitchen, and stops when it does.
    if ((dwell += dt) >= DWELL_S) select((current + 1) % KITCHENS.length);
    timers[current].style.transform = `scaleX(${dwell / DWELL_S})`;
  };
  select(0);
}

// ---------------------------------------------------------------- Wardrobe

const HAT_LINES: Record<string, string> = {
  toque: "Classic. Professional. Slightly floppy.",
  beanie: "Cosy. Very indie food truck.",
  boater: "Summer slop season!",
  party: "It's somebody's birthday. Probably.",
  pirate: "Arr. Slop ahoy.",
  viking: "Pillage the pantry!",
  tophat: "Slop, but make it fancy.",
  crown: "The Slop King has arrived.",
};
const PET_NAMES: Record<PetId, string> = { cat: "Miso", dog: "Biscuit", duck: "Quackers", frog: "Ribbit", snail: "Gary", capybara: "Chill Bill" };

export function wardrobe() {
  const box = $("#wardrobe-stage");
  const stage = new Stage($<HTMLCanvasElement>("canvas", box), {
    crop: { x: 2, y: 68, w: 120, h: 76 },
    maxHeight: () => Math.min(460, window.innerHeight * 0.6),
  }, { fill: 0.5 });
  let petFrame = walkingPet(stage, "cat");
  stage.onFrame = (dt) => petFrame(dt);
  let bubbleTimer = 0;

  const say = (text: string, at = CHEF_HEAD) => {
    const bubble = $("#wardrobe-bubble");
    const rect = box.getBoundingClientRect();
    const point = stage.toClient(at.x, at.y);
    bubble.textContent = text;
    bubble.style.left = `${point.x - rect.left}px`;
    bubble.style.top = `${point.y - rect.top}px`;
    bubble.hidden = true;
    void bubble.offsetWidth;
    bubble.hidden = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => (bubble.hidden = true), 2600);
  };

  const hatCards = $("#hat-cards");
  const petCards = $("#pet-cards");
  const swatches = $("#pet-swatches");

  /** Marks one button of a group as chosen. */
  const choose = (buttons: HTMLElement[], index: number) =>
    buttons.forEach((b, i) => {
      b.classList.toggle("selected", i === index);
      b.setAttribute("aria-pressed", String(i === index));
    });

  /** A shop card whose picture can be redrawn, e.g. for a new theme or pet colour. */
  const card = (picture: () => HTMLCanvasElement, size: [number, number], name: string, price: string, onclick: () => void) => {
    const button = el("button", { class: "card", "aria-pressed": "false", onclick }, el("span", { class: "label" }, name), el("span", { class: "price" }, price));
    const draw = () => {
      const canvas = picture();
      button.querySelector("canvas")?.remove();
      button.prepend(canvas);
      requestAnimationFrame(() => fitCrisp(canvas, ...size));
    };
    draw();
    return { button, draw };
  };

  const hats = HATS.map((hat, i) =>
    card(
      () => thumbnail(PORTRAIT.width, PORTRAIT.height, [hat.colour], (px) => composePortrait(px, hat.id), true),
      [60, 72],
      hat.name,
      hat.cost ? money(hat.cost) : "free",
      () => {
        if (stage.scene.hat === hat.id) return;
        stage.dissolve();
        stage.scene.hat = hat.id;
        choose(hats.map((h) => h.button), i);
        say(HAT_LINES[hat.id]);
      },
    ),
  );
  hatCards.append(...hats.map((h) => h.button));
  choose(hats.map((h) => h.button), 0);

  let petId: PetId = "cat";
  const pets = PETS.map((pet, i) =>
    card(
      () => thumbnail(PET_PORTRAIT.width, PET_PORTRAIT.height, [HATS[0].colour, stage.pet], (px) => composePetPortrait(px, pet.id), true),
      [84, 64],
      pet.name,
      money(pet.cost),
      () => {
        if (petId === pet.id) return;
        stage.dissolve();
        petId = pet.id;
        petFrame = walkingPet(stage, petId);
        choose(pets.map((p) => p.button), i);
        // The new pet appears on the next frame; say its name above where it stands.
        requestAnimationFrame(() => say(`${PET_NAMES[pet.id]} ♥`, { x: (stage.scene.pet?.x ?? 10) + 6, y: CHEF_HEAD.y + 18 }));
      },
    ),
  );
  petCards.append(...pets.map((p) => p.button));
  choose(pets.map((p) => p.button), 0);

  const paints = PET_COLOURS.map((colour, i) =>
    el("button", {
      class: "swatch",
      style: `background:${colour}`,
      "aria-label": `Paint the pet ${colour}`,
      onclick: () => {
        stage.pet = colour;
        choose(paints, i);
        for (const p of pets) p.draw();
      },
    }),
  );
  swatches.append(...paints);
  choose(paints, PET_COLOURS.indexOf(stage.pet));

  box.addEventListener("click", () => say(HAT_LINES[stage.scene.hat]));
  refreshers.push(() => {
    for (const c of [...hats, ...pets]) c.draw();
  });
}

// ---------------------------------------------------------------- Progression

const STAR: string[] = [
  "....#....",
  "...#c#...",
  "...#c#...",
  "####c####",
  "#ccccccc#",
  ".#ccccc#.",
  "..#c#c#..",
  ".#c#.#c#.",
  ".##...##.",
];

export function progression() {
  const list = $("#recipe-list");
  const meters = RECIPES.map((recipe) => {
    const meter = el("span", { class: "bar" }, bar(0, 16));
    list.append(
      el(
        "li",
        {},
        el("span", { class: "name" }, recipe.name, el("small", {}, `pot size ${recipe.potSize}`)),
        el("span", { class: "price" }, money(recipe.slop * recipe.pricePerSlop)),
        el("span", { class: "meter" }, meter, el("span", { class: "comment" }, `${num(recipe.slop)} slop`)),
      ),
    );
    return meter;
  });
  // Bars show each pot's size on a log scale, so the jump from gruel to Michelin reads at a glance.
  const size = (slop: number) => Math.log(slop / 2_000) / Math.log(RECIPES.at(-1)!.slop / 2_000);
  onceVisible(list, async () => {
    for (const [i, meter] of meters.entries()) {
      const target = size(RECIPES[i].slop);
      for (let step = 1; step <= 16; step++) {
        meter.textContent = bar((target * step) / 16, 16);
        await sleep(16);
      }
    }
  });

  const upgrades = $("#upgrade-list");
  for (const upgrade of UPGRADES) {
    upgrades.append(
      el("li", {}, el("b", {}, upgrade.name), el("small", {}, upgrade.description), el("span", { class: "lvl" }, `lv 1 → ${upgrade.max}`)),
    );
  }

  const stars = $("#star-row");
  const drawStars = () =>
    stars.replaceChildren(
      ...Array.from({ length: 5 }, (_, i) => {
        const canvas = thumbnail(STAR[0].length, STAR.length, ["#e0b43c"], (px) => px.sprite(STAR, 0, 0), true);
        canvas.style.transitionDelay = `${i * 0.12}s`;
        requestAnimationFrame(() => fitCrisp(canvas, 36));
        return canvas;
      }),
    );
  drawStars();
  refreshers.push(drawStars);
  onceVisible(stars, () => stars.classList.add("in"));

  const goals = $("#goal-list");
  const items = GOALS.map(({ text }) => {
    const li = el("li", {}, el("span", { class: "check" }), text);
    goals.append(li);
    return li;
  });
  const count = $("#goal-count");
  const done = 9;
  count.textContent = `# 0/${items.length}`;
  onceVisible(goals, async () => {
    for (let i = 0; i < done; i++) {
      await sleep(260);
      items[i].classList.add("done");
      $(".check", items[i]).textContent = "✓";
      count.textContent = `# ${i + 1}/${items.length}`;
    }
  });
}

// ---------------------------------------------------------------- Themes

export function themes(current: () => string, choose: (id: string, from?: { x: number; y: number }) => void) {
  const grid = $("#theme-grid");
  const crop = { x: 40, y: 92, w: 80, h: 52 };
  const scene = new Pixels(SIZE, SIZE);
  composeScene(scene, { ...baseScene(), time: 1, mood: "idle", fill: 0.4 });
  const card = (theme: Theme) => {
    const canvas = thumbnail(crop.w, crop.h, [HATS[0].colour, PET_COLOURS[1], KITCHENS[0].accent], (px) => copyCrop(scene.data, SIZE, px.data, crop), false, theme);
    return el(
      "button",
      {
        class: "theme-card",
        "data-theme": theme.id,
        style: `background:${theme.paper}`,
        "aria-label": `${theme.name} theme`,
        onclick: (e: MouseEvent) => choose(theme.id, clickPoint(e)),
      },
      canvas,
      el(
        "span",
        { class: "label", style: `background:${theme.chrome};color:${theme.chromeText};border-color:${theme.border}` },
        theme.name,
        el("span", {}, ...theme.dots.map((c) => el("i", { style: `background:${c}` }))),
      ),
    );
  };
  grid.replaceChildren(...THEMES.map(card));
  const mark = () =>
    grid.querySelectorAll<HTMLElement>(".theme-card").forEach((c) => {
      c.classList.toggle("selected", c.dataset.theme === current());
      c.setAttribute("aria-pressed", String(c.dataset.theme === current()));
    });
  mark();
  refreshers.push(mark);
}

// ---------------------------------------------------------------- Window modes

const MODE_CAPTIONS: Record<string, string> = {
  floating: "Floating: the chef sits in his own little window. Drag him anywhere, pin him on top, resize him from the corner.",
  tray: "Tray: he lives behind the menu bar icon. Click to open him right under it; click away and he tucks himself back in.",
  panorama: "Panorama: a wide strip with scenery either side of the kitchen. Just the money and the menu, more room for the view.",
};

export function modes() {
  const desktop = $("#desktop");
  const box = $("#desk-stage");
  const stage = new Stage($<HTMLCanvasElement>("canvas", box), { width: 160, height: 160, cover: true }, { fill: 0.55, hat: "boater", kitchen: "truck" });
  const pet = walkingPet(stage, "dog");
  let wait = 1;
  stage.onFrame = (dt) => {
    pet(dt);
    ageIngredients(stage.scene, dt);
    if ((wait -= dt) <= 0) {
      stage.scene.ingredients = [...stage.scene.ingredients, { tool: ["Read", "Edit", "Bash"][Math.floor(Math.random() * 3)], age: 0, sous: false }];
      wait = 1.8 + Math.random() * 2;
    }
  };
  const caption = $("#mode-caption");
  const set = (mode: string) => {
    desktop.dataset.mode = mode;
    stage.setArt(mode === "panorama" ? 240 : 160, mode === "panorama" ? 120 : 160);
    caption.textContent = MODE_CAPTIONS[mode];
    for (const b of document.querySelectorAll<HTMLElement>("#mode-tabs .seg")) {
      b.classList.toggle("selected", b.dataset.mode === mode);
      b.setAttribute("aria-selected", String(b.dataset.mode === mode));
    }
  };
  for (const b of document.querySelectorAll<HTMLElement>("#mode-tabs .seg")) b.addEventListener("click", () => set(b.dataset.mode!));
  $("#tray-icon").addEventListener("click", () => set(desktop.dataset.mode === "tray" ? "floating" : "tray"));
  set("floating");
  const clock = () => ($("#clock").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  clock();
  setInterval(clock, 30_000);
}

// ---------------------------------------------------------------- Final call to action

export function finale() {
  const box = $("#final-stage");
  const stage = new Stage($<HTMLCanvasElement>("canvas", box), { width: 240, height: 120, cover: true }, { mood: "nap", fill: 0.3, kitchen: "cabin", hat: "beanie" });
  let awake = false;
  stage.onFrame = walkingPet(stage, "cat", () => !awake);
  let timer = 0;
  const cta = $("#final-cta");
  const wake = () => {
    clearTimeout(timer);
    awake = true;
    stage.scene.mood = "stir";
  };
  const sleepSoon = () => {
    timer = window.setTimeout(() => {
      awake = false;
      stage.scene.mood = "nap";
    }, 1800);
  };
  // Hovering or tabbing to the download buttons wakes him.
  cta.addEventListener("pointerenter", wake);
  cta.addEventListener("pointerleave", sleepSoon);
  cta.addEventListener("focusin", wake);
  cta.addEventListener("focusout", sleepSoon);
}
