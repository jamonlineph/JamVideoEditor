import { applyEasing } from "../keyframes.js";
import { findCatalogItem } from "../catalog/index.js";
import { EFFECT_RECIPES } from "./effectRecipes.js";
import type { EffectEasing, EffectInstance, EffectTiming, EffectTimingMode } from "../schema.js";

/**
 * Effects described by data: a recipe is a list of passes, and envelopes say how a value of the clip
 * or of a pass changes over the clip. Everything here is a pure function of the time in the clip.
 */
export type EnvelopeTarget = "scale" | "x" | "y" | "rotation" | "opacity" | "blur" | "strength" | `param.${string}`;

export interface Envelope {
  /**
   * scale: times the clip's size. x / y: moved by this fraction of the canvas. rotation: degrees added.
   * opacity: 0..1. blur: 0..100, as the Blur effect's radius. strength: 0..1, how much
   * of the pass shows. param.NAME: a number of the pass's effect.
   */
  target: EnvelopeTarget;
  /**
   * in: `from` at the clip's start, `to` after `seconds`. out: reaches `to` at the clip's end, starting
   * `seconds` before it. through: across the whole clip. loop: there and back every `seconds`.
   * beat: jumps to `to` on each beat and settles back to `from` within `seconds`.
   * wander: drifts at random between `from` and `to`, to a new place every `seconds`.
   * run: keeps going, from `from` and by `to - from` every `seconds`. For phases and seeds.
   */
  mode: EffectTimingMode | "wander" | "run";
  from: number;
  to: number;
  seconds?: number;
  /** Parameter of the effect with the length in seconds; a timing with a length of its own wins. */
  secondsParam?: string;
  /** in: waits this long at `from` first. */
  delay?: number;
  easing?: EffectEasing;
  /** loop: starts at `to` and returns to it as a short pulse; higher is shorter. */
  pulse?: number;
  /** loop: no movement, just `to` for this part of every round and `from` for the rest. */
  hold?: number;
  /** Follow the timeline's time instead of the clip's. Only for effects that always did. */
  clock?: "timeline";
  /** Parameter of the effect with the loops per second; it replaces `seconds`, and 0 stops the loop. */
  rateParam?: string;
  /** Slowest allowed rate. */
  minRate?: number;
  /** Parameter of the effect (0..100) that scales the distance from `neutral`. */
  scaleParam?: string;
  /** The value that changes nothing; `from` unless given. For wander, halfway. */
  neutral?: number;
  /** What is different when the effect follows the beat instead of looping. */
  beat?: Partial<Omit<Envelope, "target" | "beat">>;
  /** wander: picks another random path. loop: starts this part of a round later in it. */
  offset?: number;
}

export interface RecipePass {
  /** Catalog effect this pass draws; leave it out to only move the clip. */
  effect?: string;
  params?: EffectInstance["params"];
  envelopes?: Envelope[];
  /**
   * Values at which the pass changes nothing. It is left out there, and the intensity shortens the
   * distance to them instead of fading the pass in: half a pixelation has smaller blocks.
   */
  neutral?: Record<string, number>;
}

export interface EffectRecipe {
  passes: RecipePass[];
  /**
   * Other moments of the clip its `pass.echo` passes need, in seconds from this one (negative is
   * earlier), nearest first. At most MAX_SOURCE_FRAMES; a slow preview may use fewer.
   */
  frames?: number[];
}

export const MAX_SOURCE_FRAMES = 8;

/** Where in the clip a frame is, in timeline seconds (so speed changes and trims are already counted). */
export interface ClipClock {
  localSeconds: number;
  durationSeconds: number;
  /** The frame's time on the project's timeline; the local time when left out. */
  timelineSeconds?: number;
  /** Beats in clip-local seconds, in order. Without them a `beat` envelope rests at `from`. */
  beats?: readonly number[];
}

/** An effect as the renderer draws it: every value is final for this frame. */
export type ResolvedEffect = Omit<EffectInstance, "timing"> & {
  /** Other moments of the clip it is drawn with (EffectRecipe.frames). */
  frames?: number[];
};

