import type { CatalogExtras, CatalogItem } from "./types.js";

export interface EffectParamDef {
  name: string;
  type: "number" | "boolean" | "color";
  min?: number;
  max?: number;
  default: number | boolean | string;
}

const P = (name: string, min: number, max: number, def: number): EffectParamDef => ({ name, type: "number", min, max, default: def });

const EFFECTS: [string, string, string, EffectParamDef[], CatalogExtras?][] = [
  ["blur", "Blur", "blur", [P("radius", 0, 100, 20)]],
  ["motion_blur", "Motion Blur", "blur", [P("angle", 0, 360, 0), P("amount", 0, 100, 30)]],
  ["zoom_blur", "Zoom Blur", "blur", [P("amount", 0, 100, 30)]],
  ["tilt_shift", "Tilt Shift", "blur", [P("focus", 0, 1, 0.5), P("width", 0, 1, 0.3)]],
  ["vignette", "Vignette", "light", [P("amount", 0, 100, 40), P("softness", 0, 100, 60)]],
  ["glow", "Glow", "light", [P("threshold", 0, 100, 70), P("radius", 0, 100, 30)]],
  ["light_leak", "Light Leak", "light", [P("hue", 0, 360, 30), P("speed", 0, 10, 1)]],
  ["flash", "Flash", "light", [P("frequency", 0, 20, 2)], { aliases: ["Flash pulse"] }],
  ["film_grain", "Film Grain", "texture", [P("amount", 0, 100, 25), P("size", 0, 10, 1.5)]],
  ["vhs", "VHS", "retro", [P("tracking", 0, 100, 30), P("noise", 0, 100, 20)]],
  ["chromatic_aberration", "RGB Split", "glitch", [P("amount", 0, 100, 20), P("angle", 0, 360, 0)]],
  ["glitch", "Glitch", "glitch", [P("amount", 0, 100, 40), P("speed", 0, 10, 3)]],
  ["pixelate", "Pixelate", "stylize", [P("size", 1, 200, 20)], { aliases: ["Pixelation"], tags: ["mosaic"] }],
  ["posterize", "Posterize", "stylize", [P("levels", 2, 32, 6)]],
  ["halftone", "Halftone", "stylize", [P("dotSize", 1, 50, 8)]],
  ["mirror", "Mirror", "distort", [{ name: "axis", type: "number", min: 0, max: 1, default: 0 }]],
  ["kaleidoscope", "Kaleidoscope", "distort", [P("segments", 2, 16, 6)]],
  ["fisheye", "Fisheye", "distort", [P("amount", 0, 100, 40)]],
  ["shake", "Camera Shake", "motion", [P("amount", 0, 100, 30), P("frequency", 0, 30, 8)]],
  ["zoom_pulse", "Zoom Pulse", "motion", [P("amount", 0, 100, 15), P("frequency", 0, 10, 2)]],
  ["sharpen", "Sharpen", "detail", [P("amount", 0, 100, 40)]],
  ["denoise", "Denoise", "detail", [P("amount", 0, 100, 40)]],
  ["chroma_key", "Green Screen", "key", [{ name: "keyColor", type: "color", default: "#00B140" }, P("similarity", 0, 100, 40), P("smoothness", 0, 100, 10), P("spill", 0, 100, 50)], { tags: ["chroma key"] }],
  ["outline", "Subject Outline", "subject", [{ name: "color", type: "color", default: "#FFFFFF" }, P("width", 0, 50, 8)]],
  ["subject_glow", "Subject Glow", "subject", [{ name: "color", type: "color", default: "#FFFFFF" }, P("radius", 0, 100, 30)], { aliases: ["Outer Glow"] }],
  ["background_blur", "Background Blur", "subject", [P("radius", 0, 100, 40)]],
];

export const EFFECTS_CATALOG: CatalogItem<{ params: EffectParamDef[]; requiresSubjectMask: boolean }>[] = EFFECTS.map(([id, name, category, params, extras]) => ({
  id,
  name,
  category,
  ...extras,
  ...(category === "subject" ? { needs: ["subjectMask" as const] } : {}),
  data: { params, requiresSubjectMask: category === "subject" },
}));
