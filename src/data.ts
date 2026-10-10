import type { Save } from "./game.ts";

/**
 * Recipes are the "projects": fill one with slop to sell it. Bigger ones pay more per slop.
 * Tuned for a heavy user (~500k output tokens a day, by replaying real transcripts): a dish sells every hour or
 * two at any Pot Size, Pot Size 4 within a few days, Pot Size 6 in about four weeks and the first star soon after.
 */
export interface Recipe {
  id: string;
  name: string;
  slop: number;
  pricePerSlop: number;
  potSize: number;
  /** Ingredients a special recipe takes from the pantry when it sells. */
  needs?: Ingredients;
}

export const RECIPES: readonly Recipe[] = [
  { id: "gruel", name: "Thin Gruel", slop: 10_000, pricePerSlop: 0.005, potSize: 1 },
  { id: "slop", name: "Pot of Slop", slop: 25_000, pricePerSlop: 0.008, potSize: 2 },
  { id: "stew", name: "Hearty Stew", slop: 60_000, pricePerSlop: 0.012, potSize: 3 },
  { id: "chowder", name: "Cauldron Chowder", slop: 120_000, pricePerSlop: 0.018, potSize: 4 },
  { id: "broth", name: "Banquet Broth", slop: 250_000, pricePerSlop: 0.027, potSize: 5 },
  { id: "michelin", name: "Michelin Slop", slop: 500_000, pricePerSlop: 0.04, potSize: 6 },
];

/**
 * Special recipes: a plain recipe's pot, sold for `bonus` times its price, if the pantry holds the ingredients
 * when it is done. Each pot size has one from common ingredients, one mixed and one from rare ones.
 */
const special = (potSize: number, id: string, name: string, bonus: number, needs: Ingredients): Recipe => {
  const plain = RECIPES[potSize - 1];
  return { id, name, slop: plain.slop, pricePerSlop: plain.pricePerSlop * bonus, potSize, needs };
};

export const SPECIALS: readonly Recipe[] = [
  special(1, "shell", "Shell Soup", 1.4, { carrot: 10 }),
  special(1, "chips", "Grep-Fried Chips", 1.6, { chilli: 6, potato: 6 }),
  special(1, "catch", "Catch of the Day", 2.5, { fish: 3 }),
  special(2, "hash", "Readme Hash Browns", 1.4, { potato: 22, onion: 6 }),
  special(2, "diff", "Hot Diff Chilli", 1.6, { chilli: 20, onion: 9 }),
  special(2, "meatballs", "Mystery Meatballs", 2.5, { mystery: 6 }),
  special(3, "pie", "Shepherd's Script Pie", 1.4, { carrot: 35, potato: 25 }),
  special(3, "casserole", "Commit Casserole", 1.7, { herb: 25, onion: 20 }),
  special(3, "risotto", "Mushroom Risotto", 2.5, { mushroom: 3, potato: 15 }),
  special(4, "roast", "Root Veg Roast", 1.4, { carrot: 50, potato: 45, onion: 15 }),
  special(4, "alarm", "Five-Alarm Chilli", 1.7, { chilli: 60, herb: 20 }),
  special(4, "fisherman", "Fisherman's Chowder", 2.5, { fish: 5, potato: 30 }),
  special(5, "stack", "Full Stack Stew", 1.4, { carrot: 60, potato: 50, chilli: 40, onion: 35 }),
  special(5, "garden", "Garden Herb Broth", 1.7, { herb: 75, onion: 50 }),
  special(5, "surf", "Surf & Turf", 2.5, { fish: 4, mystery: 10 }),
  special(6, "medley", "Michelin Medley", 1.4, { carrot: 80, potato: 80, chilli: 70, onion: 40, herb: 40 }),
  special(6, "truffle", "Truffle Slop", 1.8, { mushroom: 4, onion: 60 }),
  special(6, "banquet", "Grand Banquet", 2.5, { fish: 4, mushroom: 3, mystery: 10, herb: 40 }),
];

export const ALL_RECIPES: readonly Recipe[] = [...RECIPES, ...SPECIALS];

/** A recipe's needs as `[ingredient, count]` pairs. */
export const needsOf = (recipe: Recipe) => Object.entries(recipe.needs ?? {}) as [IngredientId, number][];

export const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

export type UpgradeId = "stir" | "seasoning" | "potSize" | "larder";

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
    costs: [300, 3_000, 25_000, 200_000, 1_000_000],
  },
  {
    id: "larder",
    name: "Larder",
    description: "Holds more of each ingredient.",
    baseCost: 400,
    growth: 1,
    max: 5,
    costs: [400, 3_000, 25_000, 150_000],
  },
];

