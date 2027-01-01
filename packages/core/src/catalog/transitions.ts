import type { CatalogExtras, CatalogItem } from "./types.js";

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
  ...TRANSITIONS.map(([id, name, category, extras]) => ({ id, name, category, ...extras, data: { defaultDurationSeconds: category === "motion" || id === "flash" ? 0.3 : 0.5 } })),
];
