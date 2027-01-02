import type {
  CaptionElement,
  CaptionWord,
  CompoundElement,
  ColorGrade,
  ColorSettings,
  Crop,
  EffectEasing,
  EffectInstance,
  Element,
  Flip,
  ImageElement,
  Mask,
  Project,
  ShapeElement,
  StickerElement,
  TextElement,
  TextStyle,
  VideoElement,
} from "../schema.js";
import { COLOR_GRADE_KEYS, parseEffectProperty, type ColorGradeKey, type KeyframeProperty } from "../schema.js";
import { EPS, exactFps } from "../units.js";
import { baselineFit, croppedSize } from "../canvas.js";
import { evaluateProperty } from "../ops/visual.js";
import { isAudioKind, mainTrack, mainTrackDuration, compositionDuration } from "../timeline/query.js";
import { findCatalogItem } from "../catalog/index.js";
import { defaultTextStyle } from "../defaults.js";
import type { CaptionLook, CaptionStyleData } from "../catalog/captionStyles.js";
import { TEXT_ANIMATIONS } from "../catalog/textAnimations.js";
import { TEXT_BLOCKS, TEXT_BLOCK_LOOPS, type BlockState } from "./textBlocks.js";
import { FOCUS_MODES, highlightFor, titleWordStarts, wordFocus, type WordFocus } from "./wordFocus.js";
import type { FilterData } from "../catalog/filters.js";
import { SPOKEN_WORD_SECONDS, TEXT_RECIPES, type TextMotion } from "./textMotion.js";
import { TRANSITION_RECIPES } from "./effectRecipes.js";
import { motionPasses, resolveEffects, type ClipClock, type ResolvedEffect } from "./recipes.js";
import { sourceTimeAt } from "./timeMap.js";
import { pictureSource } from "../ops/smooth.js";
import { MAX_NESTING, sequenceProject } from "../timeline/sequences.js";

export interface RenderSize {
  width: number;
  height: number;
}

export interface ResolvedColor {
  /** Grade sliders with the filter look already folded in. */
  grade: ColorGrade;
  wheels: ColorSettings["wheels"];
  hsl: ColorSettings["hsl"];
  curves: ColorSettings["curves"];
  /** What the filter adds to the wheels, and the curves it applies first, at its intensity. */
  look?: { wheels: Partial<ColorSettings["wheels"]>; curves?: ColorSettings["curves"] };
  lut?: { id: string; cubePath?: string; intensity: number };
}

interface LayerCommon {
  elementId: string;
  /** Center in output pixels. */
  cx: number;
  cy: number;
  rotationDegrees: number;
  opacity: number;
  blendMode: string;
  mask: Mask;
  color: ResolvedColor | null;
  effects: ResolvedEffect[];
  /** Effects limited to (or around) a tracked subject; drawn with the masks in MediaLayer.subjectMasks. */
  subjectEffects: ResolvedEffect[];
}

export interface MediaLayer extends LayerCommon {
  kind: "media";
  mediaKind: "video" | "image";
  mediaId: string;
  width: number;
  height: number;
  crop: Crop;
  flip: Flip;
  /** Source timestamp to show. */
  sourceSeconds: number;
  reversed: boolean;
  sourceInSourceSeconds: number;
  sourceDurationSourceSeconds: number;
  /** Per-frame subject masks for subject effects (mask video media and the matching mask time). */
  subjectMasks: { instanceId: string; maskMediaId: string; maskSeconds: number; /** Where the subject was at other moments. */ moments?: { offset: number; maskSeconds: number }[] }[];
  /** Other moments of the clip its effects are drawn with. */
  sourceFrames?: { offset: number; sourceSeconds: number }[];
}

export interface TextLayer extends LayerCommon {
  kind: "text";
  text: string;
  style: TextStyle;
  fontPx: number;
  maxWidthPx: number;
  emphasis: TextElement["emphasis"];
  /** 0..1 fraction of the text revealed (typewriter-style animations). */
  reveal: number;
  revealUnit: "char" | "word";
  /** Gaussian blur radius in pixels (blur in / blur out animations). */
  blurPx: number;
  /** Extra transparent margin around the text raster so the blur is not clipped. Constant for the element. */
  blurPadPx: number;
  /** Pieces of the text that move on their own right now. */
  motions?: TextMotion[];
  /** Stretches the finished text (across, down). */
  stretch?: { x: number; y: number };
  /** Part of the text uncovered, from its left edge. */
  wipe?: number;
  /** A color laid over the letters. */
  tint?: { color: string; amount: number };
  glitch?: { amount: number; seed: number };
  /** The word an animation is at. */
  focus?: WordFocus;
  /** Draw a typing cursor after the last letter shown. */
  cursor?: boolean;
}