/** How many of each ingredient the pantry holds, by Larder level. */
export const LARDER = [50, 100, 200, 400, 800];

export const upgradeCost = (upgrade: Upgrade, level: number) =>
  upgrade.costs?.[level - 1] ?? Math.round(upgrade.baseCost * upgrade.growth ** (level - 1));
export const slopPerToken = (stirLevel: number) => 1 + 0.08 * (stirLevel - 1);
export const seasoningBonus = (level: number) => 1 + 0.1 * (level - 1);

export type KitchenId =
  | "home"
  | "truck"
  | "diner"
  | "cabin"
  | "ramen"
  | "galley"
  | "tiki"
  | "train"
  | "castle"
  | "manor"
  | "space"
  | "lab"
  | "lair"
  | "server";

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
  { id: "diner", name: "50s Diner", cost: 10_000, accent: "#3fb3a5" },
  { id: "cabin", name: "Mountain Cabin", cost: 20_000, accent: "#c97a3a" },
  { id: "ramen", name: "Night Ramen Stall", cost: 35_000, accent: "#d8466e" },
  { id: "galley", name: "Ship's Galley", cost: 50_000, accent: "#6f8fa8" },
  { id: "tiki", name: "Beach Tiki Bar", cost: 100_000, accent: "#e6a23c" },
  { id: "train", name: "Train Dining Car", cost: 175_000, accent: "#4f9a6a" },
  { id: "castle", name: "Castle Kitchen", cost: 250_000, accent: "#8a3f4f" },
  { id: "manor", name: "Haunted Manor", cost: 500_000, accent: "#8a7fd0" },
  { id: "space", name: "Space Station", cost: 1_000_000, accent: "#8c7cc4" },
  { id: "lab", name: "Underwater Lab", cost: 2_000_000, accent: "#2f86c8" },
  { id: "lair", name: "Volcano Lair", cost: 5_000_000, accent: "#ee5a24" },
  { id: "server", name: "Server Room", cost: 10_000_000, accent: "#35c46a" },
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
  { id: "propeller", name: "Propeller Beanie", cost: 500, colour: "#3f86c8" },
  { id: "boater", name: "Straw Boater", cost: 750, colour: "#d6b46a" },
  { id: "cone", name: "Traffic Cone", cost: 1_000, colour: "#ee6a24" },
  { id: "party", name: "Party Hat", cost: 2_000, colour: "#c76b98" },
  { id: "duck", name: "Rubber Duck", cost: 3_000, colour: "#f0c43a" },
  { id: "pirate", name: "Tricorn", cost: 5_000, colour: "#3e302b" },
  { id: "fez", name: "Fez", cost: 8_000, colour: "#c43c3c" },
  { id: "viking", name: "Viking Helmet", cost: 15_000, colour: "#8098b0" },
  { id: "cowboy", name: "Cowboy Hat", cost: 25_000, colour: "#a8743c" },
  { id: "tophat", name: "Top Hat", cost: 40_000, colour: "#b5533c" },
  { id: "mushroom", name: "Mushroom Cap", cost: 60_000, colour: "#d24a3a" },
  { id: "crown", name: "Crown", cost: 150_000, colour: "#e0b43c" },
  { id: "wizard", name: "Wizard Hat", cost: 300_000, colour: "#5a4ab0" },
  { id: "tinfoil", name: "Tinfoil Hat", cost: 1_000_000, colour: "#a3adb8" },
];

const DISH_ADJECTIVES = [
  "Suspicious", "Lukewarm", "Hallucinated", "Refactored", "Deprecated", "Vibe-Coded", "Artisanal",
  "Questionable", "Token-Rich", "Overengineered", "Untested", "Legacy", "Hotfixed", "Prompt-Injected",
];
const DISH_NOUNS = ["Gloop", "Broth", "Slurry", "Mush", "Porridge", "Goulash", "Stew", "Chowder", "Gruel", "Bisque"];

export function dishName() {
  return `The ${pick(DISH_ADJECTIVES)} ${pick(DISH_NOUNS)}`;
}

export type IngredientId = "carrot" | "onion" | "potato" | "chilli" | "fish" | "mushroom" | "mystery" | "herb";
export type Ingredients = Partial<Record<IngredientId, number>>;

