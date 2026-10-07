import type { Game } from "./game.ts";

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

const BY_TOOL: [test: (tool: string) => boolean, lines: string[]][] = [
  [(t) => t === "Bash", ["Bash again? Spicy.", "More carrots! Chop chop.", "Running commands, running out of carrots."]],
  [(t) => ["Edit", "Write", "MultiEdit"].includes(t), ["So many onions. I mean edits.", "Edit, edit, edit. My eyes are watering."]],
  [(t) => t === "Read", ["Reading the whole cookbook, are we?", "Potatoes. Lots of potatoes."]],
  [(t) => t === "Grep" || t === "Glob", ["Searching for the chillies…", "Where did I put that file? I mean spice."]],
  [(t) => t === "WebFetch" || t === "WebSearch", ["Fresh fish from the internet!", "Straight off the web, still flapping."]],
  [(t) => t === "Agent" || t === "Task", ["Sous-chefs on the line!", "Delegating. Very executive chef of me."]],
  [(t) => t.startsWith("mcp__"), ["Mystery meat. Don't ask.", "Where does this MCP stuff even come from?"]],
];

const GENERAL = [
  "Needs more tokens.",
  "Is this slop? It's slop.",
  "Smells like a refactor.",
  "Stir, stir, stir.",
  "Tastes… hallucinated.",
  "Yes, chef!",
  "Nobody tell the critics.",
];

/** Something for the chef to say when clicked, based on what Claude has been doing. */
export function quip(game: Pick<Game, "mood" | "isRush" | "recentToolNames">) {
  const mood = game.mood();
  if (mood === "nap") return pick(["Zzz… wake me when Claude's back.", "Five more minutes…", "Mmm… slop…"]);
  if (game.isRush()) return pick(["RUSH HOUR! Yes chef!", "Three pots at once?! Heard!"]);
  const tools = game.recentToolNames();
  const last = tools.at(-1);
  if (mood === "stir" && last && Math.random() < 0.7) {
    const match = BY_TOOL.find(([test]) => test(last));
    if (match) return pick(match[1]);
  }
  if (mood === "idle") return pick(["Waiting on Claude…", "Pot's warm. Ready when you are.", ...GENERAL]);
  return pick(GENERAL);
}