export interface CaptionLayer extends LayerCommon {
  kind: "caption";
  words: CaptionWord[];
  localSeconds: number;
  style: TextStyle;
  fontPx: number;
  maxWidthPx: number;
  mode: CaptionStyleData["mode"];
  maxWords: number;
  /** Starts a new line after this many words. */
  wordsPerLine?: number;
  highlightColor: string;
  activeWordScale: number;
  motions?: TextMotion[];
  /** What the caption style draws beyond its mode. */
  look?: CaptionLook;
}

export interface ShapeLayer extends LayerCommon {
  kind: "shape";
  shape: ShapeElement["shape"];
  width: number;
  height: number;
  fillColor: string;
  gradientToColor?: string;
  strokeColor?: string;
  strokeWidthPx: number;
  cornerRadius: number;
}

export interface StickerLayer extends LayerCommon {
  kind: "sticker";
  width: number;
  height: number;
  stickerId: string;
  svgPath: string;
  fillColor: string;
}

/** A compound clip: its nested sequence's layers, drawn together and then placed like one picture. */
export interface GroupLayer extends LayerCommon {
  kind: "group";
  /** Size of the group's picture (the canvas size times the clip's scale). */
  width: number;
  height: number;
  layers: SceneLayer[];
}

export interface AdjustmentLayer {
  kind: "adjustment";
  elementId: string;
  opacity: number;
  color: ResolvedColor | null;
  effects: ResolvedEffect[];
}

export interface TransitionLayer {
  kind: "transition";
  elementId: string;
  type: string;
  /** 0..1 */
  progress: number;
  /** Settings and easing that differ from the transition's defaults. */
  params?: Record<string, number>;
  easing?: EffectEasing;
  from: MediaLayer | GroupLayer | null;
  to: MediaLayer | GroupLayer | null;
}

export type DrawLayer = MediaLayer | TextLayer | CaptionLayer | ShapeLayer | StickerLayer | GroupLayer;
export type SceneLayer = DrawLayer | AdjustmentLayer | TransitionLayer;

export interface Scene {
  timeSeconds: number;
  width: number;
  height: number;
  backgroundColor: string;
  layers: SceneLayer[];
}

const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };

function isIdentityCurve(points: { x: number; y: number }[]) {
  return points.every((p) => Math.abs(p.x - p.y) < 1e-6);
}

const STRAIGHT = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
const IDENTITY_CURVES: ColorSettings["curves"] = { luma: STRAIGHT, red: STRAIGHT, green: STRAIGHT, blue: STRAIGHT };

const filterOf = ({ filter }: ColorSettings): { data: Partial<FilterData>; amount: number } | null =>
  filter ? { data: (findCatalogItem("filters", filter.id)?.data as FilterData | undefined) ?? {}, amount: filter.intensity / 100 } : null;

/** Grain, glow and the like that come with a filter, at its intensity. Drawn before the clip's own effects. */
function filterEffects(color: ColorSettings): EffectInstance[] {
  const filter = filterOf(color);
  if (!filter?.data.effects || filter.amount <= 0) return [];
  return filter.data.effects.map((fx) => ({ ...fx, instanceId: "filter", intensity: fx.intensity * filter.amount }));
}

/** Folds the filter look into the grade; returns null when nothing would change the image. */
export function resolveColor(color: ColorSettings): ResolvedColor | null {
  const grade = { ...color.grade };
  const filter = filterOf(color);
  let look: ResolvedColor["look"];
  if (filter) {
    const { data, amount } = filter;
    for (const k of COLOR_GRADE_KEYS) {
      const add = (data.grade?.[k] ?? 0) * amount;
      grade[k] = Math.max(k === "fade" ? 0 : -100, Math.min(100, grade[k] + add));
    }
    if (amount > 0 && (data.wheels || data.curves))
      look = {
        wheels: Object.fromEntries(Object.entries(data.wheels ?? {}).map(([k, w]) => [k, { ...w, intensity: w.intensity * amount }])),
        ...(data.curves && { curves: { ...IDENTITY_CURVES, ...Object.fromEntries(Object.entries(data.curves).map(([k, pts]) => [k, pts.map((p) => ({ x: p.x, y: p.x + (p.y - p.x) * amount }))])) } }),
      };
  }
  const gradeIdentity = COLOR_GRADE_KEYS.every((k) => grade[k] === 0);
  const wheelsIdentity = Object.values(color.wheels).every((w) => w.intensity === 0);
  const hslIdentity = Object.values(color.hsl).every((b) => b.hue === 0 && b.saturation === 0 && b.luminance === 0);
  const curvesIdentity = Object.values(color.curves).every(isIdentityCurve);
  if (gradeIdentity && wheelsIdentity && hslIdentity && curvesIdentity && !look && !color.lut) return null;
  return { grade, wheels: color.wheels, hsl: color.hsl, curves: color.curves, ...(look && { look }), ...(color.lut ? { lut: color.lut } : {}) };
}

