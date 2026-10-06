import type { PetId } from "../data.ts";
import type { Sprite } from "./pixels.ts";

/** Pets face right, feet on the last row; `p` takes the pet's colour and eyes are drawn on top. */
export const PET_SPRITES: Record<PetId, { sprite: Sprite; eye: { x: number; y: number } }> = {
  cat: {
    sprite: [
      ".......#...#.",
      ".......##.##.",
      ".......#ppp#.",
      "......#ppppp#",
      "......#pppp#.",
      ".....#ppp##..",
      "....#pppp#...",
      "...#ppppp#...",
      "..#pppppp#...",
      "#.#ppppppp#..",
      "#.#ppp#ppp#..",
      ".##ppp#ppp#..",
      "..#########..",
    ],
    eye: { x: 10, y: 3 },
  },
  dog: {
    sprite: [
      "..........####...",
      ".........#pppp#..",
      ".#......#ppppppp#",
      ".#......#p#ppp###",
      "..#.....#p#ppp#..",
      "..########pppp#..",
      "..#pppppppppp#...",
      "..#pppppppppp#...",
      "..############...",
      "..#.#......#.#...",
      "..#.#......#.#...",
    ],
    eye: { x: 12, y: 2 },
  },
  duck: {
    sprite: [
      "......###...",
      ".....#ppp#..",
      ".....#pppp##",
      ".....#ppp###",
      "#....#pp#...",
      "##..#ppp#...",
      "#p##pppppp#.",
      "#pppppppppp#",
      ".#pppppppp#.",
      "..########..",
      "....#..#....",
    ],
    eye: { x: 8, y: 2 },
  },
  frog: {
    sprite: [
      ".......###...",
      "......#ooo#..",
      "....##ppppp#.",
      "..##ppppppp#.",
      ".#ppppppp####",
      "#ppp##pppp#..",
      "#pp#pp#ppp#..",
      "#pp#pp#.#p#..",
      "###.##..###..",
    ],
    eye: { x: 8, y: 2 },
  },
  snail: {
    sprite: [
      "............#.#",
      "..#####.....#.#",
      ".#ppppp#...#oo#",
      "#pp###pp#..#oo#",
      "#p#ppp#p#.#ooo#",
      "#p#p##pp#.#oo#.",
      "#pp#pppp##ooo#.",
      ".#pppppp#ooo#..",
      "#ooooooooooo#..",
      ".############..",
    ],
    eye: { x: 13, y: 3 },
  },
  capybara: {
    sprite: [
      "............##.....",
      "...........#pp#####",
      "..#########ppppppp#",
      ".#pppppppppppppppp#",
      "#ppppppppppppppppp#",
      "#pppppppppppppp###.",
      "#ppppppppppppp#....",
      "#ppppppppppppp#....",
      ".##############....",
      "..#.#......#.#.....",
    ],
    eye: { x: 14, y: 2 },
  },
};

/** A pet's sleepy "z z", smaller than the chef's. */
export const PET_ZZZ: Sprite = [
  "....####",
  "......#.",
  ".....#..",
  "....####",
  "####....",
  "..#.....",
  ".#......",
  "####....",
];

export const HEART: Sprite = [".#.#.", "#p#p#", "#ppp#", ".#p#.", "..#.."];

export const TEACUP: Sprite = [
  "..#.#...",
  ".#.#....",
  "........",
  "#####...",
  "#ooo####",
  "#ooo#..#",
  "#ooo####",
  ".###....",
];
