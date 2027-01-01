import type { ColorGrade } from "../schema.js";
import type { CatalogExtras, CatalogItem } from "./types.js";

type G = Partial<ColorGrade>;

/** Original filter looks, expressed as grade offsets (applied at the filter's intensity). */
const FILTERS: [string, string, string, G, CatalogExtras?][] = [
  ["vivid", "Vivid", "color", { saturation: 25, vibrance: 20, contrast: 10 }, { aliases: ["Vibrant"] }],
  ["warm", "Warm", "color", { temperature: 30, tint: 5, vibrance: 10 }],
  ["cool", "Cool", "color", { temperature: -30, tint: -5 }],
  ["golden_hour", "Golden Hour", "color", { temperature: 40, highlights: -10, shadows: 10, saturation: 10 }],
  ["teal_orange", "Teal & Orange", "cinematic", { temperature: 10, contrast: 15, saturation: 10, shadows: -5 }],
  ["moody", "Moody", "cinematic", { exposure: -10, contrast: 20, saturation: -20, blacks: -15 }],
  ["film_fade", "Film Fade", "cinematic", { fade: 30, contrast: -10, saturation: -10 }, { aliases: ["Fade"] }],
  ["noir", "Noir", "mono", { saturation: -100, contrast: 30, clarity: 15 }, { aliases: ["Ink"], tags: ["black and white"] }],
  ["silver", "Silver", "mono", { saturation: -100, contrast: 10, fade: 15 }, { tags: ["black and white"] }],
  ["sepia", "Sepia", "mono", { saturation: -70, temperature: 45, fade: 10 }],
  ["bright_airy", "Bright & Airy", "light", { exposure: 15, highlights: -15, shadows: 25, saturation: -5 }],
  ["pastel", "Pastel", "light", { saturation: -25, fade: 20, brightness: 10 }],
  ["punchy", "Punchy", "color", { contrast: 30, clarity: 20, vibrance: 15 }],
  ["matte", "Matte", "cinematic", { fade: 25, blacks: 15, contrast: -5 }],
  ["crisp", "Crisp", "detail", { clarity: 35, contrast: 10, whites: 10 }],
  ["sunset", "Sunset", "color", { temperature: 35, tint: 15, saturation: 15 }],
  ["forest", "Forest", "color", { temperature: -10, tint: -20, saturation: 10 }],
  ["night", "Night", "cinematic", { temperature: -35, exposure: -15, contrast: 15 }],
  ["vintage", "Vintage", "retro", { fade: 20, temperature: 20, saturation: -15, contrast: -10 }],
  ["polaroid", "Instant", "retro", { fade: 15, temperature: 15, tint: 10, highlights: -10 }],
  ["vibrant_food", "Food", "subject", { saturation: 20, temperature: 15, clarity: 10 }],
  ["portrait_soft", "Soft Portrait", "subject", { clarity: -20, highlights: -10, temperature: 8 }],
  ["urban", "Urban", "cinematic", { saturation: -30, contrast: 25, clarity: 20 }],
  ["dream", "Dream", "light", { clarity: -30, exposure: 10, fade: 10 }],
];

export const FILTERS_CATALOG: CatalogItem<{ grade: G }>[] = [
  { id: "none", name: "None", category: "basic", data: { grade: {} } },
  ...FILTERS.map(([id, name, category, grade, extras]) => ({ id, name, category, ...extras, data: { grade } })),
];
