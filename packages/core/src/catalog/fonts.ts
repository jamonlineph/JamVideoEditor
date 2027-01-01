import type { CatalogItem } from "./types.js";

type FontCatalogData = { family: string; weights: number[]; builtIn: boolean; italic?: boolean };

const BUNDLED_FONTS: [string, string, number[], boolean][] = [
  ["Bebas Neue", "display", [400], false],
  ["Inter", "sans", [100, 200, 300, 400, 500, 600, 700, 800, 900], true],
  ["Source Serif 4", "serif", [200, 300, 400, 500, 600, 700, 800, 900], true],
  ["IBM Plex Mono", "mono", [400, 500, 600, 700], true],
];

const SYSTEM_FONTS: [string, string, number[]][] = [
  ["Helvetica Neue", "sans", [300, 400, 500, 700, 900]],
  ["Avenir Next", "sans", [400, 500, 600, 700, 800, 900]],
  ["Futura", "sans", [500, 700, 800, 900]],
  ["SF Pro Display", "sans", [300, 400, 500, 600, 700, 800, 900]],
  ["Impact", "display", [400]],
  ["Georgia", "serif", [400, 700]],
  ["Didot", "serif", [400, 700]],
  ["Baskerville", "serif", [400, 600, 700]],
  ["American Typewriter", "mono", [300, 400, 600, 700]],
  ["Courier New", "mono", [400, 700]],
  ["Menlo", "mono", [400, 500, 700]],
  ["Marker Felt", "handwritten", [400, 700]],
  ["Bradley Hand", "handwritten", [700]],
  ["Chalkboard SE", "handwritten", [300, 400, 700]],
  ["Noteworthy", "handwritten", [300, 700]],
  ["Rockwell", "slab", [400, 700]],
];

export const FONTS: CatalogItem<FontCatalogData>[] = [...BUNDLED_FONTS, ...SYSTEM_FONTS].map(([family, category, weights, italic]) => ({
  id: family.toLowerCase().replace(/\s+/g, "_"),
  name: family,
  category,
  data: { family, weights, builtIn: italic !== undefined, italic },
}));

/** Look-alike fonts that ship with Windows and common Linux desktops, per catalog font. */
const FONT_FALLBACKS: Record<string, string[]> = {
  "Helvetica Neue": ["Helvetica", "Arial", "Liberation Sans", "Arimo"],
  "Avenir Next": ["Avenir", "Segoe UI", "Nunito Sans", "Century Gothic"],
  Futura: ["Futura PT", "Century Gothic", "Jost", "Trebuchet MS"],
  "SF Pro Display": ["-apple-system", "Segoe UI", "Inter", "Roboto"],
  Impact: ["Haettenschweiler", "Anton", "Arial Black", "Oswald"],
  Georgia: ["Times New Roman", "Liberation Serif", "Tinos", "DejaVu Serif"],
  Didot: ["Bodoni 72", "Bodoni MT", "Playfair Display", "Georgia", "Times New Roman"],
  Baskerville: ["Baskerville Old Face", "Libre Baskerville", "Georgia", "Times New Roman"],
  "American Typewriter": ["Courier Prime", "Courier New", "Liberation Mono"],
  "Courier New": ["Courier", "Liberation Mono", "Cousine", "Nimbus Mono PS"],
  Menlo: ["Consolas", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono"],
  "Marker Felt": ["Comic Sans MS", "Segoe Print", "Comic Neue"],
  "Bradley Hand": ["Segoe Script", "Bradley Hand ITC", "Dancing Script"],
  "Chalkboard SE": ["Comic Sans MS", "Segoe Print", "Comic Neue"],
  Noteworthy: ["Segoe Print", "Comic Sans MS", "Comic Neue"],
  Rockwell: ["Rockwell Nova", "Roboto Slab", "Zilla Slab", "Georgia"],
  "Bebas Neue": ["Impact", "Arial Narrow", "Inter"],
  Inter: ["Arial", "Liberation Sans"],
  "Source Serif 4": ["Georgia", "Liberation Serif"],
  "IBM Plex Mono": ["Courier New", "Liberation Mono"],
};

const GENERIC: Record<string, string> = { sans: "sans-serif", display: "sans-serif", serif: "serif", mono: "monospace", slab: "serif", handwritten: "cursive" };

/**
 * A CSS font-family list for a font name: the font itself, then similar fonts that ship with
 * Windows and Linux, then a generic family of the same kind (so a serif stays a serif).
 */
export function fontStack(family: string | undefined): string {
  if (!family) family = "Helvetica Neue";
  const item = FONTS.find((f) => f.data.family === family);
  const quote = (f: string) => (f.startsWith("-") ? f : `"${f.replace(/"/g, "")}"`);
  const fallbacks = FONT_FALLBACKS[family] ?? ["Helvetica Neue", "Arial", "Segoe UI", "Liberation Sans"];
  return [family, ...fallbacks].map(quote).join(", ") + `, ${GENERIC[item?.category ?? "sans"] ?? "sans-serif"}`;
}