type Looks = Extract<Element, { color: ColorSettings; effects: EffectInstance[] }>;

/** Color settings and effects at time t: keyframed grade sliders and effect settings applied. */
export function animatedLook(el: Looks, t: number): { color: ColorSettings; effects: EffectInstance[] } {
  let color = el.color;
  let effects = el.effects;
  for (const [prop, kfs] of Object.entries(el.keyframes) as [KeyframeProperty, unknown[] | undefined][]) {
    if (!kfs?.length) continue;
    if (prop.startsWith("grade.")) {
      const key = prop.slice(6) as ColorGradeKey;
      if (color === el.color) color = { ...el.color, grade: { ...el.color.grade } };
      color.grade[key] = Math.max(key === "fade" ? 0 : -100, Math.min(100, evaluateProperty(el, prop, t)));
      continue;
    }
    const target = parseEffectProperty(prop);
    if (!target) continue;
    const i = effects.findIndex((fx) => fx.instanceId === target.instanceId);
    if (i < 0) continue;
    if (effects === el.effects) effects = [...el.effects];
    const value = evaluateProperty(el, prop, t);
    effects[i] = target.param === "intensity"
      ? { ...effects[i], intensity: Math.max(0, Math.min(100, value)) }
      : { ...effects[i], params: { ...effects[i].params, [target.param]: value } };
  }
  return { color, effects };
}

function resolveMask(el: Element & { mask: Mask }, t: number): Mask {
  const m = el.mask;
  if (m.type === "none") return m;
  const v = (k: "centerX" | "centerY" | "sizeW" | "sizeH" | "rotation" | "feather" | "cornerRadius") => (el.keyframes[`mask.${k}`]?.length ? evaluateProperty(el, `mask.${k}`, t) : m[k]);
  return { ...m, centerX: v("centerX"), centerY: v("centerY"), sizeW: v("sizeW"), sizeH: v("sizeH"), rotation: v("rotation"), feather: v("feather"), cornerRadius: v("cornerRadius") };
}

/** Time of the frame on the outermost timeline, also inside compound clips (evaluation is synchronous). */
let frameSeconds = 0;
/** The project's beats around that frame, on the outermost timeline. */
let frameBeats: readonly number[] = [];
const clipClock = (el: Element, t: number): ClipClock => ({
  localSeconds: t - el.start, durationSeconds: el.duration, timelineSeconds: frameSeconds,
  ...("effects" in el && el.effects.some((fx) => fx.timing?.mode === "beat") && { beats: frameBeats.map((b) => b - frameSeconds + t - el.start) }),
});

type Visual = Exclude<Element, { type: "audio" | "adjustment" }>;

function common(el: Visual, t: number, size: RenderSize): LayerCommon & { scale: number } {
  const look = animatedLook(el, t);
  const { effects, motion } = resolveEffects([...filterEffects(look.color), ...look.effects], clipClock(el, t));
  return {
    elementId: el.id,
    cx: (evaluateProperty(el, "x", t) + motion.x) * size.width,
    cy: (evaluateProperty(el, "y", t) + motion.y) * size.height,
    rotationDegrees: evaluateProperty(el, "rotationDegrees", t) + motion.rotation,
    scale: evaluateProperty(el, "scale", t) * motion.scale,
    opacity: Math.max(0, Math.min(1, evaluateProperty(el, "opacity", t))) * motion.opacity,
    blendMode: el.blendMode,
    mask: resolveMask(el, t),
    color: resolveColor(look.color),
    // Subject effects run in their own pass with a mask (see MediaLayer.subjectMasks).
    effects: effects.filter((fx) => !fx.subjectMaskId),
    subjectEffects: effects.filter((fx) => !!fx.subjectMaskId),
  };
}

