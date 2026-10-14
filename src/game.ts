import { load, type Store } from "@tauri-apps/plugin-store";
import { THROW_SECONDS, type ChefMood } from "./art/scene.ts";
import type { SoundSettings } from "./audio.ts";
import {
  HATS,
  INGREDIENTS,
  KITCHENS,
  LARDER,
  MAX_ORDERS,
  ORDER_BONUS,
  ORDER_SHARE,
  PETS,
  RECIPES,
  RUSH_BONUS,
  RUSH_SESSIONS,
  SECRET_AGAIN,
  SECRET_FIRST,
  SECRETS,
  SPECIALS,
  TEA_BONUS,
  TEA_EVERY_MS,
  TEA_MS,
  TOOLS_PER_DISH,
  UPGRADES,
  dishName,
  flavourBonus,
  ingredientOf,
  michelinNeeded,
  needsOf,
  orderText,
  pick,
  seasoningBonus,
  slopPerToken,
  starBonus,
  upgradeCost,
  type DishContext,
  type IngredientId,
  type Ingredients,
  type KitchenId,
  type Order,
  type PetId,
  type Recipe,
  type UpgradeId,
} from "./data.ts";

/** A session counts as cooking for this long after its last event. */
const ACTIVE_MS = 45_000;
/** With no session activity for this long the chef naps. */
const NAP_MS = 120_000;
/** A subagent stays at the prep table this long after its last event. */
const AGENT_ACTIVE_MS = 20_000;
/** Tool calls within this window shape what the chef says. */
const RECENT_TOOLS_MS = 120_000;

/** Bumped when the economy is rebalanced; older saves restart, keeping lifetime slop. */
const SAVE_VERSION = 2;

export interface Save {
  version: number;
  money: number;
  totalEarned: number;
  lifetimeSlop: number;
  dishesServed: number;
  /** Dishes sold per recipe id. */
  served: Record<string, number>;
  recipe: string;
  /** Name of the dish being cooked, shown under the money and in the sale toast. */
  dish: string;
  /** Ingredients thrown into the current dish. */
  dishMix: Ingredients;
  /** Epoch ms when the current dish was started. */
  dishStartedAt: number;
  /** Slop in the current recipe. */
  progress: number;
  upgrades: Record<UpgradeId, number>;
  kitchens: KitchenId[];
  kitchen: KitchenId;
  hats: string[];
  hat: string;
  /** Ingredients in stock, up to the Larder's size; special recipes use them. */
  pantry: Ingredients;
  /** Ingredients taken from the pantry for the special in the pot; given back if it is switched. */
  stocked: Ingredients;
  orders: Order[];
  /** The day (`toDateString`) the orders were last topped up, and whether the Orders page has been seen since. */
  ordersDay: string;
  ordersSeen: boolean;
  ordersFilled: number;
  /** Secret recipes found, with how many times each was cooked. */
  cookbook: Record<string, number>;
  pets: {
    owned: PetId[];
    active: PetId | null;
    colours: Partial<Record<PetId, string>>;
    names: Partial<Record<PetId, string>>;
  };
  /** Epoch ms when the next cup of tea appears, and until when the current one lasts. */
  teaAt: number;
  teaUntil: number;
  stars: number;
  /** Michelin-pot dishes sold since the last star; `michelinNeeded` of them earn the next. */
  michelinThisRun: number;
  mostSessions: number;
  sound: SoundSettings;
  /** Theme id; unset until first start picks Light or Dark from the system appearance. */
  theme?: string;
  /** Show the terminal title bar with close, pin and panorama buttons. */
  titleBar: boolean;
  /** Draw the title bar like a macOS or a Windows window. */
  titleBarStyle: TitleBarStyle;
}

export type TitleBarStyle = "mac" | "windows";

