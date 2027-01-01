import type { CatalogItem } from "./types.js";

export const SHAPES_CATALOG: CatalogItem<{ shape: string; defaultSize: { widthNorm: number; heightNorm: number } }>[] = [
  { id: "rectangle", name: "Rectangle", category: "basic", data: { shape: "rectangle", defaultSize: { widthNorm: 0.6, heightNorm: 0.2 } } },
  { id: "ellipse", name: "Ellipse", category: "basic", data: { shape: "ellipse", defaultSize: { widthNorm: 0.4, heightNorm: 0.225 } } },
  { id: "line", name: "Line", category: "basic", data: { shape: "line", defaultSize: { widthNorm: 0.6, heightNorm: 0.005 } } },
  { id: "scrim", name: "Gradient Scrim", category: "scrim", description: "Full-width gradient for text legibility", data: { shape: "scrim", defaultSize: { widthNorm: 1, heightNorm: 0.4 } } },
];
