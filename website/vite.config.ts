import { defineConfig } from "vite";

// The marketing site: its own Vite root, sharing the game's art code, fonts and sounds.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  publicDir: "../public",
  server: { port: 1430, fs: { allow: [".."] } },
  build: { outDir: "dist", emptyOutDir: true },
});
