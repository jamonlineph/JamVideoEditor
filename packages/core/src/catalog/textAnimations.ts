import type { CatalogExtras, CatalogItem, EffectParamDef } from "./types.js";

type Slot = "in" | "out" | "loop";
const COLOR: EffectParamDef = { name: "color", type: "color", default: "" };
const ANGLE: EffectParamDef = { name: "angle", type: "number", min: -180, max: 180, default: 90 };
const CURSOR: EffectParamDef = { name: "cursor", type: "boolean", default: false };
const GROUPS: Record<Slot, string> = { in: "In", out: "Out", loop: "Emphasis" };
const WORDS = "Word by Word";

/** [id, name, slot, usual seconds, extras]. Drawn by render/scene.ts, textBlocks.ts, textMotion.ts and wordFocus.ts. */
const ANIMS: [string, string, Slot, number, CatalogExtras?][] = [
  ["fade_in", "Fade In", "in", 0.4],
  ["slide_up", "Slide Up", "in", 0.4],
  ["slide_down", "Slide Down", "in", 0.4],
  ["slide_left", "Slide Left", "in", 0.4],
  ["slide_right", "Slide Right", "in", 0.4],
  ["zoom_in", "Zoom In", "in", 0.4],
  ["pop_in", "Pop In", "in", 0.4, { aliases: ["Pop"] }],
  ["typewriter", "Typewriter", "in", 0.4, { settings: [CURSOR] }],
  ["blur_in", "Blur In", "in", 0.4],
  ["scale_in", "Scale In", "in", 0.4],
  ["stamp", "Stamp", "in", 0.5],
  ["zoom_bounce", "Zoom Bounce", "in", 0.5],
  ["bounce_in", "Bounce In", "in", 0.8],
  ["reveal", "Reveal", "in", 0.6],
  ["landing", "Landing", "in", 0.7],
  ["snap", "Snap", "in", 0.3],
  ["jump_up", "Jump Up", "in", 1],
  ["word_by_word", "Word by Word", "in", 0.4, { group: WORDS }],
  ["karaoke", "Karaoke", "in", 2, { group: WORDS, settings: [COLOR] }],
  ["word_highlight", "Word Highlight", "in", 2, { group: WORDS, settings: [COLOR] }],
  ["highlight_box", "Highlight Box", "in", 2, { group: WORDS, settings: [COLOR] }],
  ["step_by_step", "Step by Step", "in", 1.5, { group: WORDS }],
  ["speedy", "Speedy", "in", 1.2, { group: WORDS }],
  ["headline", "Headline", "in", 1.2, { group: WORDS }],
  ["fade_out", "Fade Out", "out", 0.4],
  ["slide_out_up", "Slide Out Up", "out", 0.4],
  ["slide_out_down", "Slide Out Down", "out", 0.4],
  ["zoom_out", "Zoom Out", "out", 0.4],
  ["pop_out", "Pop Out", "out", 0.4],
  ["blur_out", "Blur Out", "out", 0.4],
  ["bounce_out", "Bounce Out", "out", 0.8],
  ["flicker_out", "Flicker Out", "out", 0.6],
  ["slide_out", "Slide Out", "out", 0.5, { settings: [ANGLE] }],
  ["slide_away", "Slide Away", "out", 0.9, { settings: [{ ...ANGLE, default: 0 }] }],
  ["vanish", "Vanish", "out", 0.2],
  ["fall_apart", "Fall Apart", "out", 1],
  ["wave_out", "Wave Out", "out", 0.9],
  ["shrink", "Shrink", "out", 0.4],
  ["pulse", "Pulse", "loop", 1],
  ["wiggle", "Wiggle", "loop", 1],
  ["float", "Float", "loop", 1, { aliases: ["Hover"] }],
  ["flicker", "Flicker", "loop", 1],
  ["shake", "Shake", "loop", 1],
  ["glow_pulse", "Glow Pulse", "loop", 1],
  ["loud", "Loud", "loop", 0.6, { settings: [COLOR] }],
  ["emphasize", "Emphasize", "loop", 2.4, { settings: [COLOR] }],
  ["twitchy", "Twitchy", "loop", 1],
  ["seesaw", "Seesaw", "loop", 1.6],
  ["wave", "Wave", "loop", 1.2],
  ["glitchy", "Glitchy", "loop", 1],
  ["boil", "Boil", "loop", 1, { tags: ["doodle", "hand-drawn"] }],
  ["heat", "Heat Wobble", "loop", 1.2],
  ["dance", "Dance", "loop", 1.4],
  ["shine", "Shine", "loop", 3, { tags: ["gold", "sweep"] }],
  ["twinkle", "Twinkle", "loop", 1.8, { tags: ["stars"] }],
  ["neon_flicker", "Neon Flicker", "loop", 2.5, { tags: ["tube", "screen"] }],
  ["slow_push", "Slow Push", "loop", 3, { tags: ["cinematic"] }],
];

export const TEXT_ANIMATIONS: CatalogItem<{ slot: Slot; defaultDurationSeconds: number }>[] = ANIMS.map(([id, name, slot, seconds, extras]) => ({
  id,
  name,
  category: slot,
  group: GROUPS[slot],
  ...extras,
  data: { slot, defaultDurationSeconds: seconds },
}));
