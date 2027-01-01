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
 * - `pass.particles`: color, density (cells across), size (0..1 of a cell), phase (drift), seed
 */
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
};
