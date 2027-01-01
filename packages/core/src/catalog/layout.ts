import type { CatalogItem } from "./types.js";

export const MASK_TYPES_CATALOG: CatalogItem<{ type: string }>[] = [
  { id: "none", name: "None", category: "mask", data: { type: "none" } },
  { id: "rectangle", name: "Rectangle", category: "mask", data: { type: "rectangle" } },
  { id: "ellipse", name: "Circle / Ellipse", category: "mask", data: { type: "ellipse" } },
  { id: "line", name: "Split (Line)", category: "mask", data: { type: "line" } },
  { id: "shutter", name: "Shutter", category: "mask", data: { type: "shutter" } },
];

export const SPLIT_SCREEN_LAYOUTS: CatalogItem<{ panels: number; direction: "vertical" }>[] = [
  { id: "stack2", name: "Stack (2 panels)", category: "layout", data: { panels: 2, direction: "vertical" } },
];

export const BLEND_MODES: CatalogItem<{ mode: string }>[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "colorDodge",
  "colorBurn",
  "softLight",
  "hardLight",
  "difference",
  "add",
].map((m) => ({ id: m, name: m.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), category: "blend", data: { mode: m } }));