function mediaLayer(project: Project, el: VideoElement | ImageElement, t: number, size: RenderSize, extrapolate = false): MediaLayer {
  const { scale, ...base } = common(el, t, size);
  const media = project.media[el.mediaId];
  const dims = { width: media?.width ?? size.width, height: media?.height ?? size.height };
  const crop = el.crop ?? NO_CROP;
  const fitted = baselineFit(size, croppedSize(dims, crop), el.transform.fit);
  const sourceSeconds = el.type === "video" ? sourceTimeAt(project, el, t, { extrapolate }) : 0;
  const { sourceFrames: moments } = sourceFrames(project, el, t, base.effects, extrapolate);
  const source = el.type === "video" ? pictureSource(el, sourceSeconds, moments?.map((m) => m.sourceSeconds)) : { mediaId: el.mediaId, offsetSeconds: 0 };
  return {
    ...base,
    kind: "media",
    mediaKind: el.type,
    mediaId: source.mediaId,
    width: fitted.width * scale,
    height: fitted.height * scale,
    crop,
    flip: el.flip,
    sourceSeconds: sourceSeconds - source.offsetSeconds,
    reversed: el.type === "video" ? el.reversed : false,
    sourceInSourceSeconds: el.type === "video" ? el.sourceInSourceSeconds - source.offsetSeconds : 0,
    sourceDurationSourceSeconds: el.type === "video" ? el.sourceDurationSourceSeconds : 0,
    subjectMasks: subjectMasks(project, el, t, sourceSeconds, base.subjectEffects),
    ...(moments && { sourceFrames: moments.map((m) => ({ ...m, sourceSeconds: m.sourceSeconds - source.offsetSeconds })) }),
  };
}

/** Where in the source the other moments are that effects ask for. Before the clip starts there is only its first frame. */
function sourceFrames(project: Project, el: VideoElement | ImageElement, t: number, effects: ResolvedEffect[], extrapolate: boolean): Pick<MediaLayer, "sourceFrames"> {
  const offsets = [...new Set(effects.flatMap((fx) => fx.frames ?? []))];
  if (!offsets.length) return {};
  const at = (offset: number) => (extrapolate ? t + offset : Math.max(el.start, Math.min(el.start + el.duration, t + offset)));
  return { sourceFrames: offsets.map((offset) => ({ offset, sourceSeconds: el.type === "video" ? sourceTimeAt(project, el, at(offset), { extrapolate }) : 0 })) };
}

/** A transition's own effects, added to both its clips. */
function withTransitionEffects(project: Project, type: string, progress: number, t: number, el: Element, layer: MediaLayer | GroupLayer | null) {
  const recipe = TRANSITION_RECIPES[type];
  if (!recipe || !layer) return layer;
  const added = resolveEffects([{ instanceId: "transition", effectId: type, intensity: 100, params: {} }], { localSeconds: progress, durationSeconds: 1 }, () => recipe).effects;
  const effects = [...layer.effects, ...added];
  return layer.kind === "media" && (el.type === "video" || el.type === "image") ? { ...layer, effects, ...sourceFrames(project, el, t, effects, true) } : { ...layer, effects };
}

/** Subject effects reference a mask video; its frame 0 matches `maskStartSourceSeconds` of the clip's source. */
function subjectMasks(project: Project, el: VideoElement | ImageElement, t: number, sourceSeconds: number, resolved: ResolvedEffect[]): MediaLayer["subjectMasks"] {
  return el.effects
    .filter((fx) => fx.subjectMaskId && project.media[fx.subjectMaskId])
    .map((fx) => {
      const inMask = (seconds: number) => Math.max(0, seconds - (typeof fx.params.maskStartSourceSeconds === "number" ? fx.params.maskStartSourceSeconds : 0));
      const offsets = resolved.find((r) => r.instanceId === fx.instanceId && r.frames)?.frames;
      const at = (offset: number) => Math.max(el.start, Math.min(el.start + el.duration, t + offset));
      return {
        instanceId: fx.instanceId,
        maskMediaId: fx.subjectMaskId!,
        maskSeconds: inMask(sourceSeconds),
        ...(offsets && { moments: offsets.map((offset) => ({ offset, maskSeconds: inMask(el.type === "video" ? sourceTimeAt(project, el, at(offset)) : 0) })) }),
      };
    });
}

/** A cutout sticker is drawn like an image: its cutout PNG is a media asset. */
function cutoutLayer(project: Project, el: StickerElement, t: number, size: RenderSize): MediaLayer {
  const { scale, ...base } = common(el, t, size);
  const media = project.media[el.cutoutMaskId!];
  const fitted = baselineFit(size, { width: media.width ?? 512, height: media.height ?? 512 }, "contain");
  return {
    ...base,
    kind: "media",
    mediaKind: "image",
    mediaId: media.id,
    width: fitted.width * scale,
    height: fitted.height * scale,
    crop: NO_CROP,
    flip: { horizontal: false, vertical: false },
    sourceSeconds: 0,
    reversed: false,
    sourceInSourceSeconds: 0,
    sourceDurationSourceSeconds: 0,
    subjectMasks: [],
  };
}

