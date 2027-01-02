import type { EffectRecipe, Envelope, RecipePass } from "./recipes.js";
import type { EffectInstance } from "../schema.js";

/**
 * Catalog effects drawn by a recipe instead of a shader of their own, by effect id.
 *
 * The passes a recipe can use besides the catalog effects (every number may be animated):
 * - `pass.transform`: x, y (fractions of the picture), scale, rotation (degrees), edge: what shows past the
 *   picture's edge ("clamp", "repeat", "mirror", "transparent")
 * - `pass.reveal`: progress (0 hidden .. 1 shown), shape ("line", "circle", "clock", "noise", "iris"), angle
 *   (degrees), softness (0..1)
 * - `pass.tile`: columns, rows, gap (fraction of a tile), mirror (0 or 1)
 * - `pass.overlay`: color, blend ("mix", "screen", "multiply", "add")
 * - `pass.rays`: color, x, y (where the light is), count, length (0..1), phase (turns the rays)
 * - `pass.echo`: lays the recipe's `frames` of the clip over the picture. blend ("mix" a trail of the
 *   picture, "lighten" only what is brighter), fade (0..1, how much weaker the furthest one is)
 * - `pass.particles`: color, density (cells across), size (0..1 of a cell), phase (drift), seed
 * - `pass.tone`: exposure (stops), contrast (-1..1), saturation (1 as it is), hue (degrees), lift (0..1, faded
 *   blacks), warmth (-1..1)
 * - `pass.spin_blur`: angle (degrees the picture turns while the shutter is open)
 * - `pass.scatter`: progress (0 whole .. 1 blown away), size (fraction of the short side), seed
 * - `pass.glitch`: strength (0..1), phase (another arrangement at every whole number)
 * - `pass.glints`: color, density (cells across), size (0..1), phase (rounds of twinkling), threshold (0 anywhere,
 *   above it only on parts at least that bright), seed
 * - `pass.flare`: color, x, y, size
 * - `pass.dust`: phase (other specks at every whole number), density (specks at a time)
 * - `pass.frame`: layout ("border", "blur", "tall", "short"), size (fraction left for the picture), radius, color
 * - `pass.film_gate`: phase (rolls the film by one hole at every whole number)
 * - `pass.grid`: columns, rows, gap, mirror, zoom (1 the whole grid .. 0 one cell fills the frame)
 * - `pass.strips`: count, gap: mirrored panels along the long side
 * - `pass.cards`: layout ("stack", "popups", "clones"), progress (0..1), color
 */
/** Eight moments, `step` seconds apart. */
const before = (step: number) => Array.from({ length: 8 }, (_, i) => -step * (i + 1));

const fixed = (target: Envelope["target"], value: number, scaleParam?: string, neutral?: number): Envelope => ({ target, mode: "through", from: value, to: value, ...(scaleParam && { scaleParam, neutral }) });
const move = (...envelopes: Envelope[]): RecipePass => ({ effect: "pass.transform", params: { edge: "mirror" }, envelopes });