const newSave = (): Save => ({
  version: SAVE_VERSION,
  money: 0,
  totalEarned: 0,
  lifetimeSlop: 0,
  dishesServed: 0,
  served: {},
  recipe: RECIPES[0].id,
  dish: dishName(),
  dishMix: {},
  dishStartedAt: Date.now(),
  progress: 0,
  upgrades: { stir: 1, seasoning: 1, potSize: 1, larder: 1 },
  kitchens: ["home"],
  kitchen: "home",
  hats: ["toque"],
  hat: "toque",
  pantry: {},
  stocked: {},
  orders: [],
  ordersDay: "",
  ordersSeen: true,
  ordersFilled: 0,
  cookbook: {},
  pets: { owned: [], active: null, colours: {}, names: {} },
  teaAt: Date.now() + TEA_EVERY_MS,
  teaUntil: 0,
  stars: 0,
  michelinThisRun: 0,
  mostSessions: 0,
  sound: { volume: 2, ambient: true },
  titleBar: true,
  titleBarStyle: navigator.userAgent.includes("Windows") ? "windows" : "mac",
});

/** A finished dish: what it sold for and anything that changed the price. */
export interface Sale {
  dish: string;
  earned: number;
  notes: string[];
}

/** Activity from a Claude Code, Codex or Cursor session, as the backend's `slop` event. */
export type SlopEvent =
  | { kind: "tokens"; session: string; agent: string | null; tokens: number; source: string }
  | { kind: "tool"; session: string; agent: string | null; name: string; command: string | null; source: string };

/** What sessions added while the app was closed. */
export interface CatchUp {
  tokens: number;
  slop: number;
  ingredients: number;
  dishes: number;
  earned: number;
  specials: number;
  orders: number;
}

export interface Ingredient {
  id: IngredientId;
  /** Seconds since it was thrown. */
  age: number;
  /** Thrown by a sous-chef (a subagent) rather than the chef. */
  sous: boolean;
}

export class Game {
  save: Save = newSave();
  /** Slop received but not yet poured into the pot. */
  pending = 0;
  ingredients: Ingredient[] = [];
  /** Called when a recipe is finished and sold. */
  onSold?: (sale: Sale) => void;
  private sessions = new Map<string, number>();
  private agents = new Map<string, number>();
  private recentTools: { tool: string; at: number }[] = [];
  private lastActivity = 0;
  private store?: Store;
  private dirty = false;

  async load() {
    this.store = await load("game.json", { defaults: {}, autoSave: false });
    const saved = await this.store.get<Partial<Save>>("save");
    if (saved?.version === SAVE_VERSION) {
      const fresh = newSave();
      const { dishIngredients, ...rest } = saved as Partial<Save> & { dishIngredients?: IngredientId[] };
      this.save = { ...fresh, ...rest, upgrades: { ...fresh.upgrades, ...saved.upgrades } };
      // Saves from before special recipes kept the dish's ingredient kinds, and counted every ingredient ever.
      if (dishIngredients) {
        this.save.dishMix = Object.fromEntries(dishIngredients.map((id) => [id, 1]));
        for (const id of Object.keys(this.save.pantry) as IngredientId[]) {
          this.save.pantry[id] = Math.min(this.save.pantry[id] ?? 0, this.larder);
        }
      }
    } else if (saved) this.save.lifetimeSlop = saved.lifetimeSlop ?? 0;
    // Saves from before stocking: the special in the pot takes its ingredients now, or the pot cooks the base dish.
    if (this.recipe.needs && Object.keys(this.save.stocked).length === 0) this.restock(this.recipe);
    this.topUpOrders();
    setInterval(() => this.persist(), 2000);
    setInterval(() => this.topUpOrders(), 60_000);
  }

  /** The plain dish the pot cooks when no special is chosen; bigger with each Pot Size. */
  get base() {
    return RECIPES[this.save.upgrades.potSize - 1];
  }

  /** The dish in the pot: the chosen special if it is for this pot, else the base dish. */
  get recipe() {
    return SPECIALS.find((r) => r.id === this.save.recipe && this.canCook(r)) ?? this.base;
  }

  /** How many of each ingredient the pantry holds. */
  get larder() {
    return LARDER[this.save.upgrades.larder - 1];
  }

  /**
   * What a recipe is short of, as `[ingredient, missing]` pairs: counting what the dish in the pot has set aside
   * (it comes back on a switch), or only the pantry (for cooking it again).
   */
  shortfall(recipe: Recipe, withStocked = true) {
    const s = this.save;
    return needsOf(recipe)
      .map(([id, count]) => [id, count - (s.pantry[id] ?? 0) - (withStocked ? (s.stocked[id] ?? 0) : 0)] as const)
      .filter(([, missing]) => missing > 0);
  }

