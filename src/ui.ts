import { invoke } from "@tauri-apps/api/core";
import { VOLUME_LEVELS, type Sounds } from "./audio.ts";
import { Pixels } from "./art/pixels.ts";
import { composePetPortrait, composePortrait, composeScene, PET_PORTRAIT, PORTRAIT, SIZE } from "./art/scene.ts";
import { INGREDIENT_SPRITES } from "./art/sprites.ts";
import { setEventPace } from "./art/kitchens.ts";
import { fitCrisp, thumbnail } from "./canvas.ts";
import {
  GOALS,
  HATS,
  INGREDIENTS,
  KITCHENS,
  LARDER,
  MAX_ORDERS,
  ORDER_BONUS,
  PET_COLOURS,
  PETS,
  SECRET_AGAIN,
  SECRET_FIRST,
  SECRETS,
  SPECIALS,
  UPGRADES,
  dishName,
  flavourBonus,
  michelinNeeded,
  needsOf,
  orderText,
  seasoningBonus,
  slopPerToken,
  starBonus,
  type Hat,
  type IngredientId,
  type KitchenId,
  type Layout,
  type Order,
  type PetId,
} from "./data.ts";
import type { CatchUp, Game, Sale, TitleBarStyle } from "./game.ts";
import { THEMES, themeById } from "./themes.ts";

export interface PluginStatus {
  installed: boolean;
  declined: boolean;
  live: boolean;
}

export interface CursorStatus {
  /** Cursor is set up here, so its setting is worth showing. */
  found: boolean;
  installed: boolean;
  declined: boolean;
}

const number = new Intl.NumberFormat();
export const formatMoney = (amount: number) => `$${number.format(Math.floor(amount))}`;
export const formatNumber = (n: number) => number.format(Math.floor(n));

type Child = Node | string | null | undefined | false;

const ingredientIcon = (id: IngredientId) => thumbnail(7, 7, [], (px) => px.sprite(INGREDIENT_SPRITES[id], 1, 1), true);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  ...children: Child[]
) {
  const node = document.createElement(tag);
  const { class: className, ...rest } = props;
  Object.assign(node, rest);
  if (className) node.className = className;
  for (const child of children) if (child) node.append(child);
  return node;
}

const EYE_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
  <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" /><circle cx="8" cy="8" r="2" />
