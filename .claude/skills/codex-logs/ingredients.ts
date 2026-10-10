import { readFileSync } from "node:fs";
import { ingredientOf } from "../../../src/data.ts";
const cmds = readFileSync(process.argv[2], "utf8").split("\n");
const c: Record<string, number> = {};
const carrots: Record<string, number> = {};
for (const cmd of cmds) {
  const i = ingredientOf("Bash", cmd);
  c[i] = (c[i] ?? 0) + 1;
  if (i === "carrot") { const w = cmd.trim().split(/\s+/)[0]; carrots[w] = (carrots[w] ?? 0) + 1; }
}
console.log(cmds.length, Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / cmds.length).toFixed(0)}%`).join(", "));
console.log("carrot heads:", Object.entries(carrots).sort((a, b) => b[1] - a[1]).slice(0, 15));