  hasIngredients(recipe: Recipe) {
    return this.shortfall(recipe).length === 0;
  }

  /** Gives the special's set-aside ingredients back to the pantry. */
  private unstock() {
    const s = this.save;
    for (const [id, count] of Object.entries(s.stocked) as [IngredientId, number][]) s.pantry[id] = (s.pantry[id] ?? 0) + count;
    s.stocked = {};
  }

  /** Sets a special's ingredients aside for the next dish, or falls back to the base dish; true if stocked. */
  private restock(recipe: Recipe) {
    const s = this.save;
    if (this.shortfall(recipe, false).length > 0) {
      s.recipe = this.base.id;
      return false;
    }
    for (const [id, count] of needsOf(recipe)) s.pantry[id] = (s.pantry[id] ?? 0) - count;
    s.stocked = { ...recipe.needs };
    return true;
  }

  isRush(now = Date.now()) {
    return this.activeSessions(now) >= RUSH_SESSIONS;
  }

  teaActive(now = Date.now()) {
    return now < this.save.teaUntil;
  }

  teaReady(now = Date.now()) {
    return !this.teaActive(now) && now >= this.save.teaAt;
  }

  /** Slop made per output token, with every bonus applied. */
  slopPerToken(now = Date.now(), rush = this.isRush(now)) {
    const s = this.save;
    return (
      slopPerToken(s.upgrades.stir) *
      (rush ? RUSH_BONUS : 1) *
      (this.teaActive(now) ? TEA_BONUS : 1) *
      starBonus(s.stars)
    );
  }

  addTokens(session: string, tokens: number, agent?: string | null) {
    this.touch(session, agent);
    this.pending += tokens * this.slopPerToken();
  }

  addTool(session: string, tool: string, agent?: string | null, command?: string | null) {
    const now = Date.now();
    const id = ingredientOf(tool, command ?? undefined);
    this.touch(session, agent);
    this.ingredients.push({ id, age: 0, sous: !!agent });
    this.recentTools = this.recentTools.filter((t) => now - t.at < RECENT_TOOLS_MS);
    this.recentTools.push({ tool, at: now });
    this.stock(id);
  }

  /**
   * Adds what sessions did while the app was closed straight to the save: the chef doesn't react, sales aren't
   * announced, and the sessions don't count as cooking now.
   */
  catchUp(events: SlopEvent[]): CatchUp {
    const s = this.save;
    const specialsServed = () => SPECIALS.reduce((sum, r) => sum + (s.served[r.id] ?? 0), 0);
    const before = {
      slop: s.lifetimeSlop,
      dishes: s.dishesServed,
      earned: s.totalEarned,
      orders: s.ordersFilled,
      specials: specialsServed(),
    };
    const onSold = this.onSold;
    this.onSold = undefined;
    let tokens = 0;
    let ingredients = 0;
    for (const event of events) {
      if (event.kind === "tokens") {
        tokens += event.tokens;
        // Sessions active now don't make a rush of what happened earlier.
        this.pour(event.tokens * this.slopPerToken(Date.now(), false));
      } else {
        ingredients += 1;
        this.stock(ingredientOf(event.name, event.command ?? undefined));
      }
    }
    this.onSold = onSold;
    return {
      tokens,
      slop: s.lifetimeSlop - before.slop,
      ingredients,
      dishes: s.dishesServed - before.dishes,
      earned: s.totalEarned - before.earned,
      specials: specialsServed() - before.specials,
      orders: s.ordersFilled - before.orders,
    };
  }

  /** Puts an ingredient in the pantry (while the larder has room) and in the dish. */
  private stock(id: IngredientId) {
    const s = this.save;
    const stock = s.pantry[id] ?? 0;
    if (stock < this.larder) s.pantry[id] = stock + 1;
    s.dishMix[id] = (s.dishMix[id] ?? 0) + 1;
    this.dirty = true;
  }

