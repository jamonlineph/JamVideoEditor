import type { CatalogExtras, CatalogItem } from "./types.js";

const ANIMS: [string, string, "in" | "out" | "loop", CatalogExtras?][] = [
  ["fade_in", "Fade In", "in"],
  ["slide_up", "Slide Up", "in"],
  ["slide_down", "Slide Down", "in"],
  ["slide_left", "Slide Left", "in"],
  ["slide_right", "Slide Right", "in"],
  ["zoom_in", "Zoom In", "in"],
  ["pop_in", "Pop In", "in", { aliases: ["Pop"] }],
  ["typewriter", "Typewriter", "in"],
  ["blur_in", "Blur In", "in"],
  ["word_by_word", "Word by Word", "in"],
  ["fade_out", "Fade Out", "out"],
  ["slide_out_up", "Slide Out Up", "out"],
  ["slide_out_down", "Slide Out Down", "out"],
  ["zoom_out", "Zoom Out", "out"],
  ["pop_out", "Pop Out", "out"],
  ["blur_out", "Blur Out", "out"],
  ["pulse", "Pulse", "loop"],
  ["wiggle", "Wiggle", "loop"],
  ["float", "Float", "loop", { aliases: ["Hover"] }],
  ["flicker", "Flicker", "loop"],
  ["shake", "Shake", "loop"],
  ["glow_pulse", "Glow Pulse", "loop"],
];

export const TEXT_ANIMATIONS: CatalogItem<{ slot: "in" | "out" | "loop"; defaultDurationSeconds: number }>[] = ANIMS.map(([id, name, slot, extras]) => ({
  id,
  name,
  category: slot,
  ...extras,
  data: { slot, defaultDurationSeconds: slot === "loop" ? 1 : 0.4 },
}));
