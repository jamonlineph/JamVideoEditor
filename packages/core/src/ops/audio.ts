import type { AudioEffectInstance, Element } from "../schema.js";
import { assertCatalogId } from "../catalog/index.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime, dbToGain } from "../units.js";
import { assertUnlocked } from "../timeline/query.js";
import type { EditContext } from "./context.js";

type AudioCapable = Extract<Element, { type: "video" | "audio" }>;

function requireAudio(el: Element): asserts el is AudioCapable {
  if (el.type !== "video" && el.type !== "audio") throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no audio`);
}

export function setSound(ctx: EditContext, el: Element, opts: { volume?: number; volumeDb?: number; muted?: boolean }) {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  if (opts.volume !== undefined && opts.volumeDb !== undefined) throw new EditError("INVALID_ARGUMENT", "Pass volume or volumeDb, not both");
  if (opts.volume !== undefined) el.volume = opts.volume;
  if (opts.volumeDb !== undefined) el.volume = dbToGain(opts.volumeDb);
  if (opts.muted !== undefined) el.muted = opts.muted;
  if (el.keyframes.volume?.length && (opts.volume !== undefined || opts.volumeDb !== undefined)) ctx.warn(`volume on ${el.id} is keyframed; keyframes still drive it`);
  ctx.touch(el.id);
}

export function setVoiceEnhance(ctx: EditContext, el: Element, opts: { enabled?: boolean; reduceNoise?: number; enhanceVoice?: number }) {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  Object.assign(el.voiceEnhance, opts);
  if (opts.enabled === undefined && (opts.reduceNoise !== undefined || opts.enhanceVoice !== undefined)) el.voiceEnhance.enabled = true;
  ctx.touch(el.id);
}

export function setDucking(ctx: EditContext, el: Element, opts: { enabled?: boolean; amountDb?: number; attackSeconds?: number; releaseSeconds?: number }) {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  Object.assign(el.ducking, opts);
  ctx.touch(el.id);
}

export function setFade(ctx: EditContext, el: Element, opts: { fadeInSeconds?: number; fadeOutSeconds?: number }) {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  const fi = opts.fadeInSeconds ?? el.fadeInSeconds;
  const fo = opts.fadeOutSeconds ?? el.fadeOutSeconds;
  if (fi + fo > el.duration + EPS) throw new EditError("INVALID_RANGE", `Fades (${fi}s + ${fo}s) are longer than the element (${el.duration}s)`);
  el.fadeInSeconds = cleanTime(fi);
  el.fadeOutSeconds = cleanTime(fo);
  ctx.touch(el.id);
}

/** Set clip pitch shift in semitones (-12..12), independent of playback speed. */
export function setPitch(ctx: EditContext, el: Element, semitones: number) {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  const clamped = Math.max(-12, Math.min(12, Math.round(semitones * 2) / 2));
  if (Math.abs(clamped) < 1e-6) delete el.pitchSemitones;
  else el.pitchSemitones = clamped;
  ctx.touch(el.id);
}

/** Add, update, or remove a non-destructive audio effect / voice changer on a video or audio clip. */
export function applyAudioEffect(
  ctx: EditContext,
  el: Element,
  effectId: string,
  opts: { instanceId?: string; intensity?: number; params?: Record<string, number | string | boolean>; remove?: boolean } = {},
): AudioEffectInstance | null {
  requireAudio(el);
  assertUnlocked(ctx.draft, el);
  const list = (el.audioEffects ??= []);
  if (opts.remove) {
    const before = list.length;
    el.audioEffects = list.filter((fx) => (opts.instanceId ? fx.instanceId !== opts.instanceId : fx.effectId !== effectId));
    if (el.audioEffects.length === before) throw new EditError("INVALID_ARGUMENT", `Audio effect "${opts.instanceId ?? effectId}" is not on ${el.id}`);
    if (el.audioEffects.length === 0) delete el.audioEffects;
    ctx.touch(el.id);
    return null;
  }
  assertCatalogId("audioEffects", effectId);
  const existing = opts.instanceId ? list.find((fx) => fx.instanceId === opts.instanceId) : undefined;
  if (existing) {
    if (opts.intensity !== undefined) existing.intensity = Math.max(0, Math.min(100, opts.intensity));
    if (opts.params) Object.assign(existing.params, opts.params);
    ctx.touch(el.id);
    return existing;
  }
  const inst: AudioEffectInstance = {
    instanceId: ctx.ids("fx"),
    effectId,
    intensity: Math.max(0, Math.min(100, opts.intensity ?? 100)),
    params: { ...(opts.params ?? {}) },
  };
  list.push(inst);
  ctx.touch(el.id);
  return inst;
}