/** Moves of the virtual camera. The picture is always enlarged far enough to hide its own edges. */
const CAMERA: Record<string, EffectRecipe> = {
  zoom: { passes: [move({ target: "param.scale", mode: "in", secondsParam: "length", from: 1, to: 1.35, easing: "linear", scaleParam: "zoom" })] },
  push_zoom: { passes: [move({ target: "param.scale", mode: "through", from: 1, to: 1.35, easing: "easeInOut", scaleParam: "zoom" })] },
  super_zoom: {
    passes: [
      ...[0, 0.4, 0.8].map((delay) => move({ target: "param.scale", mode: "in", delay, seconds: 0.14, from: 1, to: 1.28, easing: "overshoot", scaleParam: "zoom" })),
      // Every punch shakes the camera, and then it holds still.
      move(
        { target: "strength", mode: "in", seconds: 1.3, from: 1, to: 0, easing: "easeIn" },
        fixed("param.scale", 1.05),
        { target: "param.x", mode: "wander", seconds: 0.05, from: 0.025, to: -0.025 },
        { target: "param.y", mode: "wander", seconds: 0.05, from: 0.025, to: -0.025, offset: 31.7 },
      ),
    ],
  },
  zoom_bounce: { passes: [move({ target: "param.scale", mode: "in", secondsParam: "length", from: 1, to: 1.3, easing: "spring", scaleParam: "zoom" })] },
  cinema_zoom: {
    passes: [
      move({ target: "param.scale", mode: "through", from: 1, to: 1.14, scaleParam: "zoom" }),
      { effect: "vignette", params: { softness: 75 }, envelopes: [fixed("param.amount", 32)] },
    ],
  },
  handheld: { passes: [move(...sway())] },
  handheld_zoom: { passes: [move({ target: "param.scale", mode: "through", from: 1, to: 1.3, easing: "easeInOut", scaleParam: "zoom" }), move(...sway())] },
  camera_pan: {
    passes: [move(fixed("param.scale", 1.3), { target: "param.x", mode: "through", from: 0.145, to: -0.145, easing: "easeInOut", scaleParam: "travel", neutral: 0 })],
  },
  drift_up: { passes: [move(fixed("param.scale", 1.18), { target: "param.y", mode: "through", from: -0.088, to: 0.088, scaleParam: "travel", neutral: 0 })] },
  drift_down: { passes: [move(fixed("param.scale", 1.18), { target: "param.y", mode: "through", from: 0.088, to: -0.088, scaleParam: "travel", neutral: 0 })] },
};

/** A hand that never holds quite still: a slow drift with a small tremble on top of it, always along the same path. */
function sway(): Envelope[] {
  return [
    fixed("param.scale", 1.085, "sway", 1),
    { target: "param.x", mode: "wander", from: 0.032, to: -0.032, seconds: 0.9, scaleParam: "sway" },
    { target: "param.y", mode: "wander", from: 0.03, to: -0.03, seconds: 0.75, offset: 31.7, scaleParam: "sway" },
    { target: "param.rotation", mode: "wander", from: 0.9, to: -0.9, seconds: 1.1, offset: 57.3, scaleParam: "sway" },
  ];
}

type Edge = "in" | "out";
/** `gone`: the value where the clip is not there yet, or no longer. `there`: the value at rest. */
const edge = (mode: Edge, target: Envelope["target"], gone: number, there: number, easing: Envelope["easing"] = mode === "in" ? "easeOut" : "easeIn"): Envelope => ({
  target, mode, secondsParam: "length", from: mode === "in" ? gone : there, to: mode === "in" ? there : gone, easing,
});

/** Entrances, each with the exit that undoes it. */
const pair = (name: string, passes: (mode: Edge) => RecipePass[]) => Object.fromEntries((["in", "out"] as const).map((mode) => [`${name}_${mode}`, { passes: passes(mode) }]));

const EDGES: Record<string, EffectRecipe> = {
  ...pair("blur", (m) => [{ envelopes: [edge(m, "blur", 100, 0)] }, move(edge(m, "param.scale", 1.12, 1))]),
  ...pair("glitch", (m) => [
    { effect: "pass.glitch", neutral: { strength: 0 }, envelopes: [edge(m, "param.strength", 1, 0, "linear"), { target: "param.phase", mode: "run", from: 0, to: 1, seconds: 1 / 15 }] },
  ]),
  ...pair("soft_mask", (m) => [{ effect: "pass.reveal", params: { shape: "circle", softness: 0.55 }, neutral: { progress: 1 }, envelopes: [edge(m, "param.progress", 0, 1, "easeInOut")] }]),
  ...pair("pixel", (m) => [{ effect: "pixelate", neutral: { size: 1 }, envelopes: [edge(m, "param.size", 190, 1)] }]),
  ...pair("particles", (m) => [{ effect: "pass.scatter", params: { size: 0.022, seed: 3 }, neutral: { progress: 0 }, envelopes: [edge(m, "param.progress", 1, 0, "linear")] }]),
  ...pair("fade", (m) => [{ envelopes: [edge(m, "opacity", 0, 1, "linear")] }]),
  spin_in: {
    passes: [
      move(edge("in", "param.rotation", -200, 0), edge("in", "param.scale", 2, 1)),
      { effect: "pass.spin_blur", neutral: { angle: 0 }, envelopes: [edge("in", "param.angle", 50, 0)] },
      { envelopes: [edge("in", "opacity", 0, 1)] },
    ],
  },
  bounce_in: { passes: [{ envelopes: [edge("in", "y", 1, 0, "spring")] }] },
  shutter: { passes: [{ effect: "pass.reveal", params: { shape: "iris", softness: 0.004, angle: 0 }, neutral: { progress: 1 }, envelopes: [edge("in", "param.progress", 0, 1, "easeIn"), edge("in", "param.angle", -50, 0)] }] },
  bw_fade: {
    passes: [
      { effect: "pass.tone", neutral: { saturation: 1 }, envelopes: [edge("out", "param.saturation", 0, 1, "easeOut")] },
      { envelopes: [edge("out", "opacity", 0, 1, "easeIn")] },
    ],
  },
};

