import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { CAPTION_STYLES, FONTS, TEXT_PRESETS, defaultTextStyle, fontStack, fontStandIn, preferStandIns } from "../src/index.js";

const folder = new URL("../../renderer/fonts/", import.meta.url);
const bundled = new Map(FONTS.filter((f) => f.data.builtIn).map((f) => [f.data.family, f.data]));
const faces = [...fs.readFileSync(new URL("fonts.css", folder), "utf8").matchAll(/@font-face \{([^}]+)\}/g)].map(([, rule]) => ({
  family: /font-family: "([^"]+)"/.exec(rule)![1],
  file: /url\("\.\/([^"]+)"\)/.exec(rule)![1],
  italic: /font-style: italic/.test(rule),
  weights: /font-weight: ([\d ]+)/.exec(rule)![1].trim().split(" ").map(Number),
}));

describe("bundled fonts", () => {
  afterEach(() => preferStandIns(() => false));

  it("has a font in the app for every title, caption style and system font", () => {
    for (const { id, data } of [...TEXT_PRESETS, ...CAPTION_STYLES]) {
      const { fontFamily } = defaultTextStyle(data.style);
      expect(bundled.has(fontFamily) || bundled.has(fontStandIn(fontFamily) ?? ""), `${id}: ${fontFamily}`).toBe(true);
    }
    for (const f of FONTS.filter((x) => !x.data.builtIn)) expect(bundled.has(fontStandIn(f.data.family) ?? ""), f.name).toBe(true);
  });

  it("uses the stand-in after the real font, and before it where the device only pretends to have it", () => {
    expect(fontStack("Georgia")).toMatch(/^"Georgia", "Gelasio", "Times New Roman"/);
    preferStandIns((family) => family !== "Didot");
    expect(fontStack("Georgia")).toMatch(/^"Gelasio", "Georgia", "Times New Roman"/);
    expect(fontStack("Didot")).toMatch(/^"Didot", "Bodoni Moda"/);
    expect(fontStack("Anton")).toMatch(/^"Anton"/);
  });

  it("offers only weights and italics that are in the files, with the licence beside them", () => {
    for (const [family, data] of bundled) {
      const own = faces.filter((f) => f.family === family);
      for (const w of data.weights) expect(own.some((f) => !f.italic && w >= f.weights[0] && w <= f.weights.at(-1)!), `${family} ${w}`).toBe(true);
      expect(own.some((f) => f.italic), `${family} italics`).toBe(data.italic);
    }
    const files = fs.readdirSync(folder);
    for (const { file } of faces) expect(files).toContain(file);
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const licences = files.filter((f) => f.endsWith(".txt")).map(plain);
    const listed = fs.readFileSync(new URL("../../../docs/ASSETS.md", folder), "utf8");
    for (const family of bundled.keys()) {
      expect(licences.some((l) => l.startsWith(plain(family))), `${family} licence`).toBe(true);
      expect(listed, family).toContain(`| ${family} |`);
    }
    expect(files.reduce((sum, f) => sum + fs.statSync(new URL(f, folder)).size, 0)).toBeLessThan(45e6);
  });
});
