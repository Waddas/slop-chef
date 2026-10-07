import type { Save } from "./game.ts";

/**
 * Recipes are the "projects": fill one with slop to sell it. Bigger ones pay more per slop.
 * Tuned for a heavy user (~450k output tokens a day): first dish within ~20 active minutes,
 * Pot Size 4 in about a week, Michelin Slop after a couple of months.
 */
export interface Recipe {
  id: string;
  name: string;
  slop: number;
  pricePerSlop: number;
  potSize: number;
}

export const RECIPES: readonly Recipe[] = [
  { id: "gruel", name: "Thin Gruel", slop: 10_000, pricePerSlop: 0.005, potSize: 1 },
  { id: "slop", name: "Pot of Slop", slop: 40_000, pricePerSlop: 0.006, potSize: 2 },
  { id: "stew", name: "Hearty Stew", slop: 150_000, pricePerSlop: 0.0075, potSize: 3 },
  { id: "chowder", name: "Cauldron Chowder", slop: 500_000, pricePerSlop: 0.009, potSize: 4 },
  { id: "broth", name: "Banquet Broth", slop: 1_500_000, pricePerSlop: 0.011, potSize: 5 },
  { id: "michelin", name: "Michelin Slop", slop: 5_000_000, pricePerSlop: 0.013, potSize: 6 },
];

export type UpgradeId = "stir" | "seasoning" | "potSize";

export interface Upgrade {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  growth: number;
  max: number;
  /** Explicit cost per level, overriding the growth curve. */
  costs?: readonly number[];
}

export const UPGRADES: readonly Upgrade[] = [
  {
    id: "stir",
    name: "Stirring Speed",
    description: "Each token Claude writes makes more slop.",
    baseCost: 40,
    growth: 1.7,
    max: 25,
  },
  {
    id: "seasoning",
    name: "Seasoning",
    description: "Every dish sells for more.",
    baseCost: 60,
    growth: 1.75,
    max: 25,
  },
  {
    id: "potSize",
    name: "Pot Size",
    description: "Unlocks bigger, more lucrative recipes.",
    baseCost: 300,
    growth: 1,
    max: RECIPES.length,
    costs: [300, 2_000, 15_000, 100_000, 400_000],
  },
];

export const upgradeCost = (upgrade: Upgrade, level: number) =>
  upgrade.costs?.[level - 1] ?? Math.round(upgrade.baseCost * upgrade.growth ** (level - 1));
export const slopPerToken = (stirLevel: number) => 1 + 0.08 * (stirLevel - 1);
export const seasoningBonus = (level: number) => 1 + 0.1 * (level - 1);

export type KitchenId = "home" | "truck" | "cabin" | "galley" | "castle" | "space";

export interface Kitchen {
  id: KitchenId;
  name: string;
  cost: number;
  /** Colour of the scenery's accent pixels (foliage, awning, sea, banner). */
  accent: string;
}

export const KITCHENS: readonly Kitchen[] = [
  { id: "home", name: "Home Kitchen", cost: 0, accent: "#7d9a5a" },
  { id: "truck", name: "Food Truck", cost: 5_000, accent: "#b5533c" },
  { id: "cabin", name: "Mountain Cabin", cost: 20_000, accent: "#c97a3a" },
  { id: "galley", name: "Ship's Galley", cost: 50_000, accent: "#6f8fa8" },
  { id: "castle", name: "Castle Kitchen", cost: 250_000, accent: "#8a3f4f" },
  { id: "space", name: "Space Station", cost: 1_000_000, accent: "#8c7cc4" },
];

export interface Hat {
  id: string;
  name: string;
  cost: number;
  /** Colour of the hat's accent pixels. */
  colour: string;
}

