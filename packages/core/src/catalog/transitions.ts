import type { EffectEasing } from "../schema.js";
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
  smooth_slide_up: [angle(270), P("blur", 0, 100, 30)],
  smooth_slide_down: [angle(90), P("blur", 0, 100, 30)],
  smooth_slide_left: [angle(180), P("blur", 0, 100, 30)],
  smooth_slide_right: [angle(0), P("blur", 0, 100, 30)],
  slide_bounce: [angle(180), P("blur", 0, 100, 30)],
  pan_left: [angle(180), P("blur", 0, 100, 100)],
  pan_right: [angle(0), P("blur", 0, 100, 100)],
  pan_up: [angle(270), P("blur", 0, 100, 100)],
  pan_down: [angle(90), P("blur", 0, 100, 100)],
  zoom_bounce: [P("amount", 0, 300, 120), P("blur", 0, 100, 50)],
  in_and_out: [P("amount", 0, 300, 150), P("blur", 0, 100, 50)],
  zoom_shake: [P("amount", 0, 300, 120), P("blur", 0, 100, 50), P("shake", 0, 100, 50)],
  zoom_ripple: [P("amount", 0, 300, 120), P("blur", 0, 100, 30), P("ripple", 0, 100, 50)],
  spin: [P("turns", -3, 3, 1), P("amount", 0, 300, 140)],
};

/** How the newer transitions move unless another easing is chosen. The rest use a plain ease in and out. */
const EASING: Record<string, EffectEasing> = {
  smooth_slide_up: "easeInOut",
  smooth_slide_down: "easeInOut",
  smooth_slide_left: "easeInOut",
  smooth_slide_right: "easeInOut",
  slide_bounce: "overshoot",
  pan_left: "easeInOut",
  pan_right: "easeInOut",
  pan_up: "easeInOut",
  pan_down: "easeInOut",
  // For zooms through the cut: how the next clip settles.
  zoom_bounce: "spring",
  in_and_out: "easeOut",
  zoom_shake: "easeOut",
  zoom_ripple: "easeOut",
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
  ["zoom_bounce", "Zoom Bounce", "zoom", { tags: ["punch", "elastic"] }],
  ["in_and_out", "In and Out", "zoom", { tags: ["punch"] }],
  ["zoom_shake", "Zoom Shake", "zoom", { tags: ["punch", "hype"] }],
  ["zoom_ripple", "Zoom Ripple", "zoom", { tags: ["water", "wave"] }],
  ["smooth_slide_up", "Smooth Slide Up", "slide", { aliases: ["Slide up"], tags: ["push"] }],
  ["smooth_slide_down", "Smooth Slide Down", "slide", { aliases: ["Slide down"], tags: ["push"] }],
  ["smooth_slide_left", "Smooth Slide Left", "slide", { aliases: ["Slide left"], tags: ["push"] }],
  ["smooth_slide_right", "Smooth Slide Right", "slide", { aliases: ["Slide right"], tags: ["push"] }],
  ["slide_bounce", "Slide Bounce", "slide", { tags: ["push", "elastic"] }],
  ["pan_left", "Pan Left", "slide", { tags: ["whip", "swipe"] }],
  ["pan_right", "Pan Right", "slide", { tags: ["whip", "swipe"] }],
  ["pan_up", "Pan Up", "slide", { tags: ["whip", "tilt"] }],
  ["pan_down", "Pan Down", "slide", { tags: ["whip", "tilt"] }],
];

export const TRANSITIONS_CATALOG: CatalogItem<{ defaultDurationSeconds: number; easing?: EffectEasing }>[] = [
  { id: "none", name: "None", category: "basic", data: { defaultDurationSeconds: 0 } },
  ...TRANSITIONS.map(([id, name, category, extras]) => ({ id, name, category, ...extras, ...(SETTINGS[id] && { settings: SETTINGS[id] }), data: { defaultDurationSeconds: category === "motion" || id === "flash" ? 0.3 : 0.5, ...(EASING[id] && { easing: EASING[id] }) } })),
];
