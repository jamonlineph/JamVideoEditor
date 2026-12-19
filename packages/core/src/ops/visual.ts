import type {
  BlendMode,
  ClipAnimation,
  Crop,
  Easing,
  Element,
  Flip,
  ImageElement,
  KeyframeProperty,
  Mask,
  Transform,
  VideoElement,
} from "../schema.js";
import { COLOR_GRADE_KEYS, KEYFRAME_PROPERTIES, parseEffectProperty, type ColorGradeKey, type EffectInstance } from "../schema.js";
import { EditError } from "../errors.js";
import { findCatalogItem } from "../catalog/index.js";
import { EPS, cleanTime } from "../units.js";
import { evaluateKeyframes, upsertKeyframe } from "../keyframes.js";
import { aspectValue, baselineFit, canvasPixelSize, centerCropToAspect, croppedSize } from "../canvas.js";
import { assertUnlocked, isOnMain, requireElement, requireMedia } from "../timeline/query.js";
import { attachToTrack, findOrCreateLane } from "../timeline/tracks.js";
import { defaultColor, defaultMask, defaultTransform } from "../defaults.js";
import type { EditContext } from "./context.js";
import { cloneElement } from "./elements.js";
import { convertToOverlay } from "./arrange.js";
import { trimEndTo } from "./edit.js";

const TRANSFORM_PROPS = ["x", "y", "scale", "rotationDegrees"] as const;
type TransformProp = (typeof TRANSFORM_PROPS)[number];

/** Keyframeable properties for an element: transform, mask and volume, plus its color sliders and effect settings. */
export function keyframeableProperties(el: Element): KeyframeProperty[] {
  const base: KeyframeProperty[] =
    el.type === "audio" ? ["volume"]
    : el.type === "adjustment" ? ["opacity"]
    : el.type === "video" ? [...KEYFRAME_PROPERTIES]
    : KEYFRAME_PROPERTIES.filter((p) => p !== "volume");
  if ("color" in el) base.push(...COLOR_GRADE_KEYS.map((k) => `grade.${k}` as const));
  if ("effects" in el) for (const fx of el.effects) base.push(...effectKeyframeParams(fx).map((param) => `effect.${fx.instanceId}.${param}` as const));
  return base;
}

/** The catalog's numeric parameters for an effect, with their defaults. */
function effectNumberParams(effectId: string): Map<string, number> {
  const params = (findCatalogItem("effects", effectId)?.data as { params?: { name: string; type: string; default: unknown }[] } | undefined)?.params ?? [];
  return new Map(params.filter((p) => p.type === "number").map((p) => [p.name, Number(p.default)]));
}

/** An effect's settings that can change over time: its intensity and numeric parameters (set or defaulted). */
export function effectKeyframeParams(fx: EffectInstance): string[] {
  const set = Object.keys(fx.params).filter((k) => typeof fx.params[k] === "number" && k !== "maskStartSourceSeconds");
  return [...new Set(["intensity", ...effectNumberParams(fx.effectId).keys(), ...set])];
}

function effectOf(el: Element, instanceId: string): EffectInstance | undefined {
  return "effects" in el ? el.effects.find((fx) => fx.instanceId === instanceId) : undefined;
}

/** Static (non-animated) value of a property; used as the keyframe fallback. */
export function keyframeFallback(el: Element, prop: KeyframeProperty): number {
  if (prop === "volume") return "volume" in el ? el.volume : 1;
  if (prop === "opacity") return "opacity" in el ? el.opacity : 1;
  if (prop.startsWith("grade.")) return "color" in el ? el.color.grade[prop.slice(6) as ColorGradeKey] : 0;
  const effect = parseEffectProperty(prop);
  if (effect) {
    const fx = effectOf(el, effect.instanceId);
    if (!fx) return 0;
    const v = effect.param === "intensity" ? fx.intensity : (fx.params[effect.param] ?? effectNumberParams(fx.effectId).get(effect.param));
    return typeof v === "number" ? v : 0;
  }
  if (prop.startsWith("mask.")) {
    if (!("mask" in el)) return 0;
    const key = prop.slice(5) as keyof Mask;
    return el.mask[key] as number;
  }
  if (!("transform" in el)) return 0;
  return el.transform[prop as TransformProp];
}

/** Evaluate a property at a timeline time (keyframes override static values). */
export function evaluateProperty(el: Element, prop: KeyframeProperty, timelineSeconds: number): number {
  return evaluateKeyframes(el.keyframes[prop], timelineSeconds - el.start, keyframeFallback(el, prop));
}