interface Anim {
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  rotation: number;
  reveal: number;
  revealUnit: "char" | "word";
  /** Blur radius as a fraction of the font size. */
  blur: number;
  // Animations of the title as a whole (textBlocks.ts).
  zoomX: number;
  zoomY: number;
  wipe: number;
  tint: number;
  glitch: BlockState["glitch"];
}

/** Strongest blur of the blur in / out animations, as a fraction of the font size. */
export const TEXT_BLUR_MAX = 0.5;

const TAU = Math.PI * 2;
const easeOut = (p: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);

type AnimationRef = NonNullable<TextElement["animation"]["in"]>;

/** A setting of a text animation: what was chosen, or the usual value. */
export function animationParam(ref: AnimationRef, name: string): number | boolean | string | undefined {
  return ref.params?.[name] ?? TEXT_ANIMATIONS.find((a) => a.id === ref.id)?.settings?.find((s) => s.name === name)?.default;
}

/** The color an animation highlights with. */
function highlightColor(el: TextElement, ref: AnimationRef): string {
  const own = ref.params?.color;
  return typeof own === "string" ? own : highlightFor(el.style, ref.id);
}

/** The animations of a title that move its pieces, while they run. */
function textMotions(el: TextElement, localSeconds: number): TextMotion[] {
  const out: TextMotion[] = [];
  for (const slot of ["in", "out", "loop"] as const) {
    const ref = el.animation[slot];
    const recipe = ref && TEXT_RECIPES[ref.id];
    if (!recipe) continue;
    const seconds = slot === "loop" ? ref.durationSeconds : Math.min(ref.durationSeconds, el.duration);
    const starts = slot === "in" && recipe.unit === "word" && el.wordTimes ? titleWordStarts(el, seconds) : undefined;
    const end = starts ? (starts.at(-1) ?? 0) + SPOKEN_WORD_SECONDS : seconds;
    if (slot === "in" ? localSeconds < end : slot === "out" ? el.duration - localSeconds < seconds : true) out.push({ recipe, slot, seconds, localSeconds, durationSeconds: el.duration, ...(recipe.alt && { color: highlightColor(el, ref) }), ...(starts && el.wordTimes?.length === starts.length && { starts }) });
  }
  return out;
}

function titleFocus(el: TextElement, localSeconds: number): { focus?: WordFocus } {
  const ref = el.animation.in;
  const mode = ref && FOCUS_MODES[ref.id];
  const focus = mode && wordFocus(el, mode, Math.min(ref.durationSeconds, el.duration), localSeconds, highlightColor(el, ref));
  return focus ? { focus } : {};
}

