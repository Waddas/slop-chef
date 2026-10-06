/**
 * Terminal-window themes. A theme recolours the scene's paper and ink and the UI around it;
 * hats, pets and kitchen details keep their own colours.
 */
export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  /** Scene background and line colour. */
  paper: string;
  ink: string;
  /** Title bar, menu button and panel chrome. */
  chrome: string;
  chromeText: string;
  border: string;
  /** Syntax colours for the command line: prompt, string, comment, progress bar. */
  prompt: string;
  string: string;
  comment: string;
  progress: string;
  /** Title bar buttons: close, minimise, panorama. */
  dots: [string, string, string];
}

export const THEMES: readonly Theme[] = [
  {
    id: "light", name: "Light", dark: false,
    paper: "#f7f8fa", ink: "#27282e", chrome: "#ebecf0", chromeText: "#6c707e", border: "#dfe1e5",
    prompt: "#3574f0", string: "#067d17", comment: "#8c8c8c", progress: "#3574f0",
    dots: ["#ff5f57", "#febc2e", "#28c840"],
  },
  {
    id: "thyme", name: "Thyme", dark: false,
    paper: "#b8c4b9", ink: "#3e302b", chrome: "#a9b6aa", chromeText: "#574b45", border: "#98a699",
    prompt: "#9c4430", string: "#4e6a33", comment: "#6b5f58", progress: "#9c4430",
    dots: ["#b5533c", "#d6b46a", "#7d9a5a"],
  },
  {
    id: "sage", name: "Sage", dark: false,
    paper: "#dde5dc", ink: "#4a3c35", chrome: "#cfd9ce", chromeText: "#5f524b", border: "#bfcbbe",
    prompt: "#a2472f", string: "#4e6a33", comment: "#6f645d", progress: "#a2472f",
    dots: ["#c0604a", "#d8b86e", "#86a564"],
  },
  {
    id: "matcha", name: "Matcha", dark: false,
    paper: "#e6ecd3", ink: "#2f3d24", chrome: "#d9e1c2", chromeText: "#55634a", border: "#c8d2ae",
    prompt: "#4a6e28", string: "#8a5a12", comment: "#66735a", progress: "#4a6e28",
    dots: ["#c0604a", "#d4b04c", "#5f8a3a"],
  },
  {
    id: "berry", name: "Berry", dark: false,
    paper: "#f4e8f1", ink: "#3d2140", chrome: "#ead9e6", chromeText: "#6e4f6b", border: "#dcc6d7",
    prompt: "#a8336a", string: "#6a4aa6", comment: "#7d6079", progress: "#a8336a",
    dots: ["#c2477a", "#e0a65a", "#8a6bbf"],
  },
  {
    id: "sky", name: "Sky", dark: false,
    paper: "#e6eef5", ink: "#22374a", chrome: "#d8e3ed", chromeText: "#4f6377", border: "#c5d3e0",
    prompt: "#1f6fb2", string: "#2d7a5a", comment: "#5c6e80", progress: "#1f6fb2",
    dots: ["#d4605a", "#e0b04a", "#4f9a6a"],
  },
  {
    id: "solarized-light", name: "Solarized light", dark: false,
    paper: "#fdf6e3", ink: "#586e75", chrome: "#eee8d5", chromeText: "#657b83", border: "#ddd6c1",
    prompt: "#cb4b16", string: "#2aa198", comment: "#657b83", progress: "#b58900",
    dots: ["#dc322f", "#b58900", "#859900"],
  },
  {
    id: "gruvbox-light", name: "Gruvbox light", dark: false,
    paper: "#fbf1c7", ink: "#3c3836", chrome: "#ebdbb2", chromeText: "#665c54", border: "#d5c4a1",
    prompt: "#af3a03", string: "#79740e", comment: "#7c6f64", progress: "#076678",
    dots: ["#cc241d", "#d79921", "#98971a"],
  },
  {
    id: "dark", name: "Dark", dark: true,
    paper: "#1e1f22", ink: "#bcbec4", chrome: "#2b2d30", chromeText: "#868a91", border: "#43454a",
    prompt: "#cf8e6d", string: "#6aab73", comment: "#7a7e85", progress: "#56a8f5",
    dots: ["#ff5f57", "#febc2e", "#28c840"],
  },
  {
    id: "charcoal", name: "Charcoal", dark: true,
    paper: "#1e1f24", ink: "#d7dae0", chrome: "#2a2c33", chromeText: "#8b8f99", border: "#4a4d57",
    prompt: "#e5895f", string: "#e8c06a", comment: "#8b8f99", progress: "#6fc3d6",
    dots: ["#e5895f", "#e8c06a", "#6fc3d6"],
  },
  {
    id: "dracula", name: "Dracula", dark: true,
    paper: "#282a36", ink: "#f8f8f2", chrome: "#21222c", chromeText: "#6272a4", border: "#44475a",
    prompt: "#ff79c6", string: "#f1fa8c", comment: "#6272a4", progress: "#bd93f9",
    dots: ["#ff5555", "#f1fa8c", "#50fa7b"],
  },
  {
    id: "nord", name: "Nord", dark: true,
    paper: "#2e3440", ink: "#d8dee9", chrome: "#3b4252", chromeText: "#9aa5ba", border: "#4c566a",
    prompt: "#88c0d0", string: "#a3be8c", comment: "#8792a8", progress: "#81a1c1",
    dots: ["#bf616a", "#ebcb8b", "#a3be8c"],
  },
  {
    id: "gruvbox-dark", name: "Gruvbox dark", dark: true,
    paper: "#282828", ink: "#ebdbb2", chrome: "#3c3836", chromeText: "#a89984", border: "#504945",
    prompt: "#fe8019", string: "#b8bb26", comment: "#928374", progress: "#83a598",
    dots: ["#fb4934", "#fabd2f", "#b8bb26"],
  },
  {
    id: "monokai", name: "Monokai", dark: true,
    paper: "#272822", ink: "#f8f8f2", chrome: "#1e1f1c", chromeText: "#90908a", border: "#49483e",
    prompt: "#f92672", string: "#e6db74", comment: "#90908a", progress: "#66d9ef",
    dots: ["#f92672", "#e6db74", "#a6e22e"],
  },
];

export const themeById = (id: string | undefined) => THEMES.find((t) => t.id === id) ?? THEMES[0];

/** The default for a first start: Light or Dark, following the system appearance. */
export const systemTheme = () => (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

/** Applies a theme's colours to the page as CSS variables. */
export function applyThemeColours(theme: Theme) {
  const root = document.documentElement.style;
  const vars: Record<string, string> = {
    "--paper": theme.paper,
    "--ink": theme.ink,
    "--chrome": theme.chrome,
    "--chrome-text": theme.chromeText,
    "--border": theme.border,
    "--prompt": theme.prompt,
    "--string": theme.string,
    "--comment": theme.comment,
    "--progress": theme.progress,
    "--dot-close": theme.dots[0],
    "--dot-min": theme.dots[1],
    "--dot-pano": theme.dots[2],
  };
  for (const [name, value] of Object.entries(vars)) root.setProperty(name, value);
  document.documentElement.dataset.dark = String(theme.dark);
}