function requireVisual(el: Element): asserts el is Extract<Element, { transform: Transform }> {
  if (!("transform" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no transform`);
}

function requireKeyframeable(el: Element, prop: KeyframeProperty) {
  const effect = parseEffectProperty(prop);
  if (effect && !effectOf(el, effect.instanceId)) {
    throw new EditError("INVALID_ARGUMENT", `No effect instance ${effect.instanceId} on ${el.id}`, { effects: "effects" in el ? el.effects.map((fx) => ({ instanceId: fx.instanceId, effectId: fx.effectId })) : [] });
  }
  if (!keyframeableProperties(el).includes(prop)) {
    throw new EditError("INVALID_ARGUMENT", `Property "${prop}" cannot be keyframed on a ${el.type} element`, {
      allowed: keyframeableProperties(el),
    });
  }
}

/** Convert a timeline time or element-local offset into a validated offset. */
export function resolveOffset(el: Element, opts: { time?: number; offsetSeconds?: number }): number {
  const offset = opts.offsetSeconds ?? (opts.time !== undefined ? opts.time - el.start : undefined);
  if (offset === undefined) throw new EditError("INVALID_ARGUMENT", "Provide either time (timeline seconds) or offsetSeconds (seconds from element start)");
  if (offset < -EPS || offset > el.duration + EPS) {
    throw new EditError("INVALID_RANGE", `Keyframe offset ${offset.toFixed(4)}s is outside element ${el.id} (0..${el.duration}s)`);
  }
  return cleanTime(Math.min(el.duration, Math.max(0, offset)));
}

export interface TransformPatch {
  x?: number;
  y?: number;
  scale?: number;
  rotationDegrees?: number;
  fit?: "cover" | "contain";
}

/**
 * Set transform values. With `time`, animated properties get a keyframe at that time;
 * without it, static values are set (and a warning is emitted for keyframed properties).
 */
export function setTransform(ctx: EditContext, el: Element, patch: TransformPatch, time?: number) {
  requireVisual(el);
  assertUnlocked(ctx.draft, el);
  if (patch.scale !== undefined && patch.scale <= 0) throw new EditError("INVALID_RANGE", "scale must be > 0");
  if (patch.fit) el.transform.fit = patch.fit;
  for (const prop of TRANSFORM_PROPS) {
    const value = patch[prop];
    if (value === undefined) continue;
    const kfs = el.keyframes[prop];
    if (kfs && kfs.length > 0) {
      if (time !== undefined) {
        const offset = resolveOffset(el, { time });
        upsertKeyframe(kfs, { offsetSeconds: offset, value, easing: { type: "linear" } });
      } else {
        el.transform[prop] = value;
        ctx.warn(`${prop} on ${el.id} is keyframed; static value changed but keyframes still drive it (pass time to edit a keyframe)`);
      }
    } else {
      el.transform[prop] = value;
    }
  }
  ctx.touch(el.id);
}

export interface KeyframeSpec {
  property: KeyframeProperty;
  time?: number;
  offsetSeconds?: number;
  value: number;
  easing?: Easing;
}

export function setKeyframe(ctx: EditContext, el: Element, spec: KeyframeSpec): number {
  assertUnlocked(ctx.draft, el);
  requireKeyframeable(el, spec.property);
  validateEasing(spec.easing);
  const offset = resolveOffset(el, spec);
  const list = el.keyframes[spec.property] ?? [];
  upsertKeyframe(list, { offsetSeconds: offset, value: spec.value, easing: spec.easing ?? { type: "linear" } });
  el.keyframes[spec.property] = list;
  ctx.touch(el.id);
  return offset;
}

export function removeKeyframe(ctx: EditContext, el: Element, property: KeyframeProperty, opts: { time?: number; offsetSeconds?: number; all?: boolean }): number {
  assertUnlocked(ctx.draft, el);
  requireKeyframeable(el, property);
  const list = el.keyframes[property];
  if (!list || list.length === 0) throw new EditError("INVALID_ARGUMENT", `No keyframes for ${property} on ${el.id}`);
  if (opts.all) {
    const n = list.length;
    // Keep the animated value at the element start as the static value.
    const v = evaluateKeyframes(list, 0, keyframeFallback(el, property));
    delete el.keyframes[property];
    writeStatic(el, property, v);
    ctx.touch(el.id);
    return n;
  }
  const offset = resolveOffset(el, opts);
  const idx = list.findIndex((k) => Math.abs(k.offsetSeconds - offset) <= 1e-4);
  if (idx < 0) throw new EditError("INVALID_ARGUMENT", `No ${property} keyframe at offset ${offset}s on ${el.id}`, { offsets: list.map((k) => k.offsetSeconds) });
  list.splice(idx, 1);
  if (list.length === 0) delete el.keyframes[property];
  ctx.touch(el.id);
  return 1;
}

function writeStatic(el: Element, prop: KeyframeProperty, value: number) {
  const effect = parseEffectProperty(prop);
  if (effect) {
    const fx = effectOf(el, effect.instanceId);
    if (fx && effect.param === "intensity") fx.intensity = Math.max(0, Math.min(100, value));
    else if (fx) fx.params[effect.param] = value;
  } else if (prop.startsWith("grade.") && "color" in el) {
    const key = prop.slice(6) as ColorGradeKey;
    el.color.grade[key] = Math.max(key === "fade" ? 0 : -100, Math.min(100, value));
  } else if (prop === "volume" && "volume" in el) el.volume = value;
  else if (prop === "opacity" && "opacity" in el) el.opacity = value;
  else if (prop.startsWith("mask.") && "mask" in el) (el.mask as Record<string, unknown>)[prop.slice(5)] = value;
  else if ("transform" in el) el.transform[prop as TransformProp] = value;
}

function validateEasing(easing?: Easing) {
  if (easing?.type === "cubicBezier" && !easing.bezier) throw new EditError("INVALID_ARGUMENT", "cubicBezier easing requires bezier: [x1, y1, x2, y2]");
}

export function setKeyframeEasing(ctx: EditContext, el: Element, property: KeyframeProperty, opts: { time?: number; offsetSeconds?: number }, easing: Easing) {
  validateEasing(easing);
  const list = el.keyframes[property];
  if (!list || list.length === 0) throw new EditError("INVALID_ARGUMENT", `No keyframes for ${property} on ${el.id}`);
  const offset = resolveOffset(el, opts);
  const kf = list.find((k) => Math.abs(k.offsetSeconds - offset) <= 1e-4);
  if (!kf) throw new EditError("INVALID_ARGUMENT", `No ${property} keyframe at offset ${offset}s on ${el.id}`, { offsets: list.map((k) => k.offsetSeconds) });
  kf.easing = easing;
  ctx.touch(el.id);
}

// ---------------------------------------------------------------- crop / flip / opacity / mask

function requireCroppable(el: Element): asserts el is VideoElement | ImageElement {
  if (el.type !== "video" && el.type !== "image") throw new EditError("INVALID_ELEMENT_TYPE", `Crop/flip need a video or image element; ${el.id} is ${el.type}`);
}

export function setCrop(ctx: EditContext, el: Element, crop: Crop | undefined) {
  requireCroppable(el);
  assertUnlocked(ctx.draft, el);
  if (crop) {
    if (crop.left + crop.right >= 0.99 || crop.top + crop.bottom >= 0.99) throw new EditError("INVALID_RANGE", "Crop leaves no visible area");
    el.crop = crop;
  } else delete el.crop;
  ctx.touch(el.id);
}

/**
 * Crop without moving what stays: the kept part of the picture stays exactly where it is on the
 * canvas (same size and place), as when cropping in a photo editor. Without this, a new crop is
 * re-fitted to the canvas around the clip's center. Position and scale keyframes are left alone.
 */
export function cropInPlace(ctx: EditContext, el: Element, crop: Crop | undefined) {
  requireCroppable(el);
  const before = el.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  setCrop(ctx, el, crop);
  const after = crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const media = ctx.draft.media[el.mediaId];
  if (!media?.width || !media.height) return;
  const size = { width: media.width, height: media.height };
  const canvas = canvasPixelSize(ctx.draft.canvas);
  const t = el.transform;
  const keyed = (p: string) => (el.keyframes as Record<string, unknown[] | undefined>)[p]?.length;
  // The whole (uncropped) frame as it is drawn now.
  const shown = baselineFit(canvas, croppedSize(size, before), t.fit);
  const fullW = (shown.width * t.scale) / Math.max(0.01, 1 - before.left - before.right);
  const fullH = (shown.height * t.scale) / Math.max(0.01, 1 - before.top - before.bottom);
  // Center of a crop window relative to the frame's center, before rotation (flips mirror it).
  const offset = (c: Crop) => ({
    x: ((c.left - c.right) / 2) * fullW * (el.flip.horizontal ? -1 : 1),
    y: ((c.top - c.bottom) / 2) * fullH * (el.flip.vertical ? -1 : 1),
  });
  const o0 = offset(before);
  const o1 = offset(after);
  const a = (t.rotationDegrees * Math.PI) / 180;
  const dx = o1.x - o0.x;
  const dy = o1.y - o0.y;
  if (!keyed("x")) t.x = cleanTime(t.x + (dx * Math.cos(a) - dy * Math.sin(a)) / canvas.width);
  if (!keyed("y")) t.y = cleanTime(t.y + (dx * Math.sin(a) + dy * Math.cos(a)) / canvas.height);
  if (!keyed("scale")) {
    const base = baselineFit(canvas, croppedSize(size, after), t.fit);
    const want = fullW * Math.max(0.01, 1 - after.left - after.right);
    if (base.width > 0) t.scale = Math.min(50, Math.max(0.01, want / base.width));
  }
}

export function setFlip(ctx: EditContext, el: Element, flip: Partial<Flip>) {
  requireCroppable(el);
  assertUnlocked(ctx.draft, el);
  el.flip = { ...el.flip, ...flip };
  ctx.touch(el.id);
}

export function setOpacity(ctx: EditContext, el: Element, opacity: number) {
  if (!("opacity" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no opacity`);
  assertUnlocked(ctx.draft, el);
  el.opacity = opacity;
  if (el.keyframes.opacity?.length) ctx.warn(`opacity on ${el.id} is keyframed; keyframes still drive it`);
  ctx.touch(el.id);
}

export function setBlendMode(ctx: EditContext, el: Element, mode: BlendMode) {
  if (!("blendMode" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no blend mode`);
  assertUnlocked(ctx.draft, el);
  el.blendMode = mode;
  ctx.touch(el.id);
}

export function setMask(ctx: EditContext, el: Element, patch: Partial<Mask>) {
  requireVisual(el);
  assertUnlocked(ctx.draft, el);
  const base = patch.type && patch.type !== el.mask.type && el.mask.type === "none" ? { ...defaultMask(), ...presetMask(patch.type) } : el.mask;
  el.mask = { ...base, ...patch };
  ctx.touch(el.id);
}

function presetMask(type: Mask["type"]): Partial<Mask> {
  switch (type) {
    case "line":
      return { sizeW: 2, sizeH: 1, centerY: 0.5 };
    case "shutter":
      return { sizeW: 2, sizeH: 0.4 };
    case "ellipse":
      return { sizeW: 0.6, sizeH: 0.6 };
    default:
      return {};
  }
}

// ---------------------------------------------------------------- clip animation

export type ClipAnimationPatch = {
  in?: { id: string; durationSeconds?: number } | null;
  out?: { id: string; durationSeconds?: number } | null;
  combo?: { id: string; durationSeconds?: number } | null;
};

/** Set, update, or clear CapCut-style In / Out / Combo animations on any visual element. */
export function setClipAnimation(ctx: EditContext, el: Element, patch: ClipAnimationPatch) {
  requireVisual(el);
  assertUnlocked(ctx.draft, el);
  const next: ClipAnimation = { ...(el.clipAnimation ?? {}) };
  for (const slot of ["in", "out", "combo"] as const) {
    const spec = patch[slot];
    if (spec === undefined) continue;
    if (spec === null || spec.id === "none" || spec.id === "") {
      delete next[slot];
      continue;
    }
    const def = findCatalogItem("clipAnimations", spec.id)?.data as { slot: string; defaultDurationSeconds: number } | undefined;
    if (!def) throw new EditError("CATALOG_ITEM_NOT_FOUND", `Unknown clip animation "${spec.id}"`);
    const dur = Math.max(0.05, Math.min(10, spec.durationSeconds ?? def.defaultDurationSeconds));
    next[slot] = { id: spec.id, durationSeconds: cleanTime(dur) };
  }
  if (next.in || next.out || next.combo) el.clipAnimation = next;
  else delete el.clipAnimation;
  ctx.touch(el.id);
}

// ---------------------------------------------------------------- split screen

export type SplitScreenLayoutId =
  | "stack2"
  | "side2"
  | "stack3"
  | "side3"
  | "quad4"
  | "big_left_2_right"
  | "pip_corner"
  | "split_thirds";

export interface SplitScreenOptions {
  elementIds: string[];
  layout: SplitScreenLayoutId;
  /** Gap between panels as a fraction of canvas size. */
  gap: number;
  background: { type: "blur" | "solid"; color?: string; blurAmount?: number };
}

interface PanelSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

function splitSlots(layout: SplitScreenLayoutId, gap: number): PanelSlot[] {
  const g = Math.max(0, Math.min(0.15, gap));
  switch (layout) {
    case "side2": {
      const w = (1 - g) / 2;
      return [{ x: w / 2, y: 0.5, w, h: 1 }, { x: 1 - w / 2, y: 0.5, w, h: 1 }];
    }
    case "stack3": {
      const h = (1 - 2 * g) / 3;
      return [{ x: 0.5, y: h / 2, w: 1, h }, { x: 0.5, y: 0.5, w: 1, h }, { x: 0.5, y: 1 - h / 2, w: 1, h }];
    }
    case "side3": {
      const w = (1 - 2 * g) / 3;
      return [{ x: w / 2, y: 0.5, w, h: 1 }, { x: 0.5, y: 0.5, w, h: 1 }, { x: 1 - w / 2, y: 0.5, w, h: 1 }];
    }
    case "quad4": {
      const w = (1 - g) / 2;
      const h = (1 - g) / 2;
      return [
        { x: w / 2, y: h / 2, w, h },
        { x: 1 - w / 2, y: h / 2, w, h },
        { x: w / 2, y: 1 - h / 2, w, h },
        { x: 1 - w / 2, y: 1 - h / 2, w, h },
      ];
    }
    case "big_left_2_right": {
      const w = (1 - g) / 2;
      const h = (1 - g) / 2;
      return [
        { x: w / 2, y: 0.5, w, h: 1 },
        { x: 1 - w / 2, y: h / 2, w, h },
        { x: 1 - w / 2, y: 1 - h / 2, w, h },
      ];
    }
    case "pip_corner":
      return [{ x: 0.5, y: 0.5, w: 1, h: 1 }, { x: 0.78, y: 0.76, w: 0.36, h: 0.36 }];
    case "split_thirds": {
      const hTop = (1 - g) * 0.65;
      const hBot = 1 - g - hTop;
      return [{ x: 0.5, y: hTop / 2, w: 1, h: hTop }, { x: 0.5, y: 1 - hBot / 2, w: 1, h: hBot }];
    }
    case "stack2":
    default: {
      const h = (1 - g) / 2;
      return [{ x: 0.5, y: h / 2, w: 1, h }, { x: 0.5, y: 1 - h / 2, w: 1, h }];
    }
  }
}

/**
 * One-step split screen supporting 8 layouts (`stack2`, `side2`, `stack3`, `side3`, `quad4`,
 * `big_left_2_right`, `pip_corner`, `split_thirds`). Panels are placed on overlay lanes; the first
 * element keeps carrying timing and audio underneath as a blurred or solid background.
 */
export function splitScreen(ctx: EditContext, opts: SplitScreenOptions): { panelIds: string[]; backgroundId: string } {
  const project = ctx.draft;
  if (opts.elementIds.length < 1 || opts.elementIds.length > 4) throw new EditError("INVALID_ARGUMENT", "splitScreen takes one to four elements");
  const els = opts.elementIds.map((id) => requireElement(project, id));
  for (const el of els) {
    if (el.type !== "video" && el.type !== "image") throw new EditError("INVALID_ELEMENT_TYPE", `splitScreen needs video or image elements; ${el.id} is ${el.type}`);
    assertUnlocked(project, el);
  }
  const slots = splitSlots(opts.layout, opts.gap);
  const a = els[0] as VideoElement | ImageElement;
  const start = a.start;
  const end = a.start + a.duration;

  for (let i = 1; i < els.length; i++) {
    if (isOnMain(project, els[i])) convertToOverlay(ctx, els[i], { start });
  }

  const canvasPx = canvasPixelSize(project.canvas);
  const configurePanel = (el: VideoElement | ImageElement, slot: PanelSlot) => {
    const media = requireMedia(project, el.mediaId);
    const panelAspect = (canvasPx.width * slot.w) / (canvasPx.height * slot.h);
    el.crop = media.width && media.height ? centerCropToAspect({ width: media.width, height: media.height }, panelAspect) : el.crop;
    const isFull = slot.w >= 0.99 && slot.h >= 0.99;
    el.transform = defaultTransform({ fit: isFull ? "cover" : "contain", x: slot.x, y: slot.y });
    if (!isFull && media.width && media.height) {
      const fitted = baselineFit(canvasPx, croppedSize({ width: media.width, height: media.height }, el.crop ?? { left: 0, top: 0, right: 0, bottom: 0 }), "contain");
      const scaleW = (canvasPx.width * slot.w) / Math.max(1, fitted.width);
      const scaleH = (canvasPx.height * slot.h) / Math.max(1, fitted.height);
      el.transform.scale = Math.min(50, Math.max(0.05, Math.min(scaleW, scaleH)));
    }
    for (const p of ["x", "y", "scale", "rotationDegrees"] as const) delete el.keyframes[p];
    ctx.touch(el.id);
  };

  const makePanelFrom = (src: VideoElement | ImageElement): VideoElement | ImageElement => {
    const dup = cloneElement(src);
    dup.id = ctx.ids("el");
    delete dup.anchor;
    dup.start = start;
    if (dup.type === "video") {
      dup.muted = true;
      delete dup.linkedAudioId;
    }
    project.elements[dup.id] = dup;
    const lane = findOrCreateLane(ctx, "overlay", start, start + dup.duration, { excludeId: dup.id });
    attachToTrack(project, dup, lane);
    ctx.positioned.add(dup.id);
    ctx.created.push(dup.id);
    return dup;
  };

  const panels: (VideoElement | ImageElement)[] = [];
  for (let i = 0; i < slots.length; i++) {
    let panel: VideoElement | ImageElement;
    if (i === 0) {
      panel = isOnMain(project, a) ? makePanelFrom(a) : a;
    } else if (i < els.length) {
      panel = project.elements[els[i].id] as VideoElement | ImageElement;
      panel.start = start;
      ctx.positioned.add(panel.id);
      if (panel.start + panel.duration > end + EPS) trimEndTo(ctx, panel, end);
    } else {
      panel = makePanelFrom(a);
    }
    configurePanel(panel, slots[i]);
    panels.push(panel);
  }

  // Background.
  let backgroundId: string;
  if (opts.background.type === "blur") {
    let bg: VideoElement | ImageElement = a;
    if (!isOnMain(project, a)) {
      bg = makePanelFrom(a);
      // Background must sit below the panels: move it to a fresh lane just above main.
      const lane = findOrCreateLane(ctx, "overlay", bg.start, bg.start + bg.duration, { excludeId: bg.id });
      attachToTrack(project, bg, lane);
      const idx = project.tracks.indexOf(lane);
      project.tracks.splice(idx, 1);
      project.tracks.splice(1, 0, lane);
    }
    bg.transform = defaultTransform({ fit: "cover" });
    bg.effects = bg.effects.filter((e) => e.effectId !== "blur");
    bg.effects.push({ instanceId: ctx.ids("fx"), effectId: "blur", intensity: opts.background.blurAmount ?? 60, params: {} });
    ctx.touch(bg.id);
    backgroundId = bg.id;
  } else {
    const color = opts.background.color ?? "#000000";
    const shapeId = ctx.ids("el");
    project.elements[shapeId] = {
      type: "shape",
      id: shapeId,
      trackId: "",
      name: "Split screen background",
      start,
      duration: cleanTime(end - start),
      transform: defaultTransform({ fit: "contain" }),
      opacity: 1,
      blendMode: "normal",
      mask: defaultMask(),
      keyframes: {},
      color: defaultColor(),
      effects: [],
      shape: "rectangle",
      widthNorm: 1,
      heightNorm: 1,
      fillColor: color.toUpperCase(),
      strokeWidth: 0,
      cornerRadius: 0,
    };
    const shapeEl = project.elements[shapeId];
    const lane = findOrCreateLane(ctx, "shape", start, end, { excludeId: shapeId });
    attachToTrack(project, shapeEl, lane);
    // Place the background lane directly above the main track (below the panels).
    const idx = project.tracks.indexOf(lane);
    project.tracks.splice(idx, 1);
    project.tracks.splice(1, 0, lane);
    ctx.positioned.add(shapeId);
    ctx.created.push(shapeId);
    backgroundId = shapeId;
  }
  void aspectValue;
  return { panelIds: panels.map((p) => p.id), backgroundId };
}