const pulse = (target: Envelope["target"], to: number, sharp: number, extra: Partial<Envelope> = {}): Envelope => ({ target, mode: "loop", from: 0, to, pulse: sharp, rateParam: "frequency", ...extra });

const LIGHT: Record<string, EffectRecipe> = {
  flash_pop: { passes: [{ effect: "pass.overlay", params: { color: "#FFFFFF" }, envelopes: [{ target: "strength", mode: "in", secondsParam: "length", from: 1, to: 0 }] }] },
  exposure_pulse: { passes: [{ effect: "pass.tone", neutral: { exposure: 0 }, envelopes: [pulse("param.exposure", 0.9, 2, { scaleParam: "strength" })] }] },
  light_pulse: { passes: [{ effect: "pass.overlay", params: { color: "#FFC98A", blend: "screen" }, envelopes: [pulse("strength", 0.55, 1)] }] },
  flare: {
    passes: [{ effect: "pass.flare", params: { color: "#FFC07A", size: 1 }, envelopes: [{ target: "param.x", mode: "through", from: 0.2, to: 0.8 }, { target: "param.y", mode: "through", from: 0.16, to: 0.3 }, { target: "strength", mode: "wander", from: 0.8, to: 1, seconds: 0.3 }] }],
  },
  light_ray: {
    passes: [{ effect: "pass.rays", params: { color: "#FFE3A8", x: 0.95, y: -0.15, count: 13, length: 1.05 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 0.06, rateParam: "speed" }] }],
  },
  sparkle: {
    passes: [{ effect: "pass.glints", params: { color: "#FFF6D8", density: 9, size: 0.55, threshold: 0, seed: 4 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, rateParam: "speed" }] }],
  },
  bling: {
    passes: [{ effect: "pass.glints", params: { color: "#FFFFFF", density: 16, size: 1, threshold: 0.55, seed: 9 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, rateParam: "speed" }] }],
  },
  film: {
    passes: [
      // The film never sits still in its gate.
      move(fixed("param.scale", 1.012), { target: "param.x", mode: "wander", from: 0.003, to: -0.003, seconds: 0.12 }, { target: "param.y", mode: "wander", from: 0.005, to: -0.005, seconds: 0.09, offset: 31.7 }),
      { effect: "pass.tone", params: { exposure: 0.05, contrast: 0.12, saturation: 0.82, hue: 0, lift: 0.07, warmth: 0.35 } },
      { effect: "pass.dust", envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, seconds: 1 / 12 }, { target: "param.density", mode: "through", from: 5, to: 5, scaleParam: "dust", neutral: 0 }] },
      { effect: "film_grain", params: { size: 2 }, envelopes: [{ target: "param.amount", mode: "through", from: 15, to: 15, scaleParam: "grain", neutral: 0 }] },
    ],
  },
  low_res: {
    passes: [{ effect: "pixelate", params: { size: 9 } }, { effect: "pass.tone", params: { exposure: 0.1, contrast: 0.2, saturation: 0.8, hue: 0, lift: 0.03, warmth: 0 } }, { effect: "posterize", params: { levels: 14 } }],
  },
  washed_out: { passes: [{ effect: "pass.tone", params: { exposure: 0.12, contrast: -0.24, saturation: 0.7, hue: 0, lift: 0.14, warmth: 0.1 } }] },
  color_pulse: {
    passes: [{ effect: "pass.tone", neutral: { hue: 0, saturation: 1 }, envelopes: [pulse("param.hue", -50, 1, { scaleParam: "strength" }), { ...pulse("param.saturation", 1.5, 1, { scaleParam: "strength" }), from: 1 }] }],
  },
  bounce: {
    // Lands hard and hangs at the top, like a ball.
    passes: [move(fixed("param.scale", 1.16, "height", 1), { target: "param.y", mode: "loop", from: 0.078, to: -0.078, easing: "easeOut", rateParam: "frequency", scaleParam: "height", neutral: 0, beat: { from: 0 } })],
  },
  blackout: { passes: [{ effect: "pass.overlay", params: { color: "#000000" }, envelopes: [pulse("strength", 1, 10, { offset: 0.5 })] }] },
  flicker: {
    passes: [
      { effect: "pass.tone", neutral: { exposure: 0 }, envelopes: [{ target: "param.exposure", mode: "wander", from: -1.5, to: 0.8, rateParam: "frequency", neutral: 0, scaleParam: "strength" }] },
      // A tremble in every frame, too faint to count as a flash.
      { effect: "pass.tone", neutral: { exposure: 0 }, envelopes: [{ target: "param.exposure", mode: "wander", from: -0.07, to: 0.07, seconds: 1 / 30, offset: 12.5 }] },
    ],
  },
  strobe: { passes: [{ effect: "pass.overlay", params: { color: "#000000" }, envelopes: [{ target: "strength", mode: "loop", from: 0, to: 1, hold: 0.5, offset: 0.5, rateParam: "frequency" }] }] },
};

