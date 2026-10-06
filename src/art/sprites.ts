import type { IngredientId } from "../data.ts";
import type { Sprite } from "./pixels.ts";

/** Chef facing right, hatless, without eyes or arms (drawn per frame). Feet rest on the last row. */
export const CHEF: Sprite = [
  "....##########....",
  "...#oooooooooo#...",
  "..#oooooooooooo#..",
  "..#oooooooooooo#..",
  "..#oooooooooooo#..",
  "..#oooooooooooo#..",
  "..#oooooooooooo#..",
  "...#oooooooooo#...",
  "....##########....",
  ".......#oo#.......",
  ".....##oooo##.....",
  "....#oooooooo#....",
  "...#oo#oooo#oo#...",
  "...#oooooooooo#...",
  "...#oo#oooo#oo#...",
  "...############...",
  "...#;;;;;;;;;;#...",
  "....#;;;;;;;;#....",
  ".....########.....",
  "......#....#......",
  "......#....#......",
  "......#....#......",
  ".....##...##......",
]
/** Where the eyes and shoulder sit on `CHEF`; rows above `CHEF_LEGS` bob while stirring. */
export const CHEF_EYES = { x: 11, y: 4 };
export const CHEF_SHOULDER = { x: 13, y: 11 };
export const CHEF_LEGS = 19;

/** Hats sit directly on top of `CHEF`, same width. `c` pixels take the hat's colour. */
export const HAT_SPRITES: Record<string, Sprite> = {
  toque: [
    "......######......",
    "....##oooooo##....",
    "...#oooooooooo#...",
    "..#oooooooooooo#..",
    "..#oooooooooooo#..",
    "...#oooooooooo#...",
    "....#oooooooo#....",
    "....##########....",
    "....#;;;;;;;;#....",
    "....##########....",
  ],
  beanie: [
    "........##........",
    ".......#cc#.......",
    ".....########.....",
    "...##cccccccc##...",
    "..#cccccccccccc#..",
    "..#cccccccccccc#..",
    "..##############..",
  ],
  boater: [
    "......######......",
    ".....#cccccc#.....",
    ".....########.....",
    ".##cccccccccccc##.",
    "..##############..",
  ],
  party: [
    ".......#..#.......",
    "........##........",
    ".......#cc#.......",
    "......#cocc#......",
    "......#ccoc#......",
    ".....#occcoc#.....",
    ".....#ccoccc#.....",
    "....#cccoccco#....",
    "....##########....",
  ],
  pirate: [
    "......######......",
    "..##.#::::::#.##..",
    ".#::##::oo::##::#.",
    ".#::::::oo::::::#.",
    "..#::::::::::::#..",
    "...############...",
  ],
  viking: [
    "#................#",
    "#o..............o#",
    ".#o...######...o#.",
    ".#o#.#cccccc#.#o#.",
    "..###cccccccc###..",
    "..#cccccccccccc#..",
    "..##############..",
  ],
  tophat: [
    "....##########....",
    "....#::::::::#....",
    "....#::::::::#....",
    "....#::::::::#....",
    "....#::::::::#....",
    "....#cccccccc#....",
    "....##########....",
    "..##############..",
  ],
  crown: [
    "..#.....##.....#..",
    "..##...#cc#...##..",
    "..#c#.#cccc#.#c#..",
    "..#cc#cccccc#cc#..",
    "..#cccccccccccc#..",
    "..##############..",
  ],
};

export const CRATE: Sprite = [
  "##################",
  "#oooooooooooooooo#",
  "#oooooooooooooooo#",
  "#;;;;;;;;;;;;;;;;#",
  "##################",
  "#oooooooooooooooo#",
  "#oooooooooooooooo#",
  "#;;;;;;;;;;;;;;;;#",
  "##################",
];

export const ZZZ: Sprite = [
  "####......",
  "..#.......",
  ".#..###...",
  "####..#...",
  ".....#....",
  "....###...",
];

/** Cooking fire on a log, two frames. */
export const FIRE: readonly Sprite[] = [
  [
    "......#.........",
    ".....#:#....#...",
    "..#..#::#..#:#..",
    ".#:#.#:o:#.#:#..",
    ".#::##:oo:##::#.",
    "#:o:::#oo:#:o::#",
    "################",
  ],
  [
    ".......#........",
    "...#..#:#.......",
    "..#:#.#::#..#...",
    "..#:#.#:o:#.#:#.",
    ".#::###:oo:#::#.",
    "#:o::#:ooo:#:o:#",
    "################",
  ],
];

