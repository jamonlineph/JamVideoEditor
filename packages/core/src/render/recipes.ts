import { applyEasing } from "../keyframes.js";
import { findCatalogItem } from "../catalog/index.js";
import type { EffectEasing, EffectInstance, EffectTiming, EffectTimingMode } from "../schema.js";

/**
 * Effects described by data: a recipe is a list of passes, and envelopes say how a value of the clip
 * or of a pass changes over the clip. Everything here is a pure function of the time in the clip.
 */
export type EnvelopeTarget = "scale" | "x" | "y" | "rotation" | "opacity" | "blur" | `param.${string}`;

export interface Envelope {
  /**
   * scale: times the clip's size. x / y: moved by this fraction of the canvas. rotation: degrees added.
   * opacity: 0..1. blur: 0..100, as the Blur effect's radius. param.NAME: a number of the pass's effect.
   */
  target: EnvelopeTarget;
  /**
   * in: `from` at the clip's start, `to` after `seconds`. out: reaches `to` at the clip's end, starting
   * `seconds` before it. through: across the whole clip. loop: there and back every `seconds`.
   * beat: jumps to `to` on each beat and settles back to `from` within `seconds`.
   */
  mode: EffectTimingMode;
  from: number;
  to: number;
  seconds?: number;
  easing?: EffectEasing;
}

export interface RecipePass {
  /** Catalog effect this pass draws; leave it out to only move the clip. */
  effect?: string;
  params?: EffectInstance["params"];
  envelopes?: Envelope[];
}

export interface EffectRecipe {
  passes: RecipePass[];
}

/** Where in the clip a frame is, in timeline seconds (so speed changes and trims are already counted). */
export interface ClipClock {
  localSeconds: number;
  durationSeconds: number;
  /** Beats in clip-local seconds, in order. Without them a `beat` envelope rests at `from`. */
  beats?: readonly number[];
}

/** An effect as the renderer draws it: every value is final for this frame. */
export type ResolvedEffect = Omit<EffectInstance, "timing">;

/** What recipes do to the clip itself. */
export interface EffectMotion {
  scale: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
}

const DEFAULT_SECONDS: Record<EffectTimingMode, number> = { in: 0.5, out: 0.5, through: 0, loop: 1, beat: 0.3 };
const secondsOf = (e: Pick<Envelope, "mode" | "seconds">) => e.seconds ?? DEFAULT_SECONDS[e.mode];

/** Progress 0..1 through an easing; spring and overshoot pass 1 on the way and end exactly on it. */
export function effectEase(easing: EffectEasing, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (easing === "overshoot") return 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
  if (easing === "spring") return 1 - (1 - p) * Math.exp(-4 * p) * Math.cos(5 * Math.PI * p);
  return applyEasing({ type: easing }, p);
}

/** How much to shorten `in` and `out` so that both fit in a clip shorter than the two together. */
function fitFactor(envelopes: Pick<Envelope, "mode" | "seconds">[], durationSeconds: number): number {
  const longest = (mode: EffectTimingMode) => Math.max(0, ...envelopes.filter((e) => e.mode === mode).map(secondsOf));
  const needed = longest("in") + longest("out");
  return needed > durationSeconds ? durationSeconds / needed : 1;
}

/** An envelope's value at a moment of the clip. `fit` shortens in and out (see fitFactor). */
export function evaluateEnvelope(e: Envelope, clock: ClipClock, fit = fitFactor([e], clock.durationSeconds)): number {
  const { localSeconds: t, durationSeconds, beats = [] } = clock;
  const at = (p: number) => e.from + (e.to - e.from) * p;
  const seconds = secondsOf(e);
  // A zero length is a cut: before it 0, from it on 1.
  const part = (elapsed: number, length: number) => (length > 0 ? elapsed / length : elapsed >= 0 ? 1 : 0);
  const eased = (p: number) => effectEase(e.easing ?? (e.mode === "through" ? "linear" : "easeOut"), p);
  switch (e.mode) {
    case "in":
      return at(eased(part(t, seconds * fit)));
    case "out":
      return at(eased(part(t - (durationSeconds - seconds * fit), seconds * fit)));
    case "through":
      return at(eased(part(t, durationSeconds)));
    case "loop": {
      if (seconds <= 0) return e.from;
      const cycle = (((t / seconds) % 1) + 1) % 1;
      const there = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
      return at(effectEase(e.easing ?? "easeInOut", there));
    }
    case "beat": {
      const last = beats.filter((b) => b <= t + 1e-6).at(-1);
      return last === undefined ? e.from : at(1 - eased(part(Math.max(0, t - last), seconds)));
    }
  }
}

/** The timing a person chose replaces the recipe's own. */
const retime = (e: Envelope, timing: EffectTiming | undefined): Envelope =>
  timing ? { ...e, mode: timing.mode, seconds: timing.seconds ?? (timing.mode === e.mode ? e.seconds : undefined), easing: timing.easing ?? e.easing } : e;

/** An effect without a recipe fades its strength: from full at the start (in), or up to full (every other mode). */
const strengthEnvelope = (timing: EffectTiming): Envelope => ({ target: "opacity", ...timing, from: timing.mode === "in" ? 1 : 0, to: timing.mode === "in" ? 0 : 1 });

const catalogRecipe = (effectId: string) => (findCatalogItem("effects", effectId)?.data as { recipe?: EffectRecipe } | undefined)?.recipe;

/** A clip's effects at one moment: the passes to draw, and how the clip itself moves. */
export function resolveEffects(
  effects: readonly EffectInstance[],
  clock: ClipClock,
  recipeOf: (effectId: string) => EffectRecipe | undefined = catalogRecipe,
): { effects: ResolvedEffect[]; motion: EffectMotion } {
  const motion: EffectMotion = { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 };
  const out: ResolvedEffect[] = [];
  for (const { timing, ...fx } of effects) {
    const recipe = recipeOf(fx.effectId);
    if (!recipe) {
      if (!timing) out.push(fx);
      else {
        const intensity = Math.max(0, Math.min(100, fx.intensity * evaluateEnvelope(strengthEnvelope(timing), clock)));
        if (intensity > 0) out.push({ ...fx, intensity });
      }
      continue;
    }
    const strength = fx.intensity / 100;
    const passes = recipe.passes.map((pass) => ({ ...pass, envelopes: (pass.envelopes ?? []).map((e) => retime(e, timing)) }));
    const fit = fitFactor(passes.flatMap((p) => p.envelopes), clock.durationSeconds);
    for (const pass of passes) {
      const params = { ...pass.params, ...fx.params };
      let blur = 0;
      for (const e of pass.envelopes) {
        const value = evaluateEnvelope(e, clock, fit);
        if (e.target === "scale") motion.scale *= Math.max(0, 1 + (value - 1) * strength);
        else if (e.target === "opacity") motion.opacity *= Math.max(0, Math.min(1, 1 + (value - 1) * strength));
        else if (e.target === "blur") blur += value;
        else if (e.target === "x" || e.target === "y" || e.target === "rotation") motion[e.target] += value * strength;
        else params[e.target.slice("param.".length)] = value;
      }
      if (pass.effect) out.push({ ...fx, effectId: pass.effect, params });
      if (blur > 0) out.push({ instanceId: fx.instanceId, effectId: "blur", intensity: fx.intensity, params: { radius: Math.min(100, blur) } });
    }
  }
  return { effects: out, motion };
}
