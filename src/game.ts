import { load, type Store } from "@tauri-apps/plugin-store";
import { THROW_SECONDS, type ChefMood } from "./art/scene.ts";
import type { SoundSettings } from "./audio.ts";
import {
  HATS,
  INGREDIENTS,
  KITCHENS,
  PETS,
  RECIPES,
  RUSH_BONUS,
  RUSH_SESSIONS,
  TEA_BONUS,
  TEA_EVERY_MS,
  TEA_MS,
  UPGRADES,
  dishName,
  flavourBonus,
  ingredientOf,
  seasoningBonus,
  slopPerToken,
  starBonus,
  upgradeCost,
  type IngredientId,
  type KitchenId,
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
  /** Different ingredients that went into the current dish. */
  dishIngredients: IngredientId[];
  /** Slop in the current recipe. */
  progress: number;
  upgrades: Record<UpgradeId, number>;
  kitchens: KitchenId[];
  kitchen: KitchenId;
  hats: string[];
  hat: string;
  /** Ingredients collected, ever. */
  pantry: Partial<Record<IngredientId, number>>;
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
  /** Michelin Slops sold since the last star; one is needed to earn the next. */
  michelinThisRun: number;
  mostSessions: number;
  sound: SoundSettings;
  /** Theme id; unset until first start picks Light or Dark from the system appearance. */
  theme?: string;
  /** Show the terminal title bar with close, minimise and panorama buttons. */
  titleBar: boolean;
}

const newSave = (): Save => ({
  version: SAVE_VERSION,
  money: 0,
  totalEarned: 0,
  lifetimeSlop: 0,
  dishesServed: 0,
  served: {},
  recipe: RECIPES[0].id,
  dish: dishName(),
  dishIngredients: [],
  progress: 0,
  upgrades: { stir: 1, seasoning: 1, potSize: 1 },
  kitchens: ["home"],
  kitchen: "home",
  hats: ["toque"],
  hat: "toque",
  pantry: {},
  pets: { owned: [], active: null, colours: {}, names: {} },
  teaAt: Date.now() + TEA_EVERY_MS,
  teaUntil: 0,
  stars: 0,
  michelinThisRun: 0,
  mostSessions: 0,
  sound: { volume: 2, ambient: true },
  titleBar: true,
});

export const GOALS: readonly { text: string; done: (s: Save) => boolean }[] = [
  { text: "Serve your first dish", done: (s) => s.dishesServed >= 1 },
  { text: "Sell a Hearty Stew", done: (s) => (s.served.stew ?? 0) >= 1 },
  { text: "Earn $10,000 in total", done: (s) => s.totalEarned >= 10_000 },
  { text: "Adopt a pet", done: (s) => s.pets.owned.length > 0 },
  { text: "Cook with three sessions at once", done: (s) => s.mostSessions >= RUSH_SESSIONS },
  { text: "Earn $100,000 in total", done: (s) => s.totalEarned >= 100_000 },
  { text: "Stock every ingredient in the pantry", done: (s) => INGREDIENTS.every((i) => (s.pantry[i.id] ?? 0) > 0) },
  { text: "Reach Stirring Speed 10", done: (s) => s.upgrades.stir >= 10 },
  { text: "Open every kitchen", done: (s) => s.kitchens.length === KITCHENS.length },
  { text: "Collect every hat", done: (s) => s.hats.length === HATS.length },
  { text: "Cook 10,000,000 slop", done: (s) => s.lifetimeSlop >= 10_000_000 },
  { text: "Sell a Michelin Slop", done: (s) => (s.served.michelin ?? 0) >= 1 },
  { text: "Earn your first Michelin star", done: (s) => s.stars >= 1 },
  { text: "Earn $1,000,000 in total", done: (s) => s.totalEarned >= 1_000_000 },
];

