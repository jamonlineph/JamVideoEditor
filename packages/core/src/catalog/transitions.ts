import type { CatalogExtras, CatalogItem, EffectParamDef } from "./types.js";

const P = (name: string, min: number, max: number, def: number): EffectParamDef => ({ name, type: "number", min, max, default: def });
/** Direction of travel in degrees: 0 right, 90 down, 180 left, 270 up. */
const angle = (def: number) => P("angle", 0, 360, def);

/** What each transition lets you adjust. The defaults are the look it always had. */
const SETTINGS: Record<string, EffectParamDef[]> = {
  slide_left: [angle(180)],
  slide_right: [angle(0)],
  slide_up: [angle(270)],
  slide_down: [angle(90)],
  push_left: [angle(180)],
  push_up: [angle(270)],
  whip_pan: [angle(180), P("blur", 0, 100, 50)],
  wipe_left: [angle(180), P("softness", 0, 100, 4)],
  circle_reveal: [P("softness", 0, 100, 1)],
  zoom_in: [P("amount", 0, 300, 100)],
  zoom_out: [P("amount", 0, 300, 100)],
  spin: [P("turns", -3, 3, 1), P("amount", 0, 300, 140)],
};

const TRANSITIONS: [string, string, string, CatalogExtras?][] = [
  ["dissolve", "Dissolve", "basic"],
  ["fade_black", "Fade Through Black", "basic", { aliases: ["Fade"] }],
  ["fade_white", "Fade Through White", "basic"],
  ["slide_left", "Slide Left", "slide"],
  ["slide_right", "Slide Right", "slide"],
  ["slide_up", "Slide Up", "slide"],
  ["slide_down", "Slide Down", "slide"],
  ["push_left", "Push Left", "slide"],
  ["push_up", "Push Up", "slide"],
  ["zoom_in", "Zoom In", "zoom", { aliases: ["Zoom"] }],
  ["zoom_out", "Zoom Out", "zoom"],
  ["whip_pan", "Whip Pan", "motion", { aliases: ["Quick pan"] }],
  ["spin", "Spin", "motion"],
  ["blur_dissolve", "Blur Dissolve", "blur", { aliases: ["Blur"] }],
  ["flash", "Flash", "light"],
  ["glitch", "Glitch", "glitch"],
  ["wipe_left", "Wipe Left", "wipe"],
  ["circle_reveal", "Circle Reveal", "wipe", { aliases: ["Circle out"], tags: ["iris"] }],
];

export const TRANSITIONS_CATALOG: CatalogItem<{ defaultDurationSeconds: number }>[] = [
  { id: "none", name: "None", category: "basic", data: { defaultDurationSeconds: 0 } },
  ...TRANSITIONS.map(([id, name, category, extras]) => ({ id, name, category, ...extras, ...(SETTINGS[id] && { settings: SETTINGS[id] }), data: { defaultDurationSeconds: category === "motion" || id === "flash" ? 0.3 : 0.5 } })),
];
