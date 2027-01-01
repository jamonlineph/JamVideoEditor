import type { CatalogItem } from "./types.js";

export const BEAT_DENSITIES: CatalogItem<{ beatsPerBar: number }>[] = [
  ["off", 0],
  ["lowest", 0.25],
  ["low", 0.5],
  ["medium", 1],
  ["high", 2],
  ["extreme", 4],
].map(([id, beatsPerBar]) => ({ id: id as string, name: String(id).charAt(0).toUpperCase() + String(id).slice(1), category: "beats", data: { beatsPerBar: beatsPerBar as number } }));