/** Arched window with a dithered sky and pine trees. */
export const WINDOW: Sprite = [
  ".....##########.....",
  "...##;;;;;;;;;;##...",
  "..#::::::::::::::#..",
  ".#::::::::::::::::#.",
  ".#;;;;;;;;;;;;;;;;#.",
  ".#;;;;;;;;;;;;;;;;#.",
  ".#oooooooooooooooo#.",
  ".#oooooooooooooooo#.",
  ".#oooooooooooooooo#.",
  ".#oooooooooooooooo#.",
  ".#oooooooooooooooo#.",
  ".#oooo#ooooooooooo#.",
  ".#ooo###oooooo#ooo#.",
  ".#ooo###ooooo###oo#.",
  ".#oo#####oooo###oo#.",
  ".#ooo###oooo#####o#.",
  ".#oo#####ooooo#ooo#.",
  ".#o#######ooo###oo#.",
  ".#oooo#oooooo####o#.",
  "####################",
  "#::::::::::::::::::#",
  "####################",
];

/** Wall shelf with jars, drawn cut off by the right edge. */
export const SHELF: Sprite = [
  "..####.....###...............",
  ".#oooo#...#ooo#....######....",
  ".######...#ooo#....#oooo#....",
  ".#;;;;#..#ooooo#...#:::::#...",
  ".#;;;;#..#:::::#...#:::::#...",
  ".######..#######...#######...",
  "#############################",
  "#:::::::::::::::::::::::::::#",
  "#############################",
  "..#.......................#..",
  "..#.......................#..",
  "..##.....................##..",
];

/** Sack of ingredients slumped by the wall. */
export const SACK: Sprite = [
  "......#..#......",
  ".......##.......",
  "......#oo#......",
  ".....#oooo#.....",
  "....#oooooo#....",
  "...#oooooooo#...",
  "..#oooooooooo#..",
  ".#oooooooooo::#.",
  ".#ooooooooo:::#.",
  "#oooooooooo::::#",
  "#ooooooooo:::::#",
  "#oooooooo::::::#",
  ".##############.",
];

/** Hanging utensil rail: ladle, whisk, spatula. */
export const RAIL: Sprite = [
  "######################",
  "..#......#.......#....",
  "..#.....###......#....",
  "..#....#ooo#.....#....",
  "..#....#ooo#.....#....",
  "..#....#ooo#.....#....",
  "..#.....###....#####..",
  "..#......#.....#ooo#..",
  ".###.....#.....#ooo#..",
  "#ooo#....#.....#####..",
  "#ooo#.................",
  ".###..................",
];

/** Ingredients thrown in for tool calls, keyed by tool name. */
export const INGREDIENT_SPRITES: Record<IngredientId, Sprite> = {
  carrot: [".#.#.", "..#..", ".###.", ".#:#.", ".#:#.", "..#..", "..#.."],
  onion: ["...#...", "..#o#..", ".#ooo#.", "#oo#oo#", "#oo#oo#", ".#ooo#.", "..###.."],
  potato: [".####..", "#o:oo#.", "#oooo:#", "#:ooo#.", ".####.."],
  chilli: ["......#", ".....#.", "...###.", "..#oo#.", ".#oo#..", "#o##...", "##....."],
  fish: ["#...###..", "##.#ooo#.", "#o#oo#oo#", "##.#ooo#.", "#...###.."],
  mushroom: [".#####.", "#:o:o:#", "#######", "..#o#..", "..#o#..", ".#####."],
  mystery: ["#######", "#o###o#", "#ooo#o#", "#oo#oo#", "#ooooo#", "#oo#oo#", "#######"],
  herb: ["..#..", ".#:#.", "#:#:#", ".#:#.", "..#..", "..#..", "..#.."],
}

/** A subagent's helper, facing right; it stands behind the prep table so only the top half shows. */
export const SOUS_CHEF: Sprite = [
  "...######...",
  "..#oooooo#..",
  "..#oooooo#..",
  "...######...",
  "..#oooooo#..",
  ".#oooooooo#.",
  ".#oooo#o#o#.",
  ".#oooooooo#.",
  "..########..",
  "....#oo#....",
  "...#oooo#...",
  "..#oooooo#..",
  "..#o#oo#o#..",
  "..#oooooo#..",
  "..#o#oo#o#..",
  "..########..",
  "...#;;;;#...",
  "...#....#...",
  "...#....#...",
  "..##...##...",
]