/** Every tool call throws an ingredient in; which one depends on the tool, and for shell commands on the command. */
export const INGREDIENTS: readonly { id: IngredientId; name: string; tools: string }[] = [
  { id: "carrot", name: "Carrots", tools: "Running commands" },
  { id: "onion", name: "Onions", tools: "Editing and writing files" },
  { id: "potato", name: "Potatoes", tools: "Reading files" },
  { id: "chilli", name: "Chillies", tools: "Searching" },
  { id: "fish", name: "Fish", tools: "The web" },
  { id: "mushroom", name: "Mushrooms", tools: "Subagents" },
  { id: "mystery", name: "Mystery Meat", tools: "MCP tools" },
  { id: "herb", name: "Herbs", tools: "Git and everything else" },
];

/** Shell tools: their calls are sorted by the command they run. */
export const SHELL_TOOLS = ["Bash", "PowerShell"];

/** Programs (lower case) by ingredient, including PowerShell cmdlets and aliases. */
const SHELL: Partial<Record<IngredientId, string[]>> = {
  chilli: ["grep", "rg", "find", "fd", "ls", "which", "tree", "select-string", "sls", "get-childitem", "gci", "dir"],
  potato: ["cat", "head", "tail", "less", "nl", "awk", "wc", "jq", "diff", "sed", "get-content", "gc", "type"],
  onion: ["mkdir", "cp", "mv", "rm", "touch", "chmod", "tee", "ln", "set-content", "add-content", "out-file", "new-item"],
  fish: ["curl", "wget", "invoke-webrequest", "iwr", "invoke-restmethod", "irm"],
  herb: ["git", "gh"],
};

/** Sorts a shell command by the program it runs, past any leading `cd …&&`, `pwd &&` and `VAR=value`. */
function shellIngredient(command: string): IngredientId {
  const line = command
    .split("\n")[0]
    .replace(/^(\s*(cd\s+[^&;]*|pwd\s*)(&&|;))+/, "")
    .replace(/^\s*(\w+=\S*\s+)+/, "")
    .trim();
  const program = line.split(/[\s;]+/)[0].split(/[/\\]/).pop()!.toLowerCase().replace(/\.exe$/, "");
  // In-place edits and output redirects (not `2>` or `>&`) before any pipe write files.
  const redirect = /(^|[^\d&=>])>>?\s*[^&\s]/.test(line.split("|")[0]);
  if ((program === "sed" && /\s-i\b/.test(line)) || (program === "cat" && redirect)) return "onion";
  for (const [id, programs] of Object.entries(SHELL)) if (programs.includes(program)) return id as IngredientId;
  return "carrot";
}

