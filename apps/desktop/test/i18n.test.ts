import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { es } from "../src/ui/locales/es.js";
import { ACTION_GROUPS } from "../src/ui/shortcuts.js";

// Every English string the UI passes to t() as a literal needs a Spanish entry, with the same
// {placeholders}; entries nothing uses any more are flagged too, so the catalog stays in step.
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/ui");
const sources = (fs.readdirSync(dir, { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("locales"))
  .map((f) => fs.readFileSync(path.join(dir, f), "utf8"));
const literal = /\bt\("((?:[^"\\]|\\.)*)"/g;
const used = new Set(sources.flatMap((s) => [...s.matchAll(literal)].map((m) => JSON.parse(`"${m[1]}"`) as string)));
// Labels kept in tables and translated where they are shown: Home's sections and filters, the
// library tabs (DOCK_LABEL) and the keyboard shortcut names.
for (const label of ["Projects", "Inbox", "Settings", "All projects", "Pinned", "Favorites", "Layout", "Color", "Animate"]) used.add(label);
const dock = /DOCK_LABEL[^=]*=\s*\{([^}]*)\}/.exec(sources.find((s) => s.includes("export const DOCK_LABEL"))!)![1];
for (const m of dock.matchAll(/:\s*"([^"]+)"/g)) used.add(m[1]);
for (const group of ACTION_GROUPS) {
  used.add(group.title);
  for (const [, label] of group.actions) used.add(label);
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("UI translations", () => {
  it("has Spanish for every UI string", () => {
    expect(used.size).toBeGreaterThan(300);
    expect([...used].filter((k) => !(k in es))).toEqual([]);
  });

  it("has no Spanish entries the UI no longer uses", () => {
    expect(Object.keys(es).filter((k) => !used.has(k))).toEqual([]);
  });

  it("keeps placeholders and translates text", () => {
    for (const [k, v] of Object.entries(es)) {
      expect(placeholders(v), k).toEqual(placeholders(k));
      expect(v.trim(), k).not.toBe("");
    }
    const same = Object.entries(es).filter(([k, v]) => k === v && /[a-z]{4}/.test(k));
    expect(same.length).toBeLessThan(15);
  });

  it("falls back to English and fills placeholders", async () => {
    const { setLanguage, t } = await import("../src/ui/i18n.js");
    setLanguage("es", false);
    expect(t("Undo")).toBe("Deshacer");
    expect(t("Not in the catalog {n}", { n: 3 })).toBe("Not in the catalog 3");
    setLanguage("en", false);
    expect(t("Undo")).toBe("Undo");
  });
});
