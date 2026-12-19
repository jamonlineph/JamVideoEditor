import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Reads the theme tokens from styles.css and checks WCAG contrast for both Crimson and Classic palettes.
const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/ui/styles.css"), "utf8");
const rootBlock = /:root\s*\{([^}]*)\}/.exec(css)![1];
const classicBlock = /:root\[data-theme="classic"\]\s*\{([^}]*)\}/.exec(css)![1];
const parseTokens = (block: string) => {
  const map: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) map[m[1]] = m[2];
  return map;
};
const palettes = {
  crimson: parseTokens(rootBlock),
  classic: { ...parseTokens(rootBlock), ...parseTokens(classicBlock) },
};
const token = (palette: Record<string, string>, name: string): string => {
  const v = palette[name];
  if (!v) throw new Error(`--${name} is not a #RRGGBB color`);
  return v;
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES = ["bg", "bg-2", "panel", "panel-2", "panel-3"];

describe.each(Object.entries(palettes))("theme contrast (%s, WCAG AA)", (_name, palette) => {
  it.each(SURFACES.flatMap((s) => ["text", "muted", "faint", "select", "danger", "ok", "warn"].map((t) => [t, s])))("--%s text on --%s is at least 4.5:1", (fg, bg) => {
    expect(contrast(token(palette, fg), token(palette, bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("text on filled accent buttons is at least 4.5:1, also when hovered", () => {
    expect(contrast(token(palette, "on-accent"), token(palette, "accent"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(palette, "on-accent"), token(palette, "accent-hover"))).toBeGreaterThanOrEqual(4.5);
  });

  it("the selected-state text stays readable on its tinted background", () => {
    expect(contrast(token(palette, "select"), token(palette, "select-bg"))).toBeGreaterThanOrEqual(4.5);
  });

  it("filled accent controls stand out from the page (3:1 for UI components)", () => {
    expect(contrast(token(palette, "accent"), token(palette, "bg"))).toBeGreaterThanOrEqual(3);
  });
});