  /** Tool names used in the last couple of minutes, most recent last. */
  recentToolNames(now = Date.now()) {
    return this.recentTools.filter((t) => now - t.at < RECENT_TOOLS_MS).map((t) => t.tool);
  }

  /** Subagents working right now, across all sessions. */
  activeAgents(now = Date.now()) {
    let count = 0;
    for (const seen of this.agents.values()) if (now - seen < AGENT_ACTIVE_MS) count++;
    return count;
  }

  activeSessions(now = Date.now()) {
    let count = 0;
    for (const seen of this.sessions.values()) if (now - seen < ACTIVE_MS) count++;
    return count;
  }

  mood(now = Date.now()): ChefMood {
    if (this.activeSessions(now) > 0) return "stir";
    return now - this.lastActivity > NAP_MS ? "nap" : "idle";
  }

  /** Pours pending slop into the pot smoothly, faster the bigger the backlog. */
  update(dt: number) {
    if (this.pending > 0) {
      const pour = Math.min(this.pending, Math.max(150, this.pending * 2) * dt);
      this.pending -= pour;
      this.pour(pour);
    }
    for (const ingredient of this.ingredients) ingredient.age += dt;
    this.ingredients = this.ingredients.filter((i) => i.age < THROW_SECONDS);
  }

  /** What a recipe sells for with the current seasoning and the current dish's ingredients. */
  price(recipe: Recipe) {
    const s = this.save;
    const kinds = Object.keys(s.dishMix).length;
    return recipe.slop * recipe.pricePerSlop * seasoningBonus(s.upgrades.seasoning) * flavourBonus(kinds);
  }

  private pour(slop: number) {
    const s = this.save;
    s.lifetimeSlop += slop;
    s.progress += slop;
    while (s.progress >= this.recipe.slop) {
      const recipe = this.recipe;
      s.progress -= recipe.slop;
      const sale = this.sell(recipe);
      s.money += sale.earned;
      s.totalEarned += sale.earned;
      s.dishesServed += 1;
      if (recipe.potSize === RECIPES.length) s.michelinThisRun += 1;
      this.onSold?.(sale);
      s.dish = dishName();
      s.dishMix = {};
      s.dishStartedAt = Date.now();
    }
    this.dirty = true;
  }

  /**
   * Sells the dish (a special's ingredients were set aside when it started), with secret recipes and filled orders
   * multiplying the price, then sets a special up again or falls back to the base dish.
   */
  private sell(recipe: Recipe): Sale {
    const s = this.save;
    const now = Date.now();
    const notes: string[] = [];
    let price = this.price(recipe);
    s.served[recipe.id] = (s.served[recipe.id] ?? 0) + 1;
    s.stocked = {};

    const dish: DishContext = {
      mix: s.dishMix,
      total: Object.values(s.dishMix).reduce((sum, n) => sum + n, 0),
      hour: new Date(now).getHours(),
      rush: this.isRush(now),
      tea: this.teaActive(now),
      minutes: (now - s.dishStartedAt) / 60_000,
    };
    // A dish poured in under a minute (catching up on tokens from while the app was closed) wasn't cooked.
    // Every secret it matches is recorded; only the best bonus applies.
    const secrets = dish.minutes >= 1 ? SECRETS.filter((secret) => secret.found(dish)) : [];
    if (secrets.length > 0) {
      const found = secrets.filter((secret) => !s.cookbook[secret.id]);
      for (const secret of secrets) s.cookbook[secret.id] = (s.cookbook[secret.id] ?? 0) + 1;
      const bonus = found.length ? SECRET_FIRST : SECRET_AGAIN;
      const names = (found.length ? found : secrets).map((secret) => secret.name).join(", ");
      price *= bonus;
      notes.push(found.length ? `New secret recipe: ${names}! ×${bonus}` : `Secret recipe: ${names} ×${bonus}`);
    }

    s.orders = s.orders.filter((order) => {
      if (!orderFilled(order, recipe.id, dish)) return true;
      price *= ORDER_BONUS[order.kind];
      s.ordersFilled += 1;
      notes.push(`Order filled: ${orderText(order)} ×${ORDER_BONUS[order.kind]}`);
      return false;
    });
    if (recipe.needs && !this.restock(recipe)) notes.push(`Out of ingredients for ${recipe.name}: back to ${this.base.name}.`);
    return { dish: s.dish, earned: Math.round(price), notes };
  }