export interface Ingredient {
  tool: string;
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
  onSold?: (dish: string, earned: number) => void;
  private sessions = new Map<string, number>();
  private agents = new Map<string, number>();
  private recentTools: { tool: string; at: number }[] = [];
  private lastActivity = 0;
  private store?: Store;
  private dirty = false;

  async load() {
    this.store = await load("game.json", { defaults: {}, autoSave: false });
    const saved = await this.store.get<Partial<Save>>("save");
    if (saved?.version === SAVE_VERSION) this.save = { ...newSave(), ...saved };
    else if (saved) this.save.lifetimeSlop = saved.lifetimeSlop ?? 0;
    setInterval(() => this.persist(), 2000);
  }

  get recipe() {
    return RECIPES.find((r) => r.id === this.save.recipe) ?? RECIPES[0];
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
  slopPerToken(now = Date.now()) {
    const s = this.save;
    return (
      slopPerToken(s.upgrades.stir) *
      (this.isRush(now) ? RUSH_BONUS : 1) *
      (this.teaActive(now) ? TEA_BONUS : 1) *
      starBonus(s.stars)
    );
  }

  addTokens(session: string, tokens: number, agent?: string | null) {
    this.touch(session, agent);
    this.pending += tokens * this.slopPerToken();
  }

  addTool(session: string, tool: string, agent?: string | null) {
    const now = Date.now();
    this.touch(session, agent);
    this.ingredients.push({ tool, age: 0, sous: !!agent });
    this.recentTools = this.recentTools.filter((t) => now - t.at < RECENT_TOOLS_MS);
    this.recentTools.push({ tool, at: now });
    const id = ingredientOf(tool);
    this.save.pantry[id] = (this.save.pantry[id] ?? 0) + 1;
    if (!this.save.dishIngredients.includes(id)) this.save.dishIngredients.push(id);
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

  /** What the current dish would sell for. */
  dishPrice() {
    const s = this.save;
    const r = this.recipe;
    return Math.round(r.slop * r.pricePerSlop * seasoningBonus(s.upgrades.seasoning) * flavourBonus(s.dishIngredients.length));
  }

  private pour(slop: number) {
    const s = this.save;
    s.lifetimeSlop += slop;
    s.progress += slop;
    while (s.progress >= this.recipe.slop) {
      const recipe = this.recipe;
      const earned = this.dishPrice();
      s.progress -= recipe.slop;
      s.money += earned;
      s.totalEarned += earned;
      s.dishesServed += 1;
      s.served[recipe.id] = (s.served[recipe.id] ?? 0) + 1;
      if (recipe.id === "michelin") s.michelinThisRun += 1;
      this.onSold?.(s.dish, earned);
      s.dish = dishName();
      s.dishIngredients = [];
    }
    this.dirty = true;
  }

  canCook(recipe: Recipe) {
    return this.save.upgrades.potSize >= recipe.potSize;
  }

  /** Switching recipe keeps the slop already in the pot. */
  chooseRecipe(recipe: Recipe) {
    if (!this.canCook(recipe)) return;
    this.save.recipe = recipe.id;
    this.pour(0);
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
    this.save.upgrades[id] += 1;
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
    return this.save.michelinThisRun > 0;
  }

  /** Sells the restaurant for a Michelin star: the run restarts, cosmetics and the pantry stay. */
  earnStar() {
    if (!this.canEarnStar()) return;
    const s = this.save;
    const fresh = newSave();
    s.stars += 1;
    s.michelinThisRun = 0;
    s.money = 0;
    s.upgrades = fresh.upgrades;
    s.recipe = fresh.recipe;
    s.progress = 0;
    s.dish = fresh.dish;
    s.dishIngredients = [];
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
    if (action === "michelin") s.michelinThisRun = Math.max(1, s.michelinThisRun);
    this.dirty = true;
  }

  setTheme(id: string) {
    this.save.theme = id;
    this.dirty = true;
  }

  setTitleBar(on: boolean) {
    this.save.titleBar = on;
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