</svg>`;

/** Items shown in the scene in place of the chosen ones while previewing them. */
export interface Look {
  kitchen?: KitchenId;
  hat?: string;
  pet?: PetId;
}

/** What the UI needs from the app around it. */
export interface UiHost {
  layout: () => Layout;
  trayMode: () => boolean;
  /** Whether Claude Code and Codex sessions count. */
  sources: () => { claude: boolean; codex: boolean };
  /** Whether Codex is set up here, so its setting is worth showing. */
  codexFound: () => boolean;
  /** Checks again whether Codex is set up; it may have been installed since launch. */
  findCodex: () => void;
  /** Whether Cursor is set up here and has our hooks. */
  cursor: () => CursorStatus;
  /** Checks Cursor's hooks again, then redraws the page. */
  findCursor: () => void;
  setTheme: (id: string) => void;
  setTitleBar: (on: boolean, style: TitleBarStyle) => void;
  preview: (look: Look) => void;
}

/** The single modal the menu pages render into, plus the sale toast. */
export class Ui {
  private modal = document.querySelector<HTMLDivElement>("#modal")!;
  private title = this.modal.querySelector("h2")!;
  private body = this.modal.querySelector<HTMLDivElement>(".body")!;
  private backButton = this.modal.querySelector<HTMLButtonElement>(".back")!;
  private money = this.modal.querySelector<HTMLSpanElement>(".money")!;
  private back?: () => void;
  private toastEl = document.querySelector<HTMLDivElement>("#toast")!;
  private previewEl = document.querySelector<HTMLDivElement>("#preview")!;
  private buyButton = this.previewEl.querySelector<HTMLButtonElement>(".buy")!;
  private previewing?: { cost: number; buy: () => void; scroll: number };
  private page?: () => Node;
  private toastTimer?: number;
  private game: Game;
  private sounds: Sounds;
  private host: UiHost;

  constructor(game: Game, sounds: Sounds, host: UiHost) {
    this.game = game;
    this.sounds = sounds;
    this.host = host;
    this.modal.querySelector(".close")!.addEventListener("click", () => this.close());
    this.backButton.addEventListener("click", () => this.back?.());
    this.buyButton.addEventListener("click", () => this.endPreview(true));
    this.previewEl.querySelector(".return")!.addEventListener("click", () => this.endPreview(false));
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.target instanceof HTMLInputElement) return;
      if (this.previewing) this.endPreview(false);
      else if (!this.isOpen) return;
      else if (this.back) this.back();
      else this.close();
    });
    this.toastEl.querySelector(".close")!.addEventListener("click", () => (this.toastEl.hidden = true));
  }

  get isOpen() {
    return !this.modal.hidden;
  }

  /** Redraws the open page, keeping its scroll position. */
  refresh() {
    if (this.previewing) this.buyButton.disabled = this.previewing.cost > this.game.save.money;
    if (!this.page || this.modal.hidden) return;
    this.money.textContent = formatMoney(this.game.save.money);
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(this.page());
    // Card pictures fill their card; list icons stay about text height.
    const iconSize = Math.min(window.innerWidth, window.innerHeight) * 0.05;
    for (const canvas of this.body.querySelectorAll("canvas")) {
      if (canvas.closest(".icon")) fitCrisp(canvas, iconSize, iconSize);
      else fitCrisp(canvas, canvas.parentElement!.clientWidth);
    }
    this.body.scrollTop = scroll;
  }

  close() {
    this.modal.hidden = true;
    this.page = undefined;
  }

  /** Hides the shop and shows an item in the scene, with Buy and Back (or Esc) to return to the shop. */
  private preview(name: string, cost: number, look: Look, buy: () => void) {
    this.previewing = { cost, buy, scroll: this.body.scrollTop };
    this.host.preview(look);
    this.modal.hidden = true;
    this.previewEl.querySelector("p")!.textContent = `Previewing ${name}`;
    this.buyButton.textContent = `Buy ${formatMoney(cost)}`;
    this.buyButton.disabled = cost > this.game.save.money;
    this.previewEl.hidden = false;
  }

  private endPreview(buy: boolean) {
    const previewing = this.previewing;
    if (!previewing) return;
    this.stopPreview();
    if (buy) previewing.buy();
    this.modal.hidden = false;
    this.refresh();
    this.body.scrollTop = previewing.scroll;
  }

  private stopPreview() {
    if (!this.previewing) return;
    this.previewing = undefined;
    this.previewEl.hidden = true;
    this.host.preview({});
  }

  /** Adds an eye button that previews the card's item, for items not owned yet. */
  private previewable(card: HTMLElement, owned: boolean, show: () => void) {
    if (owned) return card;
    const eye = el("button", { class: "box eye", title: "Preview", onclick: show });
    eye.innerHTML = EYE_ICON;
    return el("div", { class: "slot" }, card, eye);
  }

  toast(content: Node, ms = 6000) {
    this.toastEl.querySelector("p")!.replaceChildren(content);
    this.toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), ms);
  }

  sold(sale: Sale) {
    // The toast would cover the chef's hat.
    if (this.previewing) return;
    const notes = sale.notes.flatMap((note) => [el("br"), el("small", {}, note)]);
    this.toast(el("span", {}, el("em", {}, sale.dish), ` earned ${formatMoney(sale.earned)}!`, ...notes), 6000 + 2000 * sale.notes.length);
  }

  /**
   * Shows a page; Back (or Esc) returns to `back`, the page it belongs under. `showMoney` adds the money
   * to the header.
   */
  private open(title: string, back: (() => void) | undefined, page: () => Node, showMoney = false) {
    this.stopPreview();
    this.title.textContent = title;
    this.page = page;
    this.back = back;
    this.backButton.hidden = !back;
    this.money.hidden = !showMoney;
    this.modal.hidden = false;
    this.body.scrollTop = 0;
    this.refresh();
  }

  /** A shop under the menu, with the money shown in the header. */
  private openShop(title: string, page: () => Node) {
    this.open(title, () => this.menu(), page, true);
  }

  /** Runs a purchase or choice, then redraws the page. */
  private act(action: () => void) {
    return () => {
      action();
      this.refresh();
    };
  }

  menu() {
    const pages: [string, () => void][] = [
      ["Recipes", () => this.recipes()],
      ["Upgrades", () => this.upgrades()],
      ["Pantry", () => this.pantry()],
      ["Orders", () => this.orders()],
      ["Cookbook", () => this.cookbook()],
      ["Kitchens", () => this.kitchens()],
      ["Hats", () => this.hats()],
      ["Pets", () => this.pets()],
      ["Goals", () => this.goals()],
      ["Michelin Stars", () => this.michelin()],
      ["Stats", () => this.stats()],
      ["Settings", () => this.settings()],
      ["Tip the chef", () => invoke("open_tip")],
    ];
    this.open("Menu", undefined, () =>
      el(
        "div",
        { class: "menu-grid" },
        ...pages.map(([name, show]) => {
          const news =
            (name === "Upgrades" && this.game.affordableUpgrades() > 0) || (name === "Orders" && !this.game.save.ordersSeen);
          const extra = news ? " •" : "";
          return el("button", { class: "row", onclick: show }, name + extra);
        }),
      ),
    );
  }

  /**
   * The pot's base dish and its specials. Cooking one changes the dish in the pot (its slop carries over); a special
   * takes its ingredients then and keeps cooking while the pantry lasts.
   */
  recipes() {
    this.open("Recipes", () => this.menu(), () => {
      const game = this.game;
      const pot = game.save.upgrades.potSize;
      const cooking = game.recipe;
      const next = SPECIALS.filter((r) => r.potSize === pot + 1);
      const ingredientName = (id: IngredientId) => INGREDIENTS.find((i) => i.id === id)!.name.toLowerCase();
      const filled = Math.floor((game.save.progress / cooking.slop) * 100);
      return el(
        "div",
        {},
        el(
          "p",
          { class: "lead" },
          "In the pot: ",
          el("b", {}, cooking.name),
          ` · ${filled}% · ${cooking.needs ? "special" : "base dish"}`,
        ),
        el(
          "div",
          { class: "rows" },
          ...[game.base, ...SPECIALS.filter((r) => r.potSize === pot)].map((recipe) => {
            const short = game.shortfall(recipe);
            const current = recipe.id === cooking.id;
            const ordered = game.save.orders.some((o) => o.kind === "recipe" && o.recipe === recipe.id);
            const uses = needsOf(recipe).map(([id, count]) => {
              const missing = short.find(([shortId]) => shortId === id)?.[1];
              const have = count - (missing ?? 0);
              return el(
                "span",
                { class: missing ? "short" : "" },
                `${formatNumber(count)} ${ingredientName(id)}${missing ? ` (have ${formatNumber(have)})` : ""}`,
              );
            });
            return el(
              "div",
              { class: `row${current ? " selected" : ""}` },
              el(
                "span",
                { class: "recipe" },
                el("span", {}, recipe.name, ordered && el("small", { class: "tag" }, ` order ×${ORDER_BONUS.recipe}`)),
                el(
                  "small",
                  { class: "needs" },
                  ...(recipe.needs
                    ? ["uses ", ...uses.flatMap((use, i) => (i ? [", ", use] : [use]))]
                    : [`base dish · ${formatNumber(recipe.slop)} slop, no ingredients`]),
                ),
              ),
              el(
                "span",
                { class: "segments" },
                formatMoney(game.price(recipe)),
                el(
                  "button",
                  {
                    class: `box${current ? "" : " primary"}`,
                    disabled: current || short.length > 0,
                    onclick: this.act(() => game.chooseRecipe(recipe)),
                  },
                  current ? "Cooking" : "Cook",
                ),
              ),
            );
          }),
        ),
        el(
          "div",
          { class: "notes" },
          el("p", {}, "# Cooking swaps the dish in the pot; the slop stays."),
          el("p", {}, "# Specials use their ingredients up front and repeat while stocked."),
          next.length > 0 && el("p", {}, `# Pot Size ${pot + 1} adds ${next.map((r) => r.name).join(", ")}.`),
        ),
      );
    });
  }

  /** Open customer orders: filled automatically by the dish that matches, with how the dish in the pot is doing. */
  orders() {
    this.game.seeOrders();
    this.open("Orders", () => this.menu(), () => {
      const game = this.game;
      const mix = game.save.dishMix;
      const status = (order: Order) => {
        if (order.kind === "recipe") return game.recipe.id === order.recipe ? "cooking ✓" : "not cooking";
        const have = order.kind === "ingredient" ? (mix[order.ingredient] ?? 0) : Object.keys(mix).length;
        return have >= order.count ? "ready ✓" : `${formatNumber(have)}/${formatNumber(order.count)} so far`;
      };
      return el(
        "div",
        {},
        el(
          "p",
          { class: "lead" },
          "Orders fill themselves: the dish that matches one sells for more. " +
            `New orders arrive each day, up to ${MAX_ORDERS}.`,
        ),
        el(
          "div",
          { class: "rows" },
          ...game.save.orders.map((order, index) =>
            el(
              "div",
              { class: "row" },
              el("span", { class: "recipe" }, orderText(order), el("small", {}, `sells for ×${ORDER_BONUS[order.kind]}`)),
              el(
                "span",
                { class: "segments" },
                el("small", {}, status(order)),
                el("button", { class: "box", title: "Discard", onclick: this.act(() => game.discardOrder(index)) }, "×"),
              ),
            ),
          ),
        ),
        game.save.orders.length < MAX_ORDERS && el("p", { class: "hint" }, "More orders arrive tomorrow."),
      );
    });
  }

  /** Secret recipes: found ones with how often they were cooked, the rest as hints. */
  cookbook() {
    this.open("Cookbook", () => this.menu(), () => {
      const cookbook = this.game.save.cookbook;
      const found = SECRETS.filter((secret) => cookbook[secret.id]).length;
      return el(
        "div",
        {},
        el(
          "p",
          { class: "lead" },
          `Secret recipes are found by cooking a dish a certain way. The first time it sells for ×${SECRET_FIRST}, ` +
            `after that ×${SECRET_AGAIN}. Found ${found} of ${SECRETS.length}.`,
        ),
        el(
          "div",
          { class: "rows" },
          ...SECRETS.map((secret) => {
            const times = cookbook[secret.id];
            return times
              ? el("div", { class: "row" }, secret.name, el("span", {}, `cooked ×${formatNumber(times)}`))
              : el("div", { class: "row locked" }, el("span", {}, "??? ", el("small", {}, secret.hint)));
          }),
        ),
      );
    });
  }

  upgrades() {
    const hint = el("div", { class: "hint" });
    this.openShop("Upgrades", () => {
      const levels = this.game.save.upgrades;
      const effect: Record<string, string> = {
        stir: `${slopPerToken(levels.stir).toFixed(2)} slop per token`,
        seasoning: `dishes sell for ×${seasoningBonus(levels.seasoning).toFixed(1)}`,
        potSize: `the base dish is ${this.game.base.name}`,
        larder: `holds ${formatNumber(LARDER[levels.larder - 1])} of each ingredient`,
      };
      return el(
        "div",
        {},
        el(
          "div",
          { class: "rows" },
          ...UPGRADES.map((upgrade) => {
            const level = levels[upgrade.id];
            const cost = this.game.upgradeCost(upgrade.id);
            const affordable = cost !== null && cost <= this.game.save.money;
            const describe = () => (hint.textContent = `${upgrade.description} Now: ${effect[upgrade.id]}.`);
            return el(
              "div",
              { class: "row", onmouseenter: describe },
              cost === null ? `${upgrade.name}: ${level} (max)` : `${upgrade.name}: ${level} → ${level + 1}`,
              cost !== null &&
                el(
                  "button",
                  {
                    class: `box${affordable ? " primary" : ""}`,
                    disabled: !affordable,
                    onclick: this.act(() => this.game.buyUpgrade(upgrade.id)),
                  },
                  formatMoney(cost),
                ),
            );
          }),
        ),
        hint,
      );
    });
  }

  kitchens() {
    this.openShop("Kitchens", () =>
      el(
        "div",
        { class: "cards wide" },
        ...KITCHENS.map((kitchen) => {
          const owned = this.game.save.kitchens.includes(kitchen.id);
          const canvas = thumbnail(SIZE, 64, [this.hat.colour, PET_COLOURS[1], kitchen.accent], (px) => {
            const scene = new Pixels(SIZE, SIZE);
            composeScene(scene, {
              time: 1,
              mood: "idle",
              fill: 0.4,
              stirSpeed: 1,
              ingredients: [],
              sousChefs: 0,
              kitchen: kitchen.id,
              hat: this.game.save.hat,
              rush: false,
              tea: false,
            });
            px.data.set(scene.data.subarray(SIZE * (SIZE - 64 - 14), SIZE * (SIZE - 14)));
          });
          const card = el(
            "button",
            {
              class: `card${kitchen.id === this.game.save.kitchen ? " selected" : ""}`,
              disabled: !owned && kitchen.cost > this.game.save.money,
              onclick: this.act(() => this.game.buyKitchen(kitchen.id)),
            },
            canvas,
            el("span", { class: "name" }, kitchen.name),
            !owned && el("span", { class: "price" }, formatMoney(kitchen.cost)),
          );
          return this.previewable(card, owned, () =>
            this.preview(kitchen.name, kitchen.cost, { kitchen: kitchen.id }, () => this.game.buyKitchen(kitchen.id)),
          );
        }),
      ),
    );
  }

  private get hat(): Hat {
    return HATS.find((h) => h.id === this.game.save.hat) ?? HATS[0];
  }

  hats() {
    this.openShop("Hats", () =>
      el(
        "div",
        { class: "cards grid" },
        ...HATS.map((hat) => {
          const owned = this.game.save.hats.includes(hat.id);
          const card = el(
            "button",
            {
              class: `card${hat.id === this.game.save.hat ? " selected" : ""}`,
              disabled: !owned && hat.cost > this.game.save.money,
              onclick: this.act(() => this.game.buyHat(hat.id)),
            },
            thumbnail(PORTRAIT.width, PORTRAIT.height, [hat.colour], (px) => composePortrait(px, hat.id), true),
            el("span", { class: "label" }, hat.name),
            !owned && el("span", { class: "price" }, formatMoney(hat.cost)),
          );
          return this.previewable(card, owned, () =>
            this.preview(hat.name, hat.cost, { hat: hat.id }, () => this.game.buyHat(hat.id)),
          );
        }),
      ),
    );
  }

  goals() {
    this.open("Goals", () => this.menu(), () =>
      el(
        "div",
        { class: "rows" },
        ...GOALS.map((goal) =>
          el("div", { class: "row" }, goal.text, el("span", { class: "check" }, goal.done(this.game.save) ? "✓" : "")),
        ),
      ),
    );
  }

  stats() {
    this.open("Stats", () => this.menu(), () => {
      const s = this.game.save;
      const plugin = el("span", {}, "…");
      invoke<PluginStatus>("plugin_status").then((status) => {
        if (status.live) plugin.textContent = "cooking live";
        else if (status.installed) plugin.textContent = "installed";
        else plugin.replaceChildren(el("button", { class: "box", onclick: () => this.plugin(true) }, "Install"));
      });
      const rows: [string, Child][] = [
        ["Lifetime slop", formatNumber(s.lifetimeSlop)],
        ["Dishes sold", formatNumber(s.dishesServed)],
        ["Total earned", formatMoney(s.totalEarned)],
        ["Sessions cooking", formatNumber(this.game.activeSessions())],
        ["Live plugin", plugin],
      ];
      return el(
        "div",
        { class: "rows" },
        ...rows.map(([label, value]) => el("div", { class: "row" }, el("span", {}, label), el("span", {}, value))),
      );
    });
  }

  /** What sessions added while the app was closed. */
  caughtUp(summary: CatchUp) {
    this.open("While you were away", undefined, () => {
      const rows: [string, string][] = [
        ["Tokens", formatNumber(summary.tokens)],
        ["Slop", formatNumber(summary.slop)],
        ["Ingredients", formatNumber(summary.ingredients)],
        ["Dishes sold", formatNumber(summary.dishes)],
        ["Earned", formatMoney(summary.earned)],
      ];
      if (summary.specials) rows.push(["Specials", formatNumber(summary.specials)]);
      if (summary.orders) rows.push(["Orders filled", formatNumber(summary.orders)]);
      return el(
        "div",
        {},
        el("p", { class: "lead" }, "Your sessions kept the kitchen busy."),
        el(
          "div",
          { class: "rows" },
          ...rows.map(([label, value]) => el("div", { class: "row" }, el("span", {}, label), el("span", {}, value))),
        ),
      );
    });
  }

  pantry() {
    this.open("Pantry", () => this.menu(), () => {
      const s = this.game.save;
      const kinds = Object.keys(s.dishMix).length;
      return el(
        "div",
        {},
        el(
          "p",
          { class: "lead" },
          `The larder holds ${formatNumber(this.game.larder)} of each. This dish has ${kinds} different ` +
            `${kinds === 1 ? "ingredient" : "ingredients"}: sells for ×${flavourBonus(kinds).toFixed(2)}.`,
        ),
        el(
          "div",
          { class: "rows" },
          ...INGREDIENTS.map((ingredient) => {
            const used = s.dishMix[ingredient.id];
            return el(
              "div",
              { class: "row" },
              el(
                "span",
                { class: "icon" },
                ingredientIcon(ingredient.id),
                el("span", {}, ingredient.name, " ", el("small", {}, ingredient.tools)),
              ),
              el("span", {}, `${used ? "✓ " : ""}${formatNumber(s.pantry[ingredient.id] ?? 0)}`),
            );
          }),
        ),
      );
    });
  }

  pets() {
    this.openShop("Pets", () => {
      const pets = this.game.save.pets;
      const active = pets.active;
      return el(
        "div",
        {},
        el(
          "div",
          { class: "cards grid" },
          ...PETS.map((pet) => {
            const owned = pets.owned.includes(pet.id);
            const colour = pets.colours[pet.id] ?? PET_COLOURS[1];
            const card = el(
              "button",
              {
                class: `card${pet.id === active ? " selected" : ""}`,
                disabled: !owned && pet.cost > this.game.save.money,
                onclick: this.act(() => this.game.choosePet(pet.id)),
              },
              thumbnail(
                PET_PORTRAIT.width,
                PET_PORTRAIT.height,
                [this.hat.colour, colour],
                (px) => composePetPortrait(px, pet.id),
                true,
              ),
              el("span", { class: "label" }, pets.names[pet.id] || pet.name),
              !owned && el("span", { class: "price" }, formatMoney(pet.cost)),
            );
            return this.previewable(card, owned, () =>
              this.preview(pet.name, pet.cost, { pet: pet.id }, () => this.game.choosePet(pet.id)),
            );
          }),
        ),
        active &&
          el(
            "div",
            { class: "rows" },
            el(
              "div",
              { class: "row" },
              "Colour",
              el(
                "span",
                { class: "swatches" },
                ...PET_COLOURS.map((colour) => {
                  const swatch = el("button", {
                    class: `swatch${(pets.colours[active] ?? PET_COLOURS[1]) === colour ? " selected" : ""}`,
                    onclick: this.act(() => this.game.customisePet(active, { colour })),
                  });
                  swatch.style.background = colour;
                  return swatch;
                }),
              ),
            ),
            el(
              "div",
              { class: "row" },
              "Name",
              el("input", {
                value: pets.names[active] ?? "",
                placeholder: PETS.find((p) => p.id === active)!.name,
                maxLength: 20,
                onchange: (e: Event) => {
                  this.game.customisePet(active, { name: (e.target as HTMLInputElement).value });
                  this.refresh();
                },
              }),
            ),
          ),
        el("div", { class: "hint" }, active ? "Click a pet again to send it home." : "Pets keep the chef company."),
      );
    });
  }

  michelin() {
    let confirming = false;
    this.open("Michelin Stars", () => this.menu(), () => {
      const s = this.game.save;
      const ready = this.game.canEarnStar();
      const needed = michelinNeeded(s.stars);
      const button = el(
        "button",
        {
          class: `box${ready ? " primary" : ""}`,
          disabled: !ready,
          onclick: this.act(() => {
            if (!confirming) {
              confirming = true;
              return;
            }
            confirming = false;
            this.game.earnStar();
          }),
        },
        confirming ? "Sure? Click again" : "Sell the restaurant",
      );
      return el(
        "div",
        {},
        el(
          "p",
          {},
          `Stars: ${s.stars ? "★".repeat(s.stars) : "none yet"}. Every token makes ×${starBonus(s.stars)} slop.`,
        ),
        el(
          "p",
          {},
          `Sell ${needed} dishes from the Michelin pot (pot size 6), then sell the restaurant for a star worth ×0.5 ` +
            "more slop forever. Money, upgrades and recipes start again; kitchens, hats, pets, the pantry, orders " +
            "and the cookbook stay.",
        ),
        el(
          "div",
          { class: "actions" },
          ready ? button : el("span", {}, `Michelin dishes sold: ${Math.min(s.michelinThisRun, needed)} of ${needed}.`),
        ),
      );
    });
  }

  settings() {
    const setSound = (change: Partial<typeof this.game.save.sound>) =>
      this.act(() => {
        this.game.setSound({ ...this.game.save.sound, ...change });
        this.sounds.configure(this.game.save.sound);
      });
    // The layout lives with the tray settings; the page redraws when they change.
    const setLayout = (layout: Layout) => () => invoke("set_panorama", { panorama: layout === "panorama" });
    const setTrayMode = (trayMode: boolean) => () => invoke("set_tray_mode", { trayMode });
    const setSources = (change: { claude?: boolean; codex?: boolean }) => () => invoke("set_sources", change);
    this.host.findCodex();
    this.host.findCursor();
    const removeCursor = () =>
      invoke("set_cursor", { enabled: false })
        .catch((err) => this.open("Cursor", () => this.settings(), () => el("p", {}, `Removing the hooks failed: ${err}`)))
        .then(() => this.host.findCursor());
    this.open("Settings", () => this.menu(), () => {
      const { volume, ambient } = this.game.save.sound;
      const layout = this.host.layout();
      const trayMode = this.host.trayMode();
      const { claude, codex } = this.host.sources();
      const { titleBar, titleBarStyle } = this.game.save;
      return el(
        "div",
        { class: "rows" },
        el(
          "div",
          { class: "row" },
          "Mode",
          el(
            "span",
            { class: "segments" },
            ...[false, true].map((option) =>
              el(
                "button",
                { class: `box${option === trayMode ? " primary" : ""}`, onclick: setTrayMode(option) },
                option ? "Tray" : "Floating",
              ),
            ),
          ),
        ),
        el(
          "div",
          { class: "row" },
          "Layout",
          el(
            "span",
            { class: "segments" },
            ...(["square", "panorama"] as const).map((option) =>
              el(
                "button",
                { class: `box${option === layout ? " primary" : ""}`, onclick: setLayout(option) },
                option === "square" ? "Square" : "Panorama",
              ),
            ),
          ),
        ),
        el(
          "button",
          { class: "row", onclick: () => this.themes() },
          "Theme",
          el("span", {}, `${themeById(this.game.save.theme).name} ›`),
        ),
        // Tray mode has no title bar.
        !trayMode &&
          el(
            "div",
            { class: "row" },
            "Title bar",
            el(
              "span",
              { class: "segments" },
              ...([undefined, "mac", "windows"] as const).map((option) =>
                el(
                  "button",
                  {
                    class: `box${(titleBar ? titleBarStyle : undefined) === option ? " primary" : ""}`,
                    onclick: this.act(() => this.host.setTitleBar(!!option, option ?? titleBarStyle)),
                  },
                  option === "mac" ? "macOS" : option === "windows" ? "Windows" : "Off",
                ),
              ),
            ),
          ),
        el(
          "div",
          { class: "row" },
          "Volume",
          el(
            "span",
            { class: "segments" },
            ...VOLUME_LEVELS.map((label, level) =>
              el("button", { class: `box${level === volume ? " primary" : ""}`, onclick: setSound({ volume: level }) }, label),
            ),
          ),
        ),
        el(
          "button",
          { class: "row", onclick: setSound({ ambient: !ambient }) },
          "Bubbling while cooking",
          el("span", { class: "check" }, ambient ? "✓" : ""),
        ),
        el(
          "button",
          { class: "row", onclick: setSources({ claude: !claude }) },
          "Count Claude Code",
          el("span", { class: "check" }, claude ? "✓" : ""),
        ),
        this.host.codexFound() &&
          el(
            "button",
            { class: "row", onclick: setSources({ codex: !codex }) },
            "Count Codex",
            el("span", { class: "check" }, codex ? "✓" : ""),
          ),
        this.host.cursor().found &&
          el(
            "button",
            { class: "row", onclick: this.host.cursor().installed ? removeCursor : () => this.cursorPrompt(true) },
            "Count Cursor",
            el("span", { class: "check" }, this.host.cursor().installed ? "✓" : ""),
          ),
        import.meta.env.DEV && this.debugRows(),
      );
    });
  }

  private fastEvents = false;

  /** Dev builds only: shortcuts for testing kitchens, cosmetics and prestige. */
  private debugRows() {
    const action = (label: string, run: () => void) => el("button", { class: "box", onclick: this.act(run) }, label);
    return el(
      "div",
      { class: "rows" },
      el(
        "div",
        { class: "row" },
        el("em", {}, "Debug"),
        el(
          "span",
          { class: "segments" },
          action("+$100k", () => this.game.debug("money")),
          action("Unlock all", () => this.game.debug("unlock")),
          action("Fill pot", () => this.game.debug("fill")),
          action("Michelin", () => this.game.debug("michelin")),
        ),
      ),
      el(
        "button",
        {
          class: "row",
          onclick: this.act(() => {
            this.fastEvents = !this.fastEvents;
            setEventPace(this.fastEvents ? 10 : 1);
          }),
        },
        "Frequent kitchen events",
        el("span", { class: "check" }, this.fastEvents ? "✓" : ""),
      ),
    );
  }

  /** Theme picker: a small slice of the kitchen in each theme's colours, light themes then dark. */
  themes() {
    const crop = { x: 40, y: 92, w: 80, h: 52 };
    this.open("Theme", () => this.settings(), () => {
      const scene = new Pixels(SIZE, SIZE);
      composeScene(scene, {
        time: 1,
        mood: "idle",
        fill: 0.4,
        stirSpeed: 1,
        ingredients: [],
        sousChefs: 0,
        kitchen: this.game.save.kitchen,
        hat: this.game.save.hat,
        rush: false,
        tea: false,
      });
      const kitchen = KITCHENS.find((k) => k.id === this.game.save.kitchen) ?? KITCHENS[0];
      const current = themeById(this.game.save.theme).id;
      return el(
        "div",
        { class: "cards grid themes" },
        ...THEMES.map((theme) =>
          el(
            "button",
            {
              class: `card${theme.id === current ? " selected" : ""}`,
              onclick: this.act(() => this.host.setTheme(theme.id)),
            },
            thumbnail(
              crop.w,
              crop.h,
              [this.hat.colour, PET_COLOURS[1], kitchen.accent],
              (px) => {
                for (let y = 0; y < crop.h; y++) {
                  const from = (crop.y + y) * SIZE + crop.x;
                  px.data.set(scene.data.subarray(from, from + crop.w), y * crop.w);
                }
              },
              false,
              theme,
            ),
            el("span", { class: "label" }, theme.name),
          ),
        ),
      );
    });
  }

  /** Offers three names for the dish in the pot. */
  nameDish() {
    let options = [dishName(), dishName(), dishName()];
    this.open("Name This Dish", undefined, () =>
      el(
        "div",
        { class: "rows" },
        ...options.map((name) =>
          el(
            "button",
            {
              class: `row${name === this.game.save.dish ? " selected" : ""}`,
              onclick: () => {
                this.game.renameDish(name);
                this.close();
              },
            },
            name,
          ),
        ),
        el(
          "button",
          {
            class: "row",
            onclick: this.act(() => (options = [dishName(), dishName(), dishName()])),
          },
          el("em", {}, "More names…"),
        ),
      ),
    );
  }

  /** The plugin install prompt; `fromStats` when opened from the Stats page. */
  plugin(fromStats = false) {
    const text = el(
      "p",
      {},
      "Install the Slop Chef plugin for Claude Code and the chef cooks as Claude writes. " +
        "Without it, slop arrives from session logs in bursts.",
    );
    const later = el("button", { class: "box" }, "Not now");
    const install = el("button", { class: "box primary" }, "Install");
    later.onclick = async () => {
      this.close();
      await invoke("decline_plugin");
    };
    install.onclick = async () => {
      install.disabled = later.disabled = true;
      text.textContent = "Installing…";
      try {
        await invoke("install_plugin");
        text.textContent = "Installed. Start a new Claude Code session, or run /reload-plugins in an open one.";
        install.hidden = true;
        later.textContent = "Done";
      } catch (err) {
        text.textContent = `Install failed: ${err}`;
        install.textContent = "Retry";
        install.disabled = false;
      }
      later.disabled = false;
    };
    const content = el("div", {}, text, el("div", { class: "actions" }, later, install));
    this.open("Live Cooking", fromStats ? () => this.stats() : undefined, () => content);
  }

  /** Offers to add our hooks to Cursor; `fromSettings` when opened from the Settings page. */
  cursorPrompt(fromSettings = false) {
    const text = el("p", {}, "Add Slop Chef's hooks to Cursor and the chef cooks while Cursor's agent works too.");
    const later = el("button", { class: "box" }, "Not now");
    const install = el("button", { class: "box primary" }, "Install");
    later.onclick = async () => {
      if (fromSettings) this.settings();
      else this.close();
      await invoke("decline_cursor");
    };
    install.onclick = async () => {
      install.disabled = later.disabled = true;
      text.textContent = "Installing…";
      try {
        await invoke("set_cursor", { enabled: true });
        text.textContent = "Installed. Cursor's agent now feeds the chef, in the app and the agent CLI.";
        install.hidden = true;
        later.textContent = "Done";
        later.onclick = () => (fromSettings ? this.settings() : this.close());
        this.host.findCursor();
      } catch (err) {
        text.textContent = `Install failed: ${err}`;
        install.textContent = "Retry";
        install.disabled = false;
      }
      later.disabled = false;
    };
    const content = el("div", {}, text, el("div", { class: "actions" }, later, install));
    this.open("Cursor", fromSettings ? () => this.settings() : undefined, () => content);
  }
}
