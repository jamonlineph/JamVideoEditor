import { EditError } from "../errors.js";
import { SPEED_CURVE_PRESETS } from "../speed.js";
import { ADJUST_PRESETS } from "./adjust.js";
import { BEAT_DENSITIES } from "./beats.js";
import { CAPTION_STYLES } from "./captionStyles.js";
import { EFFECTS_CATALOG } from "./effects.js";
import { FILTERS_CATALOG } from "./filters.js";
import { FONTS } from "./fonts.js";
import { BLEND_MODES, MASK_TYPES_CATALOG, SPLIT_SCREEN_LAYOUTS } from "./layout.js";
import { LUTS_CATALOG } from "./luts.js";
import { TOOL_PANELS } from "./panels.js";
import { SHAPES_CATALOG } from "./shapes.js";
import { STICKERS_CATALOG } from "./stickers.js";
import { TEXT_ANIMATIONS } from "./textAnimations.js";
import { TEXT_PRESETS } from "./textPresets.js";
import { TRANSITIONS_CATALOG } from "./transitions.js";
import type { CatalogItem } from "./types.js";

export * from "./types.js";
export * from "./adjust.js";
export * from "./beats.js";
export * from "./captionStyles.js";
export * from "./effects.js";
export * from "./filters.js";
export * from "./fonts.js";
export * from "./layout.js";
export * from "./luts.js";
export * from "./panels.js";
export * from "./shapes.js";
export * from "./stickers.js";
export * from "./textAnimations.js";
export * from "./textPresets.js";
export * from "./transitions.js";

const SPEED_PRESETS_CATALOG: CatalogItem<{ points: { position: number; rate: number }[] }>[] = Object.entries(SPEED_CURVE_PRESETS).map(([id, p]) => ({
  id,
  name: p.name,
  category: "speed",
  description: p.description,
  data: { points: p.points },
}));

export const CATALOG = {
  textPresets: { description: "Text style presets (applyTextPreset)", items: TEXT_PRESETS },
  captionStyles: { description: "Animated caption styles (setCaptionStyle)", items: CAPTION_STYLES },
  textAnimations: { description: "Text in/out/loop animations (setTextAnimation)", items: TEXT_ANIMATIONS },
  fonts: { description: "Bundled and system font families (setTextFont)", items: FONTS },
  filters: { description: "Color filter looks (applyFilter)", items: FILTERS_CATALOG },
  adjustPresets: { description: "One-tap adjust presets (setColorGrade preset)", items: ADJUST_PRESETS },
  luts: { description: "Camera log to Rec.709 LUTs (applyLUT)", items: LUTS_CATALOG },
  effects: { description: "Video effects (applyEffect)", items: EFFECTS_CATALOG },
  transitions: { description: "Main-track transitions (addTransition)", items: TRANSITIONS_CATALOG },
  stickers: { description: "Vector stickers (addSticker)", items: STICKERS_CATALOG },
  shapes: { description: "Shapes and scrims (addShape)", items: SHAPES_CATALOG },
  maskTypes: { description: "Parametric mask types (setMask)", items: MASK_TYPES_CATALOG },
  splitScreenLayouts: { description: "Split screen layouts (splitScreen)", items: SPLIT_SCREEN_LAYOUTS },
  speedPresets: { description: "Speed ramp presets (setSpeedCurve)", items: SPEED_PRESETS_CATALOG },
  beatDensities: { description: "Beat marker densities (setBeatDensity)", items: BEAT_DENSITIES },
  blendModes: { description: "Layer blend modes", items: BLEND_MODES },
  toolPanels: { description: "Inspector tool panels (tools / selectTool)", items: TOOL_PANELS },
} as const;

export type CatalogKind = keyof typeof CATALOG;
export const CATALOG_KINDS = Object.keys(CATALOG) as CatalogKind[];

export function listCatalogKinds() {
  return CATALOG_KINDS.map((kind) => ({
    kind,
    description: CATALOG[kind].description,
    count: CATALOG[kind].items.length,
    categories: [...new Set((CATALOG[kind].items as CatalogItem<unknown>[]).map((i) => i.category))],
  }));
}

export function requireCatalogKind(kind: string): CatalogKind {
  if (!(CATALOG_KINDS as string[]).includes(kind)) throw new EditError("INVALID_ARGUMENT", `Unknown catalog kind "${kind}"`, { kinds: CATALOG_KINDS });
  return kind as CatalogKind;
}

export function findCatalogItem(kind: CatalogKind, id: string): CatalogItem<unknown> | undefined {
  return (CATALOG[kind].items as CatalogItem<unknown>[]).find((i) => i.id === id);
}

export function getCatalogItem(kind: CatalogKind, id: string): CatalogItem<unknown> {
  const item = findCatalogItem(kind, id);
  if (!item) {
    const ids = (CATALOG[kind].items as CatalogItem<unknown>[]).map((i) => i.id);
    throw new EditError("CATALOG_ITEM_NOT_FOUND", `No ${kind} item "${id}"`, { kind, available: ids.slice(0, 60) });
  }
  return item;
}

/** Validates an id against a catalog kind (throws CATALOG_ITEM_NOT_FOUND). */
export function assertCatalogId(kind: CatalogKind, id: string) {
  getCatalogItem(kind, id);
}

/** Whether an item's id, names, category, group, description or search words contain `query`. */
export function matchesSearch(item: CatalogItem<unknown>, query: string): boolean {
  // One per line, so a query never matches across two of them.
  const text = [item.id, item.name, item.category, item.group, item.description, ...(item.aliases ?? []), ...(item.tags ?? [])].join("\n");
  return text.toLowerCase().includes(query.toLowerCase());
}

/** What a list shows of an item: everything but its data. */
function summary({ id, name, category, description, group, aliases, tags, needs, settings }: CatalogItem<unknown>) {
  return { id, name, category, ...(description && { description }), ...(group && { group }), ...(aliases && { aliases }), ...(tags && { tags }), ...(needs && { needs }), ...(settings && { settings }) };
}

export function listCatalog(kind: CatalogKind, opts: { query?: string; category?: string; offset?: number; limit?: number; includeData?: boolean } = {}) {
  const q = opts.query?.trim();
  let items = (CATALOG[kind].items as CatalogItem<unknown>[]).filter((i) => {
    if (opts.category && i.category !== opts.category && i.group !== opts.category) return false;
    return !q || matchesSearch(i, q);
  });
  const total = items.length;
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 100;
  items = items.slice(offset, offset + limit);
  return {
    kind,
    total,
    offset,
    nextOffset: offset + items.length < total ? offset + items.length : null,
    items: items.map((i) => (opts.includeData ? i : summary(i))),
  };
}