export function ingredientOf(tool: string, command?: string): IngredientId {
  if (SHELL_TOOLS.includes(tool)) return command ? shellIngredient(command) : "carrot";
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

/** What a secret recipe looks at when a dish sells. */
export interface DishContext {
  /** Ingredients thrown in while it cooked. */
  mix: Ingredients;
  total: number;
  hour: number;
  rush: boolean;
  tea: boolean;
  minutes: number;
}

/** True when at least `min` of a dish's (twenty or more) ingredients were `id`. */
const share = (d: DishContext, id: IngredientId, min: number) => d.total >= 20 && (d.mix[id] ?? 0) / d.total >= min;

/** Secret recipes: found by cooking a dish a certain way. The first time pays double, later ones a little extra. */
export const SECRETS: readonly { id: string; name: string; hint: string; found: (d: DishContext) => boolean }[] = [
  { id: "onepot", name: "One-Pot Wonder", hint: "Everything but the kitchen sink.", found: (d) => INGREDIENTS.every((i) => d.mix[i.id]) },
  { id: "forager", name: "Forager's Feast", hint: "Send plenty of helpers out foraging.", found: (d) => share(d, "mushroom", 0.15) },
  { id: "bisque", name: "Deep-Sea Bisque", hint: "Spend a whole dish surfing the web.", found: (d) => share(d, "fish", 0.15) },
  { id: "mysterypie", name: "Mystery Pie", hint: "Nobody knows what's in it.", found: (d) => share(d, "mystery", 0.35) },
  { id: "bookworm", name: "Bookworm Bake", hint: "Read far more than you write.", found: (d) => share(d, "potato", 0.45) },
  { id: "haystack", name: "Needle in a Haystack", hint: "Search high and low.", found: (d) => share(d, "chilli", 0.4) },
  { id: "ragu", name: "Rewrite Ragù", hint: "Edit, edit, edit.", found: (d) => share(d, "onion", 0.35) },
  { id: "midnight", name: "Midnight Snack", hint: "Serve one when you should be asleep.", found: (d) => d.hour < 5 },
  { id: "ramen", name: "Rush Hour Ramen", hint: "Serve one while three sessions are cooking.", found: (d) => d.rush },
  { id: "trifle", name: "Tea Party Trifle", hint: "Serve one before the tea goes cold.", found: (d) => d.tea },
  { id: "fastfood", name: "Fast Food", hint: "Cook a whole dish in under ten minutes.", found: (d) => d.minutes < 10 },
  { id: "plain", name: "Plain and Simple", hint: "Cook a dish without a single ingredient.", found: (d) => d.total === 0 },
];
export const SECRET_FIRST = 2;
export const SECRET_AGAIN = 1.2;

/** Customer orders: up to three open, topped up each day, paid as a multiplier on the dish that fills them. */
export type Order =
  | { kind: "recipe"; recipe: string }
  | { kind: "ingredient"; ingredient: IngredientId; count: number }
  | { kind: "variety"; count: number };
export const MAX_ORDERS = 3;
export const ORDER_BONUS: Record<Order["kind"], number> = { recipe: 1.75, ingredient: 1.5, variety: 1.4 };
/** Roughly how many tool calls go into a dish of each pot size, for sizing ingredient orders. */
export const TOOLS_PER_DISH = [20, 50, 90, 145, 250, 400];
/** Share of a dish an ingredient order asks for: about a third more than a typical dish's mix. */
export const ORDER_SHARE: Record<IngredientId, number> = {
  carrot: 0.36,
  potato: 0.29,
  chilli: 0.24,
  onion: 0.16,
  herb: 0.16,
  mystery: 0.06,
  fish: 0.013,
  mushroom: 0.01,
};

export function orderText(order: Order) {
  if (order.kind === "recipe") return `Cook ${ALL_RECIPES.find((r) => r.id === order.recipe)?.name}`;
  if (order.kind === "variety") return `A dish with ${order.count} different ingredients`;
  const name = INGREDIENTS.find((i) => i.id === order.ingredient)!.name.toLowerCase();
  return `A dish with ${order.count.toLocaleString()}+ ${name}`;
}

/** Michelin stars are the prestige: each permanently multiplies slop. */
/** Michelin-pot dishes to sell before selling the restaurant for the next star: 8, then 2 more each time. */
export const michelinNeeded = (stars: number) => 8 + 2 * stars;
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

const michelinServed = (s: Save) =>
  ALL_RECIPES.filter((r) => r.potSize === RECIPES.length).reduce((sum, r) => sum + (s.served[r.id] ?? 0), 0);

/** Milestones listed on the Goals page. */
export const GOALS: readonly { text: string; done: (s: Save) => boolean }[] = [
  { text: "Serve your first dish", done: (s) => s.dishesServed >= 1 },
  { text: "Sell a Hearty Stew", done: (s) => (s.served.stew ?? 0) >= 1 },
  { text: "Cook a special recipe", done: (s) => SPECIALS.some((r) => s.served[r.id]) },
  { text: "Fill a customer order", done: (s) => s.ordersFilled >= 1 },
  { text: "Discover a secret recipe", done: (s) => Object.keys(s.cookbook).length >= 1 },
  { text: "Earn $10,000 in total", done: (s) => s.totalEarned >= 10_000 },
  { text: "Adopt a pet", done: (s) => s.pets.owned.length > 0 },
  { text: "Cook with three sessions at once", done: (s) => s.mostSessions >= RUSH_SESSIONS },
  { text: "Earn $100,000 in total", done: (s) => s.totalEarned >= 100_000 },
  { text: "Stock every ingredient in the pantry", done: (s) => INGREDIENTS.every((i) => (s.pantry[i.id] ?? 0) > 0) },
  { text: "Reach Stirring Speed 10", done: (s) => s.upgrades.stir >= 10 },
  { text: "Fill 25 customer orders", done: (s) => s.ordersFilled >= 25 },
  { text: "Cook every special recipe", done: (s) => SPECIALS.every((r) => s.served[r.id]) },
  { text: "Open every kitchen", done: (s) => s.kitchens.length === KITCHENS.length },
  { text: "Collect every hat", done: (s) => s.hats.length === HATS.length },
  { text: "Cook 10,000,000 slop", done: (s) => s.lifetimeSlop >= 10_000_000 },
  { text: "Sell a Michelin Slop or a pot size 6 special", done: (s) => michelinServed(s) >= 1 },
  { text: "Discover every secret recipe", done: (s) => SECRETS.every((r) => s.cookbook[r.id]) },
  { text: "Earn your first Michelin star", done: (s) => s.stars >= 1 },
  { text: "Earn $1,000,000 in total", done: (s) => s.totalEarned >= 1_000_000 },
];