/** What recipes do to the clip itself. */
export interface EffectMotion {
  scale: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
}

const DEFAULT_SECONDS: Record<Envelope["mode"], number> = { in: 0.5, out: 0.5, through: 0, loop: 1, beat: 0.3, wander: 0.2, run: 1 };
const secondsOf = (e: Pick<Envelope, "mode" | "seconds">) => e.seconds ?? DEFAULT_SECONDS[e.mode];

/** Progress 0..1 through an easing; spring and overshoot pass 1 on the way and end exactly on it. */
export function effectEase(easing: EffectEasing, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (easing === "overshoot") return 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
  if (easing === "spring") return 1 - (1 - p) * Math.exp(-4 * p) * Math.cos(5 * Math.PI * p);
  return applyEasing({ type: easing }, p);
}

const f32 = Math.fround;
/** The shaders' `hash`, rounded like a GPU's 32-bit numbers: the large factor makes the rounding matter. */
const hash = (x: number, y: number) => {
  const v = f32(f32(Math.sin(f32(f32(x * f32(12.9898)) + f32(f32(y) * f32(78.233))))) * f32(43758.5453));
  return v - Math.floor(v);
};
/** Smooth noise 0..1, the same as `noise1` in the effect shaders. */
function noise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i, 0.37);
  return a + (hash(i + 1, 0.37) - a) * f * f * (3 - 2 * f);
}

/** How much to shorten `in` and `out` so that both fit in a clip shorter than the two together. */
function fitFactor(envelopes: Pick<Envelope, "mode" | "seconds" | "delay">[], durationSeconds: number): number {
  const longest = (mode: EffectTimingMode) => Math.max(0, ...envelopes.filter((e) => e.mode === mode).map((e) => secondsOf(e) + (e.delay ?? 0)));
  const needed = longest("in") + longest("out");
  return needed > durationSeconds ? durationSeconds / needed : 1;
}

/** An envelope's value at a moment of the clip. `fit` shortens in and out (see fitFactor). */
export function evaluateEnvelope(e: Envelope, clock: ClipClock, fit = fitFactor([e], clock.durationSeconds)): number {
  const { durationSeconds, beats = [] } = clock;
  const t = e.clock === "timeline" ? (clock.timelineSeconds ?? clock.localSeconds) : clock.localSeconds;
  const at = (p: number) => e.from + (e.to - e.from) * p;
  const seconds = secondsOf(e);
  // A zero length is a cut: before it 0, from it on 1.
  const part = (elapsed: number, length: number) => (length > 0 ? elapsed / length : elapsed >= 0 ? 1 : 0);
  const eased = (p: number) => effectEase(e.easing ?? (e.mode === "through" ? "linear" : "easeOut"), p);
  switch (e.mode) {
    case "in":
      return at(eased(part(t - (e.delay ?? 0) * fit, seconds * fit)));
    case "out":
      return at(eased(part(t - (durationSeconds - seconds * fit), seconds * fit)));
    case "through":
      return at(eased(part(t, durationSeconds)));
    case "loop": {
      if (seconds <= 0) return e.from;
      const turns = t / seconds + (e.offset ?? 0);
      if (e.pulse) return at((0.5 + 0.5 * Math.cos(2 * Math.PI * turns)) ** e.pulse);
      // The small step keeps a frame that lies exactly on a switch on the right side of it.
      if (e.hold !== undefined) return (((turns + 1e-6) % 1) + 1) % 1 < e.hold ? e.to : e.from;
      const cycle = ((turns % 1) + 1) % 1;
      const there = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
      return at(effectEase(e.easing ?? "easeInOut", there));
    }
    case "wander":
      return at(seconds > 0 ? noise(t / seconds + (e.offset ?? 0)) : 0.5);
    case "run":
      return seconds > 0 ? at(t / seconds) : e.from;
    case "beat": {
      const last = beats.filter((b) => b <= t + 1e-6).at(-1);
      return last === undefined ? e.from : at(1 - eased(part(Math.max(0, t - last), seconds)));
    }
  }
}