/** Evaluates in / out / loop text animations at an element-local time. */
export function evaluateTextAnimation(el: TextElement, local: number): Anim {
  const a: Anim = { opacity: 1, dx: 0, dy: 0, scale: 1, rotation: 0, reveal: 1, revealUnit: "char", blur: 0, zoomX: 1, zoomY: 1, wipe: 1, tint: 0, glitch: null };
  const block = (s: Partial<BlockState>) => {
    a.dx += s.dx ?? 0;
    a.dy += s.dy ?? 0;
    a.rotation += s.rotation ?? 0;
    a.zoomX *= s.zoomX ?? 1;
    a.zoomY *= s.zoomY ?? 1;
    a.opacity *= s.opacity ?? 1;
    a.blur = Math.max(a.blur, s.blur ?? 0);
    a.wipe = Math.min(a.wipe, s.wipe ?? 1);
    a.tint = Math.max(a.tint, s.tint ?? 0);
    a.glitch = s.glitch ?? a.glitch;
  };
  const enter = (ref: AnimationRef, lin: number) => {
    const { id } = ref;
    if (TEXT_BLOCKS[id]) {
      const angle = animationParam(ref, "angle");
      return block(TEXT_BLOCKS[id](Math.min(1, lin), { seconds: ref.durationSeconds, angle: typeof angle === "number" ? angle : 90 }));
    }
    // Moves in pieces (textMotions), or goes from word to word (wordFocus).
    if (TEXT_RECIPES[id] || FOCUS_MODES[id]) return;
    const p = easeOut(lin);
    switch (id) {
      case "slide_up":
        a.dy += (1 - p) * 0.08;
        a.opacity *= p;
        break;
      case "slide_down":
        a.dy -= (1 - p) * 0.08;
        a.opacity *= p;
        break;
      case "slide_left":
        a.dx += (1 - p) * 0.15;
        a.opacity *= p;
        break;
      case "slide_right":
        a.dx -= (1 - p) * 0.15;
        a.opacity *= p;
        break;
      case "zoom_in":
      case "zoom_out":
        a.scale *= 0.6 + 0.4 * p;
        a.opacity *= p;
        break;
      case "pop_in":
      case "pop_out":
        a.scale *= 0.5 + 0.5 * p + 0.2 * Math.sin(Math.PI * Math.min(1, lin));
        a.opacity *= Math.min(1, lin * 3);
        break;
      case "typewriter":
        a.reveal = Math.min(a.reveal, lin);
        break;
      case "word_by_word":
        a.reveal = Math.min(a.reveal, lin);
        a.revealUnit = "word";
        break;
      case "slide_out_up":
        a.dy -= (1 - p) * 0.08;
        a.opacity *= p;
        break;
      case "slide_out_down":
        a.dy += (1 - p) * 0.08;
        a.opacity *= p;
        break;
      case "blur_in":
      case "blur_out":
        // Sharpens from a soft blur while fading in; the fade lags a little so the blur reads.
        a.blur = Math.max(a.blur, Math.pow(1 - Math.min(1, lin), 2) * TEXT_BLUR_MAX);
        a.opacity *= Math.min(1, lin * 1.6);
        break;
      default:
        a.opacity *= p; // fade_in, fade_out
    }
  };
  const anim = el.animation;
  if (anim.in && local < anim.in.durationSeconds) enter(anim.in, Math.max(0, local / anim.in.durationSeconds));
  if (anim.out && el.duration - local < anim.out.durationSeconds) enter(anim.out, Math.max(0, (el.duration - local) / anim.out.durationSeconds));
  if (anim.loop) {
    const phase = (local / anim.loop.durationSeconds) * TAU;
    const loop = TEXT_BLOCK_LOOPS[anim.loop.id];
    if (loop) block(loop(local / anim.loop.durationSeconds));
    switch (anim.loop.id) {
      case "pulse":
        a.scale *= 1 + 0.05 * Math.sin(phase);
        break;
      case "wiggle":
        a.rotation += 3 * Math.sin(phase);
        break;
      case "float":
        a.dy += 0.01 * Math.sin(phase);
        break;
      case "flicker":
        a.opacity *= Math.sin(phase * 7) > 0.6 ? 0.6 : 1;
        break;
      case "shake":
        a.dx += 0.004 * Math.sin(phase * 5);
        a.dy += 0.004 * Math.cos(phase * 7);
        break;
      case "glow_pulse":
        a.scale *= 1 + 0.02 * Math.sin(phase);
        break;
    }
  }
  return a;
}

/** Catalog caption style merged with the element's overrides. */
export function resolveCaptionStyle(el: CaptionElement): { style: TextStyle; data: CaptionStyleData } {
  const data = (findCatalogItem("captionStyles", el.styleId)?.data as CaptionStyleData | undefined) ?? {
    mode: "line",
    maxWords: 6,
    highlightColor: el.highlightColor,
    activeWordScale: 1,
    style: {},
  };
  return { style: defaultTextStyle({ ...data.style, ...el.styleOverrides }), data };
}

/** Words in a line and lines on a page, when the person chose either; the other follows from the style. */
export function captionLines(el: Pick<CaptionElement, "wordsPerLine" | "linesPerPage">, data: Pick<CaptionStyleData, "maxWords">): { words: number; lines: number } | null {
  if (!el.wordsPerLine && !el.linesPerPage) return null;
  const lines = el.linesPerPage ?? Math.max(1, Math.round(data.maxWords / el.wordsPerLine!));
  return { words: el.wordsPerLine ?? Math.max(1, Math.ceil(data.maxWords / lines)), lines };
}

/** Nesting depth of the compound clip being evaluated (evaluation is synchronous). */
let nesting = 0;

function groupLayer(project: Project, el: CompoundElement, t: number, size: RenderSize, opts: SceneOptions): GroupLayer | null {
  const seq = project.sequences?.[el.sequenceId];
  if (!seq || nesting >= MAX_NESTING) return null;
  const { scale, ...base } = common(el, t, size);
  nesting++;
  try {
    const inner = evaluateScene(sequenceProject(project, seq), el.sourceInSourceSeconds + (t - el.start), size, opts);
    return { ...base, kind: "group", width: size.width * scale, height: size.height * scale, layers: inner.layers };
  } finally {
    nesting--;
  }
}