const COLLAGE: Record<string, EffectRecipe> = {
  white_frame: { passes: [{ effect: "pass.frame", params: { layout: "border", size: 0.9, radius: 0.02, color: "#FFFFFF" } }] },
  blur_frame: { passes: [{ effect: "pass.frame", params: { layout: "blur", size: 0.76, radius: 0.04 } }] },
  tall_frame: { passes: [{ effect: "pass.frame", params: { layout: "tall", size: 0.94, radius: 0, color: "#000000" } }] },
  short_frame: { passes: [{ effect: "pass.frame", params: { layout: "short", size: 1, radius: 0, color: "#000000" } }] },
  film_matte: { passes: [{ effect: "pass.film_gate", envelopes: [{ target: "param.phase", mode: "wander", from: -0.06, to: 0.06, seconds: 0.1 }] }] },
  mirror_frames: { passes: [{ effect: "pass.strips", params: { count: 3, gap: 0 } }] },
  grid_collage: { passes: [{ effect: "pass.grid", params: { columns: 3, rows: 3, gap: 0.03, mirror: 0, zoom: 1 } }] },
  grid_zoom: { passes: [{ effect: "pass.grid", params: { columns: 3, rows: 3, gap: 0.03, mirror: 0 }, envelopes: [{ target: "param.zoom", mode: "through", from: 0, to: 1, easing: "easeInOut" }] }] },
  grid_expand: { passes: [{ effect: "pass.grid", params: { columns: 3, rows: 3, gap: 0.03, mirror: 0 }, neutral: { zoom: 0 }, envelopes: [{ target: "param.zoom", mode: "in", secondsParam: "length", from: 1, to: 0, easing: "easeInOut" }] }] },
  stack: { passes: [{ effect: "pass.cards", params: { layout: "stack", color: "#FFFFFF" }, envelopes: [{ target: "param.progress", mode: "in", secondsParam: "length", from: 0.55, to: 1, easing: "overshoot" }] }] },
  stack_collapse: { passes: [{ effect: "pass.cards", params: { layout: "stack", color: "#FFFFFF" }, neutral: { progress: 0 }, envelopes: [{ target: "param.progress", mode: "in", secondsParam: "length", from: 1, to: 0, easing: "easeInOut" }] }] },
  popups: { passes: [{ effect: "pass.cards", params: { layout: "popups", color: "#FFFFFF" }, neutral: { progress: 0 }, envelopes: [{ target: "param.progress", mode: "in", secondsParam: "length", from: 0, to: 1, easing: "linear" }] }] },
  clones: { passes: [{ effect: "pass.cards", params: { layout: "clones", color: "#FFFFFF" }, neutral: { progress: 0 }, envelopes: [{ target: "param.progress", mode: "in", secondsParam: "length", from: 0, to: 1, easing: "easeOut" }] }] },
  tunnel_vision: {
    passes: [
      { effect: "zoom_blur", envelopes: [fixed("param.amount", 60, "strength", 0)] },
      { effect: "vignette", params: { softness: 90 }, envelopes: [fixed("param.amount", 62)] },
    ],
  },
};

