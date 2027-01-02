import { OPEN_FONTS } from "./bundledFonts.js";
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

const item = (family: string, category: string, weights: number[], italic?: boolean): CatalogItem<FontCatalogData> => ({
  id: family.toLowerCase().replace(/\s+/g, "_"),
  name: family,
  category,
  data: { family, weights, builtIn: italic !== undefined, italic },
});

export const FONTS: CatalogItem<FontCatalogData>[] = [
  ...BUNDLED_FONTS.map(([family, category, weights, italic]) => item(family, category, weights, italic)),
  ...OPEN_FONTS.map(([family, category, weights, italic, scripts]) => ({ ...item(family, category, weights, italic), ...(scripts.length && { tags: scripts }) })),
  ...SYSTEM_FONTS.map(([family, category, weights]) => item(family, category, weights)),
];

/**
 * The bundled font that stands in for each system font, so a preset that names a Mac font looks the
 * same on every phone.
 */
const STAND_INS: Record<string, string> = {
  "Helvetica Neue": "Roboto",
  "Avenir Next": "Nunito Sans",
  Futura: "Jost",
  "SF Pro Display": "Inter",
  Impact: "Anton",
  Georgia: "Gelasio",
  Didot: "Bodoni Moda",
  Baskerville: "Libre Baskerville",
  "American Typewriter": "Courier Prime",
  "Courier New": "Cousine",
  Menlo: "JetBrains Mono",
  "Marker Felt": "Permanent Marker",
  "Bradley Hand": "Caveat",
  "Chalkboard SE": "Comic Neue",
  Noteworthy: "Kalam",
  Rockwell: "Roboto Slab",
};
export const fontStandIn = (family: string): string | undefined => STAND_INS[family];

let standInFirst: (family: string) => boolean = () => false;
/** Whether a system font's stand-in is used even if the device answers to its name. */
export const usesStandIn = (family: string): boolean => family in STAND_INS && standInFirst(family);
/**
 * Android answers to names such as Georgia and Courier New with its own fonts, which differ between
 * phones. The renderer says here when to skip them.
 */
export function preferStandIns(when: (family: string) => boolean): void {
  standInFirst = when;
}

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

const GENERIC: Record<string, string> = { sans: "sans-serif", display: "sans-serif", serif: "serif", mono: "monospace", slab: "serif", handwritten: "cursive", comic: "cursive", script: "cursive", seasonal: "cursive", retro: "monospace", blackletter: "serif" };

/**
 * A CSS font-family list for a font name: the font itself, its bundled stand-in, similar fonts that
 * ship with Windows and Linux, then a generic family of the same kind (so a serif stays a serif).
 */
export function fontStack(family: string | undefined): string {
  if (!family) family = "Helvetica Neue";
  const item = FONTS.find((f) => f.data.family === family);
  const quote = (f: string) => (f.startsWith("-") ? f : `"${f.replace(/"/g, "")}"`);
  const fallbacks = FONT_FALLBACKS[family] ?? ["Helvetica Neue", "Arial", "Segoe UI", "Liberation Sans"];
  const standIn = fontStandIn(family);
  const first = !standIn ? [family] : usesStandIn(family) ? [standIn, family] : [family, standIn];
  return [...new Set([...first, ...fallbacks])].map(quote).join(", ") + `, ${GENERIC[item?.category ?? "sans"] ?? "sans-serif"}`;
}