  /** Each new day fills the free order slots. */
  private topUpOrders() {
    const s = this.save;
    const today = new Date().toDateString();
    if (s.ordersDay === today) return;
    s.ordersDay = today;
    const before = s.orders.length;
    while (s.orders.length < MAX_ORDERS) s.orders.push(this.newOrder());
    if (s.orders.length > before) s.ordersSeen = false;
    this.dirty = true;
  }

  /** A new order, unlike the open ones, sized for the biggest pot the player has. */
  private newOrder(): Order {
    const s = this.save;
    const pot = s.upgrades.potSize;
    const open = (kind: Order["kind"]) => s.orders.filter((o) => o.kind === kind);
    const roll = Math.random();
    const recipes = SPECIALS.filter(
      (r) => r.potSize === pot && !open("recipe").some((o) => o.kind === "recipe" && o.recipe === r.id),
    );
    if (roll < 0.45 && recipes.length) return { kind: "recipe", recipe: pick(recipes).id };
    if (roll < 0.85 || open("variety").length) {
      const taken = new Set(open("ingredient").map((o) => o.kind === "ingredient" && o.ingredient));
      // Only ingredients a dish of this size has a fair chance of holding three of.
      const wanted = (id: IngredientId) => TOOLS_PER_DISH[pot - 1] * ORDER_SHARE[id];
      const ingredient = pick(INGREDIENTS.filter((i) => !taken.has(i.id) && wanted(i.id) >= 3)).id;
      const n = wanted(ingredient);
      return { kind: "ingredient", ingredient, count: n < 20 ? Math.round(n) : Math.round(n / 5) * 5 };
    }
    return { kind: "variety", count: 4 + Math.ceil(pot / 2) };
  }

  discardOrder(index: number) {
    this.save.orders.splice(index, 1);
    this.dirty = true;
  }

  seeOrders() {
    if (this.save.ordersSeen) return;
    this.save.ordersSeen = true;
    this.dirty = true;
  }

  /** Recipes for the current Pot Size: its base dish and specials. */
  canCook(recipe: Recipe) {
    return this.save.upgrades.potSize === recipe.potSize;
  }

  /** Turns the dish in the pot into `recipe`, keeping its slop; a special sets its ingredients aside. */
  chooseRecipe(recipe: Recipe) {
    if (!this.canCook(recipe) || recipe.id === this.recipe.id || !this.hasIngredients(recipe)) return;
    this.unstock();
    this.save.recipe = recipe.id;
    if (recipe.needs) this.restock(recipe);
    this.dirty = true;
  }

  /** After the Pot Size changes: cook the new base dish, and drop orders for specials of another pot. */
  private newPot() {
    const s = this.save;
    s.recipe = this.base.id;
    s.orders = s.orders.filter((o) => o.kind !== "recipe" || SPECIALS.some((r) => r.id === o.recipe && this.canCook(r)));
  }

  renameDish(name: string) {
    this.save.dish = name;
    this.dirty = true;
  }

  upgradeCost(id: UpgradeId) {
    const upgrade = UPGRADES.find((u) => u.id === id)!;
    const level = this.save.upgrades[id];
    return level >= upgrade.max ? null : upgradeCost(upgrade, level);
  }

  buyUpgrade(id: UpgradeId) {
    const cost = this.upgradeCost(id);
    if (cost === null || !this.spend(cost)) return;
    // A bigger pot starts on its base dish.
    if (id === "potSize") this.unstock();
    this.save.upgrades[id] += 1;
    if (id === "potSize") this.newPot();
  }

  /** Upgrades the player can afford right now (the menu badge). */
  affordableUpgrades() {
    return UPGRADES.filter((u) => {
      const cost = this.upgradeCost(u.id);
      return cost !== null && cost <= this.save.money;
    }).length;
  }

  buyKitchen(id: KitchenId) {
    const kitchen = KITCHENS.find((k) => k.id === id)!;
    if (!this.save.kitchens.includes(id)) {
      if (!this.spend(kitchen.cost)) return;
      this.save.kitchens.push(id);
    }
    this.save.kitchen = id;
    this.dirty = true;
  }