/** What one element looks like at a time, without its transitions. */
export const evaluateElement = (project: Project, el: Element, t: number, size: RenderSize) => drawLayer(project, el, t, size);

function drawLayer(project: Project, el: Element, t: number, size: RenderSize, opts: SceneOptions = {}): DrawLayer | AdjustmentLayer | null {
  const short = Math.min(size.width, size.height);
  switch (el.type) {
    case "compound":
      return groupLayer(project, el, t, size, opts);
    case "video":
    case "image":
      return mediaLayer(project, el, t, size);
    case "text": {
      const { scale, ...base } = common(el, t, size);
      const a = evaluateTextAnimation(el, t - el.start);
      const motions = textMotions(el, t - el.start);
      return {
        ...base,
        kind: "text",
        cx: base.cx + a.dx * size.width,
        cy: base.cy + a.dy * size.height,
        rotationDegrees: base.rotationDegrees + a.rotation,
        opacity: base.opacity * a.opacity,
        text: el.text,
        style: el.style,
        fontPx: el.style.fontSizeNorm * short * scale * a.scale,
        maxWidthPx: el.style.maxWidthNorm * size.width * scale,
        emphasis: el.emphasis,
        reveal: a.reveal,
        revealUnit: a.revealUnit,
        blurPx: a.blur * el.style.fontSizeNorm * short * scale * a.scale,
        blurPadPx: el.animation.in?.id === "blur_in" || el.animation.out?.id === "blur_out" || el.animation.out?.id === "vanish" ? Math.ceil(TEXT_BLUR_MAX * el.style.fontSizeNorm * short * scale * 2.5) : 0,
        ...(motions.length && { motions }),
        ...((a.zoomX !== 1 || a.zoomY !== 1) && { stretch: { x: a.zoomX, y: a.zoomY } }),
        ...(a.wipe < 1 && { wipe: a.wipe }),
        ...(a.tint > 0 && el.animation.loop && { tint: { color: highlightColor(el, el.animation.loop), amount: a.tint } }),
        ...(a.glitch && { glitch: a.glitch }),
        ...titleFocus(el, t - el.start),
        ...(a.reveal < 1 && el.animation.in && animationParam(el.animation.in, "cursor") === true && { cursor: true }),
      };
    }
    case "caption": {
      const { scale, ...base } = common(el, t, size);
      const { style, data } = resolveCaptionStyle(el);
      const layout = captionLines(el, data);
      return {
        ...base,
        kind: "caption",
        words: el.words,
        localSeconds: t - el.start,
        style,
        fontPx: style.fontSizeNorm * short * scale,
        maxWidthPx: style.maxWidthNorm * size.width * scale,
        mode: el.highlightWords === false && data.mode !== "typewriter" ? "line" : data.mode,
        maxWords: layout ? layout.words * layout.lines : data.maxWords,
        ...(layout && { wordsPerLine: layout.words }),
        highlightColor: el.highlightColor,
        activeWordScale: data.activeWordScale,
        ...(data.look && { look: data.look.palette && el.highlightColor !== data.highlightColor ? { ...data.look, palette: undefined } : data.look }),
        ...(data.motion && { motions: [{ recipe: data.motion.recipe, slot: "in" as const, seconds: data.motion.seconds, localSeconds: t - el.start, durationSeconds: el.duration }] }),
      };
    }
    case "shape": {
      const { scale, ...base } = common(el, t, size);
      return {
        ...base,
        kind: "shape",
        shape: el.shape,
        width: el.widthNorm * size.width * scale,
        height: el.heightNorm * size.height * scale,
        fillColor: el.fillColor,
        ...(el.gradientToColor ? { gradientToColor: el.gradientToColor } : {}),
        ...(el.strokeColor ? { strokeColor: el.strokeColor } : {}),
        strokeWidthPx: el.strokeWidth * short,
        cornerRadius: el.cornerRadius,
      };
    }
    case "sticker": {
      if (el.cutoutMaskId && project.media[el.cutoutMaskId]) return cutoutLayer(project, el, t, size);
      const item = el.stickerId ? (findCatalogItem("stickers", el.stickerId)?.data as { svgPath: string; defaultColor: string } | undefined) : undefined;
      if (!item) return null;
      const { scale, ...base } = common(el as StickerElement, t, size);
      return { ...base, kind: "sticker", width: short * scale, height: short * scale, stickerId: el.stickerId!, svgPath: item.svgPath, fillColor: item.defaultColor };
    }
    case "adjustment": {
      const look = animatedLook(el, t);
      const { effects, motion } = resolveEffects([...filterEffects(look.color), ...look.effects], clipClock(el, t));
      return { kind: "adjustment", elementId: el.id, opacity: Math.max(0, Math.min(1, evaluateProperty(el, "opacity", t))), color: resolveColor(look.color), effects: [...effects, ...motionPasses(motion)] };
    }
    default:
      return null;
  }
}