export const HATS: readonly Hat[] = [
  { id: "toque", name: "Toque", cost: 0, colour: "#3e302b" },
  { id: "beanie", name: "Beanie", cost: 200, colour: "#b5533c" },
  { id: "boater", name: "Straw Boater", cost: 750, colour: "#d6b46a" },
  { id: "party", name: "Party Hat", cost: 2_000, colour: "#c76b98" },
  { id: "pirate", name: "Tricorn", cost: 5_000, colour: "#3e302b" },
  { id: "viking", name: "Viking Helmet", cost: 15_000, colour: "#8098b0" },
  { id: "tophat", name: "Top Hat", cost: 40_000, colour: "#b5533c" },
  { id: "crown", name: "Crown", cost: 150_000, colour: "#e0b43c" },
];

const DISH_ADJECTIVES = [
  "Suspicious", "Lukewarm", "Hallucinated", "Refactored", "Deprecated", "Vibe-Coded", "Artisanal",
  "Questionable", "Token-Rich", "Overengineered", "Untested", "Legacy", "Hotfixed", "Prompt-Injected",
];
const DISH_NOUNS = ["Gloop", "Broth", "Slurry", "Mush", "Porridge", "Goulash", "Stew", "Chowder", "Gruel", "Bisque"];

export function dishName() {
  const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
  return `The ${pick(DISH_ADJECTIVES)} ${pick(DISH_NOUNS)}`;
}

export type IngredientId = "carrot" | "onion" | "potato" | "chilli" | "fish" | "mushroom" | "mystery" | "herb";

/** Every tool call throws an ingredient in; which one depends on the tool. */
export const INGREDIENTS: readonly { id: IngredientId; name: string; tools: string }[] = [
  { id: "carrot", name: "Carrots", tools: "Bash" },
  { id: "onion", name: "Onions", tools: "Edit, Write" },
  { id: "potato", name: "Potatoes", tools: "Read" },
  { id: "chilli", name: "Chillies", tools: "Grep, Glob" },
  { id: "fish", name: "Fish", tools: "Web search and fetch" },
  { id: "mushroom", name: "Mushrooms", tools: "Subagents" },
  { id: "mystery", name: "Mystery Meat", tools: "MCP tools" },
  { id: "herb", name: "Herbs", tools: "Everything else" },
];

export function ingredientOf(tool: string): IngredientId {
  if (tool === "Bash") return "carrot";
  if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) return "onion";
  if (tool === "Read") return "potato";
  if (tool === "Grep" || tool === "Glob") return "chilli";
  if (tool === "WebFetch" || tool === "WebSearch") return "fish";
  if (tool === "Agent" || tool === "Task") return "mushroom";
  if (tool.startsWith("mcp__")) return "mystery";
  return "herb";
}

/** Each different ingredient in a dish adds 4% to its price. */
export const flavourBonus = (distinctIngredients: number) => 1 + 0.04 * distinctIngredients;

/** Several sessions at once is a rush: the fire roars and every token makes more slop. */
export const RUSH_SESSIONS = 3;
export const RUSH_BONUS = 1.25;

/** A cup of tea appears now and then; drinking it is an optional, temporary boost. */
export const TEA_BONUS = 1.15;
export const TEA_MS = 10 * 60_000;
export const TEA_EVERY_MS = 45 * 60_000;

/** Michelin stars are the prestige: each permanently multiplies slop. */
export const starBonus = (stars: number) => 1 + 0.5 * stars;

export type PetId = "cat" | "dog" | "duck" | "frog" | "snail" | "capybara";

export const PETS: readonly { id: PetId; name: string; cost: number }[] = [
  { id: "cat", name: "Cat", cost: 1_000 },
  { id: "dog", name: "Dog", cost: 3_000 },
  { id: "duck", name: "Duck", cost: 8_000 },
  { id: "frog", name: "Frog", cost: 20_000 },
  { id: "snail", name: "Snail", cost: 50_000 },
  { id: "capybara", name: "Capybara", cost: 120_000 },
];

/** Colours a pet can be painted, free to change. */
export const PET_COLOURS = ["#3e302b", "#d6b46a", "#b5533c", "#8098b0", "#7d9a5a", "#c76b98", "#f2efe6"];

/** Window shapes: square, or a wide panorama strip. */
export type Layout = "square" | "panorama";

/** Milestones listed on the Goals page. */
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
