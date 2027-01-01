import type { ColorGrade } from "../schema.js";
import type { CatalogItem } from "./types.js";

type G = Partial<ColorGrade>;

const ADJUST: [string, string, G][] = [
  ["auto", "Auto", { exposure: 5, contrast: 8, shadows: 10, highlights: -8, vibrance: 8 }],
  ["brighten", "Brighten", { exposure: 15, shadows: 15 }],
  ["darken", "Darken", { exposure: -15, highlights: -10 }],
  ["more_contrast", "More Contrast", { contrast: 25, blacks: -10, whites: 10 }],
  ["less_contrast", "Less Contrast", { contrast: -25, fade: 10 }],
  ["recover_highlights", "Recover Highlights", { highlights: -40, whites: -15 }],
  ["lift_shadows", "Lift Shadows", { shadows: 40, blacks: 10 }],
  ["warm_up", "Warm Up", { temperature: 20 }],
  ["cool_down", "Cool Down", { temperature: -20 }],
  ["desaturate", "Desaturate", { saturation: -40 }],
  ["boost_color", "Boost Color", { vibrance: 30, saturation: 10 }],
  ["sharpen", "Sharpen", { clarity: 30 }],
];

export const ADJUST_PRESETS: CatalogItem<{ grade: G }>[] = ADJUST.map(([id, name, grade]) => ({ id, name, category: "adjust", data: { grade } }));