const active = (el: Element, t: number) => el.start <= t + EPS && t < el.start + el.duration - EPS;

interface SceneOptions {
  hideCaptions?: boolean;
}

function mainLayers(project: Project, t: number, size: RenderSize, opts: SceneOptions): SceneLayer[] {
  const main = mainTrack(project);
  if (main.hidden) return [];
  for (const tr of project.transitions) {
    const from = project.elements[tr.fromElementId];
    const to = project.elements[tr.toElementId];
    if (!from || !to) continue;
    const cut = to.start;
    const half = tr.durationSeconds / 2;
    if (t >= cut - half - EPS && t < cut + half - EPS) {
      const asMedia = (el: Element) => (el.type === "video" || el.type === "image" ? mediaLayer(project, el, t, size, true) : el.type === "compound" ? groupLayer(project, el, t, size, opts) : null);
      const progress = Math.max(0, Math.min(1, (t - (cut - half)) / tr.durationSeconds));
      const side = (el: Element) => withTransitionEffects(project, tr.type, progress, t, el, asMedia(el));
      return [{ kind: "transition", elementId: tr.id, type: tr.type, progress, ...(tr.params && { params: tr.params }), ...(tr.easing && { easing: tr.easing }), from: side(from), to: side(to) }];
    }
  }
  for (const id of main.elementIds) {
    const el = project.elements[id];
    if (el && active(el, t)) {
      const layer = drawLayer(project, el, t, size, opts);
      return layer ? [layer] : [];
    }
  }
  return [];
}

/** Everything the compositor needs to draw one frame, bottom layer first. */
export function evaluateScene(project: Project, timeSeconds: number, size: RenderSize, opts: SceneOptions = {}): Scene {
  if (!nesting) {
    frameSeconds = timeSeconds;
    frameBeats = project.beatMarkers.map((m) => m.timeSeconds);
  }
  const layers: SceneLayer[] = mainLayers(project, timeSeconds, size, opts);
  for (let i = 1; i < project.tracks.length; i++) {
    const track = project.tracks[i];
    if (track.hidden || isAudioKind(track.kind) || (opts.hideCaptions && track.kind === "caption")) continue;
    for (const id of track.elementIds) {
      const el = project.elements[id];
      if (!el || !active(el, timeSeconds)) continue;
      const layer = drawLayer(project, el, timeSeconds, size, opts);
      if (layer) layers.push(layer);
    }
  }
  return { timeSeconds, width: size.width, height: size.height, backgroundColor: project.canvas.backgroundColor, layers };
}

/** Media layers in a scene, including both sides of a transition and those inside compound clips. */
export function sceneMediaLayers(scene: Pick<Scene, "layers">): MediaLayer[] {
  const out: MediaLayer[] = [];
  const visit = (l: SceneLayer | null) => {
    if (!l) return;
    if (l.kind === "media") out.push(l);
    else if (l.kind === "group") l.layers.forEach(visit);
    else if (l.kind === "transition") {
      visit(l.from);
      visit(l.to);
    }
  };
  scene.layers.forEach(visit);
  return out;
}

/** Output pixel size for a render whose short side is `shortSide` (even dimensions). */
export function renderSizeFor(project: Project, shortSide: number): RenderSize {
  const [w, h] = project.canvas.aspectRatio.split(":").map(Number);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return w >= h ? { width: even((shortSide * w) / h), height: even(shortSide) } : { width: even(shortSide), height: even((shortSide * h) / w) };
}

/** Frame times for a range at the project frame rate. */
export function frameTimes(project: Project, range: { startSeconds?: number; endSeconds?: number } = {}, fpsLabel: number = project.canvas.fps): number[] {
  const fps = exactFps(fpsLabel);
  const start = Math.max(0, range.startSeconds ?? 0);
  const end = Math.min(range.endSeconds ?? Infinity, compositionDuration(project));
  const count = Math.max(0, Math.round((end - start) * fps));
  return Array.from({ length: count }, (_, i) => start + i / fps);
}

export { mainTrackDuration };
