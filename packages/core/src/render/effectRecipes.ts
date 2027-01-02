import type { EffectRecipe } from "./recipes.js";

/**
 * Catalog effects drawn by a recipe instead of a shader of their own, by effect id.
 *
 * The passes a recipe can use besides the catalog effects (every number may be animated):
 * - `pass.transform`: x, y (fractions of the picture), scale, rotation (degrees), edge: what shows past the
 *   picture's edge ("clamp", "repeat", "mirror", "transparent")
 * - `pass.reveal`: progress (0 hidden .. 1 shown), shape ("line", "circle", "clock", "noise"), angle (degrees),
 *   softness (0..1)
 * - `pass.tile`: columns, rows, gap (fraction of a tile), mirror (0 or 1)
 * - `pass.overlay`: color, blend ("mix", "screen", "multiply", "add")
 * - `pass.rays`: color, x, y (where the light is), count, length (0..1), phase (turns the rays)
 * - `pass.echo`: lays the recipe's `frames` of the clip over the picture. blend ("mix" a trail of the
 *   picture, "lighten" only what is brighter), fade (0..1, how much weaker the furthest one is)
 * - `pass.particles`: color, density (cells across), size (0..1 of a cell), phase (drift), seed
 */
/** Eight moments, `step` seconds apart. */
const before = (step: number) => Array.from({ length: 8 }, (_, i) => -step * (i + 1));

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