/** The timing a person chose replaces the recipe's own. */
const retime = (e: Envelope, timing: EffectTiming | undefined): Envelope =>
  timing ? { ...e, mode: timing.mode, secondsParam: timing.seconds === undefined && timing.mode === e.mode ? e.secondsParam : undefined, seconds: timing.seconds ?? (timing.mode === e.mode ? e.seconds : undefined), easing: timing.easing ?? e.easing } : e;

/** A loop that jumps to its peak on every beat instead. */
const onBeat = ({ rateParam: _rate, secondsParam: _seconds, clock: _clock, pulse: _pulse, hold: _hold, offset: _offset, beat, ...e }: Envelope, timing: EffectTiming): Envelope => ({
  ...e, easing: "easeOut", seconds: BEAT_SECONDS, ...beat, mode: "beat", ...(timing.seconds !== undefined && { seconds: timing.seconds }), ...(timing.easing && { easing: timing.easing }),
});
/** How long an effect takes to settle after a beat. */
const BEAT_SECONDS = 0.35;

const loops = (e: Envelope) => e.mode === "loop" && e.rateParam === "frequency" && e.hold === undefined;
/** Whether an effect can pulse with the music: its loops have a rate, which the beats then replace. */
export const followsBeat = (effectId: string): boolean => !!EFFECT_RECIPES[effectId]?.passes.some((p) => p.envelopes?.some(loops));

/** An effect without a recipe fades its strength: from full at the start (in), or up to full (every other mode). */
const strengthEnvelope = ({ every: _every, ...timing }: EffectTiming): Envelope => ({ target: "opacity", ...timing, from: timing.mode === "in" ? 1 : 0, to: timing.mode === "in" ? 0 : 1 });

const catalogRecipe = (effectId: string): EffectRecipe | undefined => EFFECT_RECIPES[effectId];

/** Loops and random motion keep going, so a timing can only fade them. */
const isContinuous = (e: Envelope) => e.mode === "loop" || e.mode === "wander" || e.mode === "run";

/** An envelope with the effect's own speed filled in. */
function withRate(e: Envelope, param: (name: string) => number): Envelope {
  if (e.secondsParam) return { ...e, seconds: Math.max(0.05, param(e.secondsParam)) };
  if (!e.rateParam) return e;
  const rate = Math.max(e.minRate ?? 0, param(e.rateParam));
  return { ...e, seconds: rate > 0 ? 1 / rate : 0 };
}

/** The neutral value of an envelope, and the envelope's value pulled toward it by its parameter. */
function scaled(e: Envelope, value: number, param: (name: string) => number): number {
  if (!e.scaleParam) return value;
  const neutral = e.neutral ?? (e.mode === "wander" ? (e.from + e.to) / 2 : e.from);
  return neutral + (value - neutral) * (param(e.scaleParam) / 100);
}

/** Values of `pass.transform` that leave the picture where it is. */
const NEUTRAL: Record<string, number> = { scale: 1, x: 0, y: 0, rotation: 0 };

