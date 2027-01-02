import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_KINDS, listCatalog, matchesSearch, type CatalogItem, type CatalogKind } from "../src/index.js";

const items = (kind: CatalogKind) => CATALOG[kind].items as CatalogItem<unknown>[];

describe("catalog", () => {
  // Saved projects store catalog ids, so an item that shipped must keep its id, name and look.
  // Add new items freely; never edit fixtures-data/catalog.json to make this pass.
  it("keeps every item that existed when the catalog was split up", () => {
    const saved = JSON.parse(fs.readFileSync(new URL("./fixtures-data/catalog.json", import.meta.url), "utf8")) as Record<CatalogKind, CatalogItem<unknown>[]>;
    for (const [kind, before] of Object.entries(saved) as [CatalogKind, CatalogItem<unknown>[]][]) {
      const now = new Map(items(kind).map((i) => [i.id, i]));
      for (const old of before) {
        const item = now.get(old.id);
        expect(item, `${kind} "${old.id}" was removed or renamed`).toBeDefined();
        const { id, name, category, description, data } = item!;
        expect({ id, name, category, ...(description && { description }), data }, `${kind} "${old.id}" changed`).toEqual(old);
      }
    }
  });

  it("has no two items with the same id", () => {
    for (const kind of CATALOG_KINDS) expect(new Set(items(kind).map((i) => i.id)).size, kind).toBe(items(kind).length);
  });

  it("finds items by other names, search words and group", () => {
    expect(listCatalog("transitions", { query: "Circle out" }).items.map((i) => i.id)).toEqual(["circle_reveal"]);
    expect(listCatalog("filters", { query: "black and white" }).items.map((i) => i.id)).toEqual(["graphite", "greyscale", "classic", "tokyo", "noir", "silver"]);
    const item = { id: "a", name: "B", category: "c", group: "Zoom", aliases: ["Push in"], tags: ["hype"], data: {} };
    for (const q of ["zoom", "PUSH", "hype"]) expect(matchesSearch(item, q), q).toBe(true);
    expect(matchesSearch(item, "push in hype")).toBe(false);
    expect(listCatalog("effects", { query: "outline" }).items[0]).toMatchObject({ id: "outline", needs: ["subjectMask"] });
  });

  it("finds every item the Edits checklist marks Have by its Edits name", () => {
    const kinds: Record<string, CatalogKind> = {
      "Caption styles": "captionStyles", "Text presets": "textPresets", "Text animations": "textAnimations", "Video effects": "effects",
      "Cutout effects": "effects", Transitions: "transitions", Filters: "filters",
    };
    const doc = fs.readFileSync(new URL("../../../docs/EDITS-PARITY-CATALOG.md", import.meta.url), "utf8");
    let kind: CatalogKind | undefined;
    let checked = 0;
    for (const line of doc.split("\n")) {
      if (line.startsWith("## ")) kind = kinds[line.slice(3).trim()];
      const row = /^\| ([^|]+) \| (?:Have|Done) \| `(\w+)` \|/.exec(line);
      if (!row || !kind) continue;
      checked++;
      expect(listCatalog(kind, { query: row[1].trim() }).items.map((i) => i.id), `${kind}: ${row[1]}`).toContain(row[2]);
    }
    expect(checked).toBeGreaterThanOrEqual(33);
  });
});