/** The subject alone, in front of a background filled in where it stood. Distances are parts of the picture's short side. */
const moveSubject = (...envelopes: Envelope[]): RecipePass => ({ effect: "subject.move", neutral: { scale: 1, x: 0, y: 0, rotation: 0 }, envelopes });

/** Effects on a cut-out subject. Their passes are the `subject.` shaders, and get its mask. */
const CUTOUT: Record<string, EffectRecipe> = {
  inner_glow: { passes: [{ effect: "subject.inner_glow", params: { color: "#FFFFFF", radius: 40 } }] },
  subject_light_rays: { passes: [{ effect: "subject.rays", params: { color: "#FFE3A8", length: 70 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, rateParam: "speed" }] }] },
  subject_sparkles: { passes: [{ effect: "subject.sparkles", params: { color: "#FFF6D8", density: 16, size: 50 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, rateParam: "speed" }] }] },
  // Drawn again eight times a second, as if by hand.
  scribble: { passes: [{ effect: "subject.scribble", params: { color: "#FFFFFF", width: 30 }, envelopes: [{ target: "param.phase", mode: "run", from: 0, to: 1, seconds: 1 / 8 }] }] },
  subject_pulse: {
    passes: [
      moveSubject({ target: "param.scale", mode: "loop", from: 1, to: 1.12, pulse: 2, rateParam: "frequency", scaleParam: "amount" }),
      { effect: "subject_glow", params: { color: "#FFFFFF", radius: 45 }, envelopes: [{ target: "strength", mode: "loop", from: 0.15, to: 1, pulse: 2, rateParam: "frequency" }] },
    ],
  },
  subject_shake: {
    passes: [
      moveSubject(
        { target: "param.x", mode: "wander", from: 0.045, to: -0.045, rateParam: "frequency", scaleParam: "amount" },
        { target: "param.y", mode: "wander", from: 0.035, to: -0.035, rateParam: "frequency", scaleParam: "amount", offset: 31.7 },
        { target: "param.rotation", mode: "wander", from: 3, to: -3, rateParam: "frequency", scaleParam: "amount", offset: 57.3 },
      ),
    ],
  },
  subject_float: {
    passes: [
      moveSubject(
        { target: "param.y", mode: "loop", from: 0.005, to: -0.055, rateParam: "speed", scaleParam: "height", neutral: 0 },
        { target: "param.rotation", mode: "loop", from: -1.2, to: 1.2, rateParam: "speed", offset: 0.25, scaleParam: "height", neutral: 0 },
      ),
    ],
  },
  clone_slide: { passes: [{ effect: "subject.clones", params: { color: "#FF3B6F" }, envelopes: [{ target: "param.progress", mode: "in", secondsParam: "length", from: 0, to: 0.22, easing: "overshoot", scaleParam: "travel" }] }] },
  color_echo: { frames: [-0.1, -0.2, -0.3], passes: [{ effect: "subject.echo", params: { color: "#FF2EC4" } }] },
  negative_flash: { passes: [{ effect: "subject.negative", envelopes: [{ target: "strength", mode: "loop", from: 0, to: 1, pulse: 6, rateParam: "frequency" }] }] },
  amplify: {
    passes: [
      moveSubject({ target: "param.scale", mode: "in", seconds: 0.35, from: 1, to: 1.08, easing: "overshoot", scaleParam: "strength" }),
      { effect: "subject.amplify", params: { strength: 100 } },
    ],
  },
};