  buyHat(id: string) {
    const hat = HATS.find((h) => h.id === id)!;
    if (!this.save.hats.includes(id)) {
      if (!this.spend(hat.cost)) return;
      this.save.hats.push(id);
    }
    this.save.hat = id;
    this.dirty = true;
  }

  /** Buys a pet if needed, then makes it the one in the kitchen (or sends it home if it already is). */
  choosePet(id: PetId) {
    const pets = this.save.pets;
    if (!pets.owned.includes(id)) {
      if (!this.spend(PETS.find((p) => p.id === id)!.cost)) return;
      pets.owned.push(id);
      pets.active = id;
    } else {
      pets.active = pets.active === id ? null : id;
    }
    this.dirty = true;
  }

  customisePet(id: PetId, change: { colour?: string; name?: string }) {
    const pets = this.save.pets;
    if (change.colour) pets.colours[id] = change.colour;
    if (change.name !== undefined) pets.names[id] = change.name.slice(0, 20);
    this.dirty = true;
  }

  drinkTea(now = Date.now()) {
    if (!this.teaReady(now)) return false;
    this.save.teaUntil = now + TEA_MS;
    this.save.teaAt = now + TEA_EVERY_MS;
    this.dirty = true;
    return true;
  }

  canEarnStar() {
    return this.save.michelinThisRun >= michelinNeeded(this.save.stars);
  }

  /** Sells the restaurant for a Michelin star: the run restarts, cosmetics and the pantry stay. */
  earnStar() {
    if (!this.canEarnStar()) return;
    const s = this.save;
    const fresh = newSave();
    s.stars += 1;
    s.michelinThisRun = 0;
    s.money = 0;
    this.unstock();
    s.upgrades = fresh.upgrades;
    this.newPot();
    s.progress = 0;
    s.dish = fresh.dish;
    s.dishMix = {};
    s.dishStartedAt = Date.now();
    this.pending = 0;
    this.dirty = true;
  }

  /** Dev-build shortcuts for trying things out without cooking for weeks. */
  debug(action: "money" | "unlock" | "fill" | "michelin") {
    const s = this.save;
    if (action === "money") s.money += 100_000;
    if (action === "unlock") {
      s.kitchens = KITCHENS.map((k) => k.id);
      s.hats = HATS.map((h) => h.id);
      s.pets.owned = PETS.map((p) => p.id);
      s.upgrades.potSize = RECIPES.length;
    }
    if (action === "fill") this.pending += this.recipe.slop - s.progress - this.pending;
    if (action === "michelin") s.michelinThisRun = Math.max(michelinNeeded(s.stars), s.michelinThisRun);
    this.dirty = true;
  }

  setTheme(id: string) {
    this.save.theme = id;
    this.dirty = true;
  }

  setTitleBar(on: boolean, style: TitleBarStyle) {
    this.save.titleBar = on;
    this.save.titleBarStyle = style;
    this.dirty = true;
  }

  setSound(sound: SoundSettings) {
    this.save.sound = sound;
    this.dirty = true;
  }

  private spend(cost: number) {
    if (this.save.money < cost) return false;
    this.save.money -= cost;
    this.dirty = true;
    return true;
  }

  private touch(session: string, agent?: string | null) {
    const now = Date.now();
    this.sessions.set(session, now);
    if (agent) this.agents.set(`${session}:${agent}`, now);
    this.lastActivity = now;
    const active = this.activeSessions(now);
    if (active > this.save.mostSessions) {
      this.save.mostSessions = active;
      this.dirty = true;
    }
  }

  async persist() {
    if (!this.store || !this.dirty) return;
    this.dirty = false;
    await this.store.set("save", this.save);
    await this.store.save();
  }
}

function orderFilled(order: Order, recipe: string, dish: DishContext) {
  if (order.kind === "recipe") return order.recipe === recipe;
  if (order.kind === "ingredient") return (dish.mix[order.ingredient] ?? 0) >= order.count;
  return Object.keys(dish.mix).length >= order.count;
}