/** A clip's effects at one moment: the passes to draw, and how the clip itself moves. */
export function resolveEffects(
  effects: readonly EffectInstance[],
  clock: ClipClock,
  recipeOf: (effectId: string) => EffectRecipe | undefined = catalogRecipe,
): { effects: ResolvedEffect[]; motion: EffectMotion } {
  const motion: EffectMotion = { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 };
  const out: ResolvedEffect[] = [];
  const clockOf = (timing: EffectTiming | undefined): ClipClock => (timing?.every && timing.every > 1 ? { ...clock, beats: clock.beats?.filter((_, i) => i % timing.every! === 0) } : clock);
  const prepared = effects.map(({ timing, ...fx }) => {
    const recipe = recipeOf(fx.effectId);
    const param = (name: string) => {
      const own = fx.params[name];
      if (typeof own === "number") return own;
      const def = (findCatalogItem("effects", fx.effectId)?.data as { params?: { name: string; default: unknown }[] } | undefined)?.params?.find((p) => p.name === name)?.default;
      return typeof def === "number" ? def : 0;
    };
    const beat = timing?.mode === "beat" && !!recipe?.passes.some((p) => p.envelopes?.some(loops));
    const fades = !!timing && !beat && !!recipe?.passes.some((p) => p.envelopes?.some(isContinuous));
    return { fx, timing, recipe, param, fades, passes: recipe?.passes.map((pass) => ({ ...pass, envelopes: (pass.envelopes ?? []).map((e) => withRate(beat ? (loops(e) ? onBeat(e, timing) : e) : fades ? e : retime(e, timing), param)) })) ?? [] };
  });
  // An entrance and an exit share a short clip even when they are two effects.
  const fit = fitFactor(prepared.flatMap((p) => (p.fx.intensity > 0 ? p.passes : [])).flatMap((p) => p.envelopes), clock.durationSeconds);
  for (const { fx, timing, recipe, param, fades, passes } of prepared) {
    if (!recipe) {
      if (!timing) out.push(fx);
      else {
        const intensity = Math.max(0, Math.min(100, fx.intensity * evaluateEnvelope(strengthEnvelope(timing), clockOf(timing))));
        if (intensity > 0) out.push({ ...fx, intensity });
      }
      continue;
    }
    const intensity = Math.max(0, Math.min(100, fades ? fx.intensity * evaluateEnvelope(strengthEnvelope(timing!), clockOf(timing)) : fx.intensity));
    if (intensity <= 0) continue;
    const strength = intensity / 100;
    for (const pass of passes) {
      const params: EffectInstance["params"] = { ...pass.params, ...fx.params };
      let blur = 0;
      let shown = 1;
      for (const e of pass.envelopes) {
        const value = scaled(e, evaluateEnvelope(e, clockOf(timing), fit), param);
        if (e.target === "scale") motion.scale *= Math.max(0, 1 + (value - 1) * strength);
        else if (e.target === "opacity") motion.opacity *= Math.max(0, Math.min(1, 1 + (value - 1) * strength));
        else if (e.target === "blur") blur += value;
        else if (e.target === "strength") shown *= Math.max(0, Math.min(1, value));
        else if (e.target === "x" || e.target === "y" || e.target === "rotation") motion[e.target] += value * strength;
        else params[e.target.slice("param.".length)] = value;
      }
      const rest = pass.neutral ?? (pass.effect === "pass.transform" ? NEUTRAL : undefined);
      if (pass.effect && rest) {
        // A moved picture is not a faded one: the intensity shortens the move itself.
        for (const [name, neutral] of Object.entries(rest)) params[name] = neutral + ((typeof params[name] === "number" ? (params[name] as number) : neutral) - neutral) * strength * shown;
        if (Object.entries(rest).some(([name, neutral]) => Math.abs((params[name] as number) - neutral) > 1e-6)) out.push({ ...fx, effectId: pass.effect, intensity: 100, params });
      } else if (pass.effect && shown > 1e-4) out.push({ ...fx, effectId: pass.effect, intensity: intensity * shown, params, ...((pass.effect === "pass.echo" || pass.effect === "subject.echo") && { frames: (recipe.frames ?? []).slice(0, MAX_SOURCE_FRAMES) }) });
      if (blur > 0) out.push({ instanceId: fx.instanceId, effectId: "blur", intensity, params: { radius: Math.min(100, blur) } });
    }
  }
  return { effects: out, motion };
}

/**
 * The same motion as passes over a picture, for an adjustment layer: it has no picture of its own to
 * move, so it moves what is below it.
 */
export function motionPasses(motion: EffectMotion): ResolvedEffect[] {
  const out: ResolvedEffect[] = [];
  const { opacity, ...move } = motion;
  if (move.scale !== 1 || move.x || move.y || move.rotation) out.push({ instanceId: "motion", effectId: "pass.transform", intensity: 100, params: { ...move, edge: "mirror" } });
  if (opacity < 1) out.push({ instanceId: "motion", effectId: "pass.overlay", intensity: (1 - opacity) * 100, params: { color: "#000000", blend: "mix" } });
  return out;
}
