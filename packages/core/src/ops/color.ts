import type { ColorGrade, ColorSettings, CurvePoint, Element, EffectInstance, EffectTiming } from "../schema.js";
import { CURVE_CHANNELS, HSL_BANDS, WHEELS } from "../schema.js";
import { filterIntensity } from "../catalog/filters.js";
import { EditError } from "../errors.js";
import { assertUnlocked } from "../timeline/query.js";
import { SAFE_FLASH_RATE, beatRate, flashRate } from "../render/effectRecipes.js";
import type { EditContext } from "./context.js";

type Colorable = Extract<Element, { color: ColorSettings }>;

export function requireColorable(el: Element): asserts el is Colorable {
  if (!("color" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no color settings`);
}

export function setColorGrade(ctx: EditContext, el: Element, patch: Partial<ColorGrade>, reset = false) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  if (reset) for (const k of Object.keys(el.color.grade) as (keyof ColorGrade)[]) el.color.grade[k] = 0;
  Object.assign(el.color.grade, patch);
  const keyed = Object.keys(reset ? el.color.grade : patch).filter((k) => el.keyframes[`grade.${k as keyof ColorGrade}`]?.length);
  if (keyed.length) ctx.warn(`${keyed.map((k) => `grade.${k}`).join(", ")} on ${el.id} ${keyed.length === 1 ? "is" : "are"} keyframed; keyframes still drive ${keyed.length === 1 ? "it" : "them"} (use setKeyframe to change a keyframe)`);
  ctx.touch(el.id);
}

export function setColorWheel(ctx: EditContext, el: Element, wheel: (typeof WHEELS)[number], value: { hue?: number; intensity?: number }) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  Object.assign(el.color.wheels[wheel], value);
  ctx.touch(el.id);
}

export function setHsl(ctx: EditContext, el: Element, band: (typeof HSL_BANDS)[number], value: { hue?: number; saturation?: number; luminance?: number }) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  Object.assign(el.color.hsl[band], value);
  ctx.touch(el.id);
}

export function setCurve(ctx: EditContext, el: Element, channel: (typeof CURVE_CHANNELS)[number], points: CurvePoint[]) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  if (points.length < 2) throw new EditError("INVALID_ARGUMENT", "A curve needs at least 2 points");
  const sorted = [...points].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].x - sorted[i - 1].x < 1e-4) throw new EditError("INVALID_ARGUMENT", "Curve points must have distinct x values");
  el.color.curves[channel] = sorted;
  ctx.touch(el.id);
}

export function applyFilter(ctx: EditContext, el: Element, filterId: string, intensity = filterIntensity(filterId)) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  if (filterId === "none") delete el.color.filter;
  else el.color.filter = { id: filterId, intensity };
  ctx.touch(el.id);
}

export function applyLut(ctx: EditContext, el: Element, lut: { id: string; cubePath?: string; intensity: number }) {
  requireColorable(el);
  assertUnlocked(ctx.draft, el);
  if (lut.id === "none") delete el.color.lut;
  else el.color.lut = { id: lut.id, intensity: lut.intensity, ...(lut.cubePath ? { cubePath: lut.cubePath } : {}) };
  ctx.touch(el.id);
}

type WithEffects = Extract<Element, { effects: EffectInstance[] }>;

/** Take every effect off an element, with the keyframes that drive them. */
export function clearEffects(ctx: EditContext, el: Element) {
  if (!("effects" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) cannot have effects`);
  assertUnlocked(ctx.draft, el);
  if (!el.effects.length) return;
  el.effects = [];
  for (const prop of Object.keys(el.keyframes) as (keyof typeof el.keyframes)[]) if (prop.startsWith("effect.")) delete el.keyframes[prop];
  ctx.touch(el.id);
}

export function applyEffect(
  ctx: EditContext,
  el: Element,
  opts: { effectId: string; intensity?: number; params?: Record<string, number | string | boolean>; instanceId?: string; remove?: boolean; subjectMaskId?: string; /** null goes back to the whole clip. */ timing?: EffectTiming | null },
): EffectInstance | null {
  if (!("effects" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) cannot have effects`);
  const target = el as WithEffects;
  assertUnlocked(ctx.draft, el);
  if (opts.remove) {
    const removed = target.effects.filter((e) => (opts.instanceId ? e.instanceId === opts.instanceId : e.effectId === opts.effectId));
    if (!removed.length) throw new EditError("INVALID_ARGUMENT", `Effect not found on ${el.id}`, { effectId: opts.effectId, instanceId: opts.instanceId });
    target.effects = target.effects.filter((e) => !removed.includes(e));
    // Their keyframes go with them.
    for (const fx of removed) {
      for (const prop of Object.keys(el.keyframes) as (keyof typeof el.keyframes)[]) if (prop.startsWith(`effect.${fx.instanceId}.`)) delete el.keyframes[prop];
    }
    ctx.touch(el.id);
    return null;
  }
  if (opts.instanceId) {
    const existing = target.effects.find((e) => e.instanceId === opts.instanceId);
    if (!existing) throw new EditError("INVALID_ARGUMENT", `No effect instance ${opts.instanceId} on ${el.id}`);
    // Only what the caller passed changes: a parameter tweak keeps the intensity, and the other way round.
    if (opts.intensity !== undefined) existing.intensity = opts.intensity;
    if (opts.params) existing.params = { ...existing.params, ...opts.params };
    if (opts.timing === null) delete existing.timing;
    else if (opts.timing) existing.timing = opts.timing;
    const keyed = [...(opts.intensity !== undefined ? ["intensity"] : []), ...Object.keys(opts.params ?? {})].filter((p) => el.keyframes[`effect.${existing.instanceId}.${p}`]?.length);
    warnAboutFlashes(ctx, existing);
    if (keyed.length) ctx.warn(`${keyed.join(", ")} of effect ${existing.instanceId} ${keyed.length === 1 ? "is" : "are"} keyframed; keyframes still drive ${keyed.length === 1 ? "it" : "them"} (use setKeyframe to change a keyframe)`);
    ctx.touch(el.id);
    return existing;
  }
  const inst: EffectInstance = {
    instanceId: ctx.ids("fx"),
    effectId: opts.effectId,
    intensity: opts.intensity ?? 100,
    params: opts.params ?? {},
    ...(opts.subjectMaskId ? { subjectMaskId: opts.subjectMaskId } : {}),
    ...(opts.timing ? { timing: opts.timing } : {}),
  };
  target.effects.push(inst);
  warnAboutFlashes(ctx, inst);
  ctx.touch(el.id);
  return inst;
}

function warnAboutFlashes(ctx: EditContext, fx: EffectInstance) {
  const rate = flashRate(fx, beatRate(ctx.draft.beatMarkers));
  if (rate !== null && rate > SAFE_FLASH_RATE) ctx.warn(`${fx.effectId} flashes ${rate} times a second; more than ${SAFE_FLASH_RATE} can trigger seizures in people with photosensitive epilepsy`);
}
