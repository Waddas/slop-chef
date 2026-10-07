const number = new Intl.NumberFormat("en-US");
export const money = (amount: number) => `$${number.format(Math.floor(amount))}`;
export const num = (n: number) => number.format(Math.floor(n));

/** A text progress bar like the app's: full blocks, a half block, then dots. */
export function bar(fraction: number, cells = 20) {
  const filled = Math.max(0, Math.min(1, fraction)) * cells;
  const full = Math.floor(filled);
  const half = filled - full >= 0.5 ? "▌" : "";
  return "█".repeat(full) + half + "·".repeat(cells - full - half.length);
}

export const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector)!;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = String(value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value as EventListener);
    else if (key === "style") node.setAttribute("style", String(value));
    else if (value !== undefined && value !== false) node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `show` once when the element first scrolls into view. */
export function onceVisible(element: Element, show: () => void, threshold = 0.25) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      show();
    },
    { threshold },
  );
  observer.observe(element);
}

/** A dish name as the app's cook command shows it: "The Lukewarm Gloop" → lukewarm-gloop. */
export const dishSlug = (dish: string) => dish.replace(/^The /, "").toLowerCase().replaceAll(" ", "-");

/** Sets an element's text only when it changes, so unchanged frames cost no layout. */
export function setText(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

/** Where a click happened; for a keyboard press, the middle of the element pressed. */
export function clickPoint(e: MouseEvent) {
  if (e.detail > 0) return { x: e.clientX, y: e.clientY };
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