/**
 * Most bright flashes a second an effect makes, for warnings: more than three can trigger seizures in
 * people with photosensitive epilepsy (WCAG 2.3.1). Null for an effect that does not flash.
 */
export function flashRate(fx: Pick<EffectInstance, "effectId" | "params" | "intensity" | "timing">, beatsPerSecond = 0): number | null {
  if (!FLASHING.has(fx.effectId) || fx.intensity <= 0) return null;
  const set = fx.params.frequency;
  if (fx.timing?.mode === "beat") return beatsPerSecond / (fx.timing.every ?? 1);
  return typeof set === "number" ? set : 0;
}
/** The most beats within any second. */
export function beatRate(beats: readonly { timeSeconds: number }[]): number {
  let most = 0;
  for (let from = 0, to = 0; to < beats.length; to++) {
    while (beats[to].timeSeconds - beats[from].timeSeconds >= 1) from++;
    most = Math.max(most, to - from + 1);
  }
  return most;
}
export const SAFE_FLASH_RATE = 3;
const FLASHING = new Set(["flash", "strobe", "flicker", "blackout", "exposure_pulse", "light_pulse", "color_pulse", "negative_flash"]);

export const EFFECT_RECIPES: Record<string, EffectRecipe> = {
  // These three shipped before recipes did, so they follow the timeline's clock and must keep doing so.
  zoom_pulse: {
    passes: [{ effect: "pass.transform", envelopes: [{ target: "param.scale", mode: "loop", from: 1, to: 1.3, pulse: 4, clock: "timeline", rateParam: "frequency", scaleParam: "amount" }] }],
  },
  flash: {
    passes: [{ effect: "pass.overlay", params: { color: "#FFFFFF" }, envelopes: [{ target: "strength", mode: "loop", from: 0, to: 1, pulse: 12, clock: "timeline", rateParam: "frequency" }] }],
  },
  shake: {
    passes: [
      {
        effect: "pass.transform",
        envelopes: [
          { target: "param.scale", mode: "through", from: 1.09, to: 1.09, scaleParam: "amount", neutral: 1 },
          { target: "param.x", mode: "wander", from: 0.04, to: -0.04, clock: "timeline", rateParam: "frequency", minRate: 0.1, scaleParam: "amount" },
          { target: "param.y", mode: "wander", from: 0.04, to: -0.04, clock: "timeline", rateParam: "frequency", minRate: 0.1, scaleParam: "amount", offset: 31.7 },
        ],
      },
    ],
  },
  ...CAMERA,
  ...EDGES,
  ...LIGHT,
  ...COLLAGE,
  ...CUTOUT,
  // Building blocks for catalog effects. A still picture shows nothing of them, so render.test.ts checks them.
  "pass.trail": { frames: before(1 / 15), passes: [{ effect: "pass.echo", params: { blend: "mix", fade: 0.8 } }] },
  "pass.light_trail": { frames: before(1 / 15), passes: [{ effect: "pass.echo", params: { blend: "lighten", fade: 0.8 } }] },
};

/**
 * What transitions do to both clips before mixing them, by transition type. The clock is the
 * transition's progress: 0 to 1, one "second" long.
 */
export const TRANSITION_RECIPES: Record<string, EffectRecipe> = {
  "pass.smear": {
    frames: before(1 / 15),
    passes: [{ effect: "pass.echo", params: { blend: "mix", fade: 0.3 }, envelopes: [{ target: "strength", mode: "loop", seconds: 1, from: 0, to: 1 }] }],
  },
  // Real motion leaves a trail in both clips; the shader then drags it along in blocks.
  datamosh: {
    frames: before(1 / 15).slice(0, 4),
    passes: [{ effect: "pass.echo", params: { blend: "mix", fade: 0.3 }, envelopes: [{ target: "strength", mode: "loop", seconds: 1, from: 0, to: 1 }] }],
  },
};
