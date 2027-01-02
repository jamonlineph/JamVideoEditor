import { fontStack, isVisibleHexColor, type TextRecipe, type TextStyle } from "@jamcut/core";

// Lays out styled text once and paints it whole, or cut into pieces that can move on their own.

export interface Raster {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
}

export interface Segment {
  text: string;
  color: string;
  /** The color is its own (emphasis, highlight), so a gradient leaves it alone. */
  ownColor?: boolean;
  fontWeight: number;
  scale: number;
  background?: string;
  /** Starts a new word (a space precedes it). */
  spaceBefore: boolean;
  newlineBefore: boolean;
  hidden: boolean;
  /** Index of its first character in the text, or of its word in a caption. */
  start: number;
  width?: number;
}

type Ctx = OffscreenCanvasRenderingContext2D;

/** A stretch of text drawn at once. x is its left edge, y its middle. */
interface Run {
  seg: Segment;
  text: string;
  x: number;
  y: number;
  width: number;
  line: number;
  word: number;
  start: number;
  /** Letters drawn one by one: which one it is, counting over the whole text. */
  letter: number;
}

interface Box { x: number; y: number; width: number; height: number; radius: number; color: string; line: number; word: number | null }

export interface TextLayout {
  style: TextStyle;
  fontPx: number;
  spacing: number;
  width: number;
  height: number;
  /** Where the letters themselves are, for gradients. */
  block: { x: number; y: number; width: number; height: number };
  lineHeight: number;
  runs: Run[];
  boxes: Box[];
  /** Room a letter's outline, shadow and texture need around it. */
  bleed: number;
}

const visible = (color: string | undefined) => (isVisibleHexColor(color) ? color : undefined);

function fontString(style: TextStyle, px: number, weight: number) {
  return `${style.italic ? "italic " : ""}${weight} ${px.toFixed(2)}px ${fontStack(style.fontFamily)}`;
}

function setSpacing(ctx: Ctx, px: number) {
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px.toFixed(2)}px`;
}

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** Scripts whose letters join, stack or run right to left: taking a word apart would change it. */
const WHOLE_WORDS = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u;
const LIGATURES = ["ffi", "ffl", "ff", "fi", "fl"];
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The smallest parts of a word that can be drawn alone: letters with their accents, whole emoji, ligatures. */
export function letters(text: string, ligatures = true): string[] {
  if (WHOLE_WORDS.test(text)) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest) {
    const next = (ligatures && LIGATURES.find((l) => rest.startsWith(l))) || graphemes.segment(rest)[Symbol.iterator]().next().value!.segment;
    out.push(next);
    rest = rest.slice(next.length);
  }
  return out;
}

const isFancy = (s: TextStyle) => !!(s.gradient || s.extraShadows?.length || s.outerStroke || s.texture || s.letterTilt || s.letterOffset);

/** Wraps styled segments into lines and places every run of them. */
export function layoutText(segments: Segment[], style: TextStyle, fontPx: number, maxWidthPx: number, extraMargin = 0): TextLayout {
  const measure = new OffscreenCanvas(4, 4).getContext("2d")!;
  const spacing = style.letterSpacing * fontPx;
  for (const seg of segments) {
    measure.font = fontString(style, fontPx * seg.scale, seg.fontWeight);
    setSpacing(measure, spacing);
    seg.width = measure.measureText(seg.text).width;
  }
  measure.font = fontString(style, fontPx, style.fontWeight);
  setSpacing(measure, spacing);
  const spaceWidth = measure.measureText(" ").width;

  // Group into words, then wrap greedily.
  type Word = { segs: Segment[]; width: number; newline: boolean };
  const words: Word[] = [];
  for (const seg of segments) {
    if (!words.length || seg.spaceBefore || seg.newlineBefore) words.push({ segs: [], width: 0, newline: seg.newlineBefore });
    const w = words[words.length - 1];
    w.segs.push(seg);
    w.width += seg.width!;
  }
  type Line = { words: Word[]; width: number };
  const lines: Line[] = [];
  for (const word of words) {
    const cur = lines[lines.length - 1];
    if (!cur || word.newline || (cur.words.length > 0 && cur.width + spaceWidth + word.width > maxWidthPx)) lines.push({ words: [word], width: word.width });
    else {
      cur.words.push(word);
      cur.width += spaceWidth + word.width;
    }
  }
  if (!lines.length) lines.push({ words: [], width: 0 });

  const maxScale = Math.max(1, ...segments.map((s) => s.scale));
  const lineHeight = fontPx * style.lineHeight * maxScale;
  const background = visible(style.backgroundColor);
  const bgPad = background || segments.some((s) => s.background) ? fontPx * style.backgroundPadding : 0;
  const strokePx = visible(style.strokeColor) ? style.strokeWidth * fontPx : 0;
  const shadowPx = visible(style.shadowColor) ? (style.shadowBlur * 2 + Math.max(Math.abs(style.shadowOffsetX), Math.abs(style.shadowOffsetY))) * fontPx : 0;
  // What the newer looks add, so text without them keeps its exact size.
  const more = Math.max(0, ...(style.extraShadows ?? []).map((s) => (s.blur * 2 + Math.max(Math.abs(s.offsetX), Math.abs(s.offsetY))) * fontPx - shadowPx));
  const outer = (style.outerStroke?.width ?? 0) * fontPx;
  const textured = style.texture?.type === "drip" ? 0.75 * fontPx * maxScale : style.texture?.type === "fuzzy" ? 0.15 * fontPx * maxScale : 0;
  const moved = (Math.abs(style.letterOffset ?? 0) + Math.abs(style.letterTilt ?? 0) / 90) * fontPx * maxScale;
  const added = more + outer + textured + moved;
  const margin = Math.ceil(bgPad + strokePx + shadowPx + fontPx * 0.2 + 2 + extraMargin + added);
  const blockWidth = Math.max(1, ...lines.map((l) => l.width));

  const runs: Run[] = [];
  const boxes: Box[] = [];
  const backs: Box[] = [];
  const radius = (h: number) => style.backgroundCornerRadius * (h / 2);
  let wordIndex = 0;
  lines.forEach((line, i) => {
    const top = margin + i * lineHeight;
    let x = margin + (style.align === "left" ? 0 : style.align === "right" ? blockWidth - line.width : (blockWidth - line.width) / 2);
    if (background && line.width > 0 && line.words.some((w) => w.segs.some((s) => !s.hidden))) {
      const height = lineHeight + bgPad * 0.7;
      backs.push({ x: x - bgPad, y: top - bgPad * 0.35, width: line.width + bgPad * 2, height, radius: radius(height), color: background, line: i, word: null });
    }
    for (const word of line.words) {
      for (const seg of word.segs) {
        if (seg.background && !seg.hidden) {
          const pad = fontPx * 0.18;
          boxes.push({ x: x - pad, y: top + lineHeight * 0.06, width: seg.width! + pad * 2, height: lineHeight * 0.88, radius: fontPx * 0.2, color: seg.background, line: i, word: wordIndex });
        }
        if (!seg.hidden && seg.text) runs.push({ seg, text: seg.text, x, y: top + lineHeight / 2, width: seg.width!, line: i, word: wordIndex, start: seg.start, letter: -1 });
        x += seg.width!;
      }
      x += spaceWidth;
      wordIndex++;
    }
  });
  return {
    style,
    fontPx,
    spacing,
    width: Math.ceil(blockWidth + margin * 2),
    height: Math.ceil(lines.length * lineHeight + margin * 2),
    block: { x: margin, y: margin, width: blockWidth, height: lines.length * lineHeight },
    lineHeight,
    // A line's background stays under the boxes of every line.
    boxes: [...backs, ...boxes],
    runs: style.letterTilt || style.letterOffset ? splitRuns(runs, style, fontPx, spacing) : runs,
    bleed: Math.ceil(strokePx + shadowPx + fontPx * maxScale * 0.3 + 2 + added),
  };
}

/** The same runs, one per letter. Places come from measuring the word up to each letter, so kerning stays. */
function splitRuns(runs: Run[], style: TextStyle, fontPx: number, spacing: number): Run[] {
  const measure = new OffscreenCanvas(4, 4).getContext("2d")!;
  let letter = 0;
  return runs.flatMap((run) => {
    if (run.letter >= 0) return [run];
    measure.font = fontString(style, fontPx * run.seg.scale, run.seg.fontWeight);
    setSpacing(measure, spacing);
    let before = "";
    let left = 0;
    return letters(run.text, spacing === 0).map((text) => {
      before += text;
      const right = measure.measureText(before).width;
      const out: Run = { ...run, text, x: run.x + left, width: right - left, start: run.start + [...before].length - [...text].length, letter: letter++ };
      left = right;
      return out;
    });
  });
}

// ---------------------------------------------------------------- painting

const random = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const patterns = new Map<string, OffscreenCanvas>();
/** Small repeating pictures the textures are made of; they scale with the font, so every size looks alike. */
function patternTile(type: "grain" | "scanlines"): OffscreenCanvas {
  let tile = patterns.get(type);
  if (tile) return tile;
  tile = new OffscreenCanvas(type === "grain" ? 128 : 4, type === "grain" ? 128 : 32);
  const ctx = tile.getContext("2d")!;
  if (type === "grain") {
    const image = ctx.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) {
      const v = random(i);
      const light = random(i + 0.5) > 0.5 ? 255 : 0;
      image.data.set([light, light, light, v > 0.35 ? v * 200 : 0], i * 4);
    }
    ctx.putImageData(image, 0, 0);
  } else {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 16, 4, 16);
  }
  patterns.set(type, tile);
  return tile;
}

/** Puts the canvas where a run is drawn from (0, 0), leaning and raised as its letter asks. */
function atRun(ctx: Ctx, layout: TextLayout, run: Run, draw: () => void) {
  const { style, fontPx } = layout;
  ctx.font = fontString(style, fontPx * run.seg.scale, run.seg.fontWeight);
  setSpacing(ctx, layout.spacing);
  ctx.save();
  if (run.letter >= 0 && (style.letterTilt || style.letterOffset)) {
    const side = run.letter % 2 ? 1 : -1;
    ctx.translate(run.x + run.width / 2, run.y + side * (style.letterOffset ?? 0) * fontPx);
    ctx.rotate((side * (style.letterTilt ?? 0) * Math.PI) / 180);
    ctx.translate(-run.width / 2, 0);
  } else ctx.translate(run.x, run.y);
  draw();
  ctx.restore();
}

/** Shadows, glows and outlines: what lies under the letters. */
function paintUnder(ctx: Ctx, layout: TextLayout, run: Run) {
  const { style, fontPx } = layout;
  const stroke = visible(style.strokeColor);
  const strokePx = stroke ? style.strokeWidth * fontPx : 0;
  const shadow = visible(style.shadowColor);
  const outer = style.outerStroke && visible(style.outerStroke.color) ? style.outerStroke : undefined;
  const widest = strokePx + (outer?.width ?? 0) * fontPx;
  atRun(ctx, layout, run, () => {
    // Only the shadow lands on the canvas: the letters casting it are drawn far outside.
    const far = 20000;
    const cast = (s: { color: string; blur: number; offsetX: number; offsetY: number }) => {
      ctx.shadowColor = s.color;
      ctx.shadowBlur = s.blur * fontPx;
      ctx.shadowOffsetX = s.offsetX * fontPx + far;
      ctx.shadowOffsetY = s.offsetY * fontPx;
      ctx.save();
      const m = ctx.getTransform();
      ctx.setTransform(m.a, m.b, m.c, m.d, m.e - far, m.f);
      // See-through letters cast a see-through shadow.
      ctx.fillStyle = style.gradient?.colors[0] ?? run.seg.color;
      ctx.strokeStyle = outer?.color ?? stroke ?? "#000000";
      if (widest > 0) {
        ctx.lineWidth = widest * 2;
        ctx.strokeText(run.text, 0, 0);
      } else ctx.fillText(run.text, 0, 0);
      ctx.restore();
      ctx.shadowColor = "transparent";
    };
    for (const s of [...(style.extraShadows ?? [])].reverse()) cast(s);
    if (shadow) cast({ color: shadow, blur: style.shadowBlur, offsetX: style.shadowOffsetX, offsetY: style.shadowOffsetY });
    if (outer && outer.width > 0) {
      ctx.strokeStyle = outer.color;
      ctx.lineWidth = widest * 2;
      ctx.strokeText(run.text, 0, 0);
    }
    if (stroke && strokePx > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokePx * 2;
      ctx.strokeText(run.text, 0, 0);
    }
  });
}

/** What the letters are filled with. Called with the canvas at the run, so the gradient is placed from there. */
function fillOf(ctx: Ctx, layout: TextLayout, run: Run): string | CanvasGradient {
  const { gradient } = layout.style;
  if (!gradient || run.seg.ownColor) return run.seg.color;
  const { x, y, width, height } = layout.block;
  const a = (gradient.angle * Math.PI) / 180;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  // Reaches exactly the corners of the text.
  const reach = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  const [cx, cy] = [x + width / 2 - run.x, y + height / 2 - run.y];
  const g = ctx.createLinearGradient(cx - dx * reach, cy - dy * reach, cx + dx * reach, cy + dy * reach);
  gradient.colors.forEach((c, i) => g.addColorStop(i / (gradient.colors.length - 1), c));
  return g;
}

/** The letters themselves, with their texture. */
function paintOver(ctx: Ctx, layout: TextLayout, run: Run) {
  const { style, fontPx } = layout;
  const texture = style.texture && style.texture.amount > 0 ? style.texture : undefined;
  const px = fontPx * run.seg.scale;
  const amount = (texture?.amount ?? 0) / 100;
  atRun(ctx, layout, run, () => {
    const fill = fillOf(ctx, layout, run);
    ctx.fillStyle = fill;
    if (texture?.type === "fuzzy") {
      // Hairs: short dashes across the outline, in a few layers of different length.
      ctx.save();
      ctx.strokeStyle = fill;
      ctx.lineJoin = "round";
      for (let i = 0; i < 4; i++) {
        ctx.setLineDash([px * 0.008, px * (0.012 + 0.007 * i)]);
        ctx.lineDashOffset = px * 0.017 * (i + random(run.start + i));
        ctx.lineWidth = px * (0.07 + 0.055 * i) * amount * 1.15;
        ctx.globalAlpha = 0.9 - 0.15 * i;
        ctx.strokeText(run.text, 0, 0);
      }
      ctx.restore();
    }
    if (texture?.type === "drip") {
      // Slime: narrow strips of the lower half run down, longest in their middle.
      const strips = Math.max(1, Math.round((run.width / px) * 5));
      for (let i = 0; i < strips; i++) {
        const seed = run.start * 31 + i * 7.3;
        if (random(seed) < 0.35) continue;
        const x = ((i + 0.2 + 0.6 * random(seed + 1)) / strips) * run.width;
        const half = px * (0.022 + 0.022 * random(seed + 2));
        const length = px * (0.15 + 0.5 * random(seed + 3)) * amount;
        for (const [part, reach] of [[1, 0.8], [0.8, 0.93], [0.45, 1]]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x - half * part, px * 0.1, half * 2 * part, px * 2);
          ctx.clip();
          const steps = Math.ceil((length * reach) / Math.max(1, half * 0.5));
          for (let s = 1; s <= steps; s++) ctx.fillText(run.text, 0, (length * reach * s) / steps);
          ctx.restore();
        }
      }
    }
    ctx.fillText(run.text, 0, 0);
    if (texture?.type === "grain" || texture?.type === "scanlines") {
      const tile = patternTile(texture.type);
      const pattern = ctx.createPattern(tile, "repeat")!;
      pattern.setTransform(new DOMMatrix().scale((texture.type === "grain" ? 1.6 : 0.09) * (px / (texture.type === "grain" ? 128 : 32))));
      ctx.globalAlpha = amount * (texture.type === "grain" ? 0.8 : 0.6);
      ctx.fillStyle = pattern;
      ctx.fillText(run.text, 0, 0);
      ctx.globalAlpha = 1;
    } else if (texture?.type === "metal") {
      // A horizon reflected in polished metal.
      const g = ctx.createLinearGradient(0, -px * 0.42, 0, px * 0.42);
      for (const [at, color] of [[0, "#FFFFFFB0"], [0.3, "#FFFFFF20"], [0.48, "#FFFFFFE0"], [0.52, "#000000A0"], [0.72, "#00000030"], [0.9, "#FFFFFF90"], [1, "#00000060"]] as const) g.addColorStop(at, color);
      ctx.globalAlpha = amount;
      ctx.fillStyle = g;
      ctx.fillText(run.text, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (style.underline) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, px * 0.42, run.width, Math.max(1, fontPx * 0.06));
    }
  });
}

/** One run the way it was always drawn: outline and letters each with the shadow, run after run. */
function paintPlain(ctx: Ctx, layout: TextLayout, run: Run) {
  const { style, fontPx } = layout;
  const { seg, x, y } = run;
  const strokeColor = visible(style.strokeColor);
  const strokePx = strokeColor ? style.strokeWidth * fontPx : 0;
  const shadowColor = visible(style.shadowColor);
  ctx.font = fontString(style, fontPx * seg.scale, seg.fontWeight);
  setSpacing(ctx, layout.spacing);
  if (shadowColor) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = style.shadowBlur * fontPx;
    ctx.shadowOffsetX = style.shadowOffsetX * fontPx;
    ctx.shadowOffsetY = style.shadowOffsetY * fontPx;
  }
  if (strokeColor && strokePx > 0) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokePx * 2;
    ctx.strokeText(run.text, x, y);
    ctx.shadowColor = "transparent";
  }
  ctx.fillStyle = seg.color;
  ctx.fillText(run.text, x, y);
  ctx.shadowColor = "transparent";
  if (style.underline) ctx.fillRect(x, y + fontPx * seg.scale * 0.42, run.width, Math.max(1, fontPx * 0.06));
}

function prepare(ctx: Ctx) {
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
}

function paintBox(ctx: Ctx, box: Box) {
  ctx.fillStyle = box.color;
  roundedRect(ctx, box.x, box.y, box.width, box.height, box.radius);
  ctx.fill();
}

export function paintText(layout: TextLayout): Raster {
  const canvas = new OffscreenCanvas(layout.width, layout.height);
  const ctx = canvas.getContext("2d")!;
  prepare(ctx);
  for (const box of layout.boxes) paintBox(ctx, box);
  if (isFancy(layout.style)) {
    for (const run of layout.runs) paintUnder(ctx, layout, run);
    for (const run of layout.runs) paintOver(ctx, layout, run);
  } else for (const run of layout.runs) paintPlain(ctx, layout, run);
  return { canvas, width: layout.width, height: layout.height };
}

// ---------------------------------------------------------------- pieces

/** One picture in the atlas. Positions are whole pixels, so a piece at rest is as sharp as the whole text. */
export interface Cell {
  /** In the atlas. */
  u: number;
  v: number;
  width: number;
  height: number;
  /** Its top left corner in the text, and the point it turns and grows around. */
  x: number;
  y: number;
  pivotX: number;
  pivotY: number;
  /** The piece it moves with; null for a background shared by several, which only fades with them. */
  piece: number | null;
  /** Pieces a shared background belongs to. */
  from: number;
  to: number;
}

export interface TextAtlas extends Raster {
  /** Size of the whole text. */
  textWidth: number;
  textHeight: number;
  cells: Cell[];
  /** `start`: its first character. `source`: where its segment starts, which is the word in a caption. */
  pieces: { start: number; source: number }[];
}

/** Largest texture every phone this app runs on can hold. */
const MAX_ATLAS = 4096;

/** Paints every piece of the text apart. Null when they do not fit in one texture. */
export function paintPieces(layout: TextLayout, unit: TextRecipe["unit"]): TextAtlas | null {
  const runs = unit === "letter" ? splitRuns(layout.runs, layout.style, layout.fontPx, layout.spacing) : layout.runs;
  const groups: Run[][] = [];
  const keys = new Map<string, number>();
  for (const run of runs) {
    const key = unit === "letter" ? `${run.line} ${run.word} ${run.start} ${run.letter}` : unit === "word" ? String(run.word) : `line ${run.line}`;
    if (!keys.has(key)) {
      keys.set(key, groups.length);
      groups.push([]);
    }
    groups[keys.get(key)!].push(run);
  }
  const { style, bleed, fontPx } = layout;
  const hasUnder = !!visible(style.shadowColor) || (!!visible(style.strokeColor) && style.strokeWidth > 0) || !!style.extraShadows?.length || !!style.outerStroke;
  const cells: Cell[] = [];
  const paints: ((ctx: Ctx) => void)[] = [];
  const add = (x: number, y: number, right: number, bottom: number, pivotX: number, pivotY: number, piece: number | null, from: number, to: number, paint: (ctx: Ctx) => void) => {
    const [left, top] = [Math.floor(x), Math.floor(y)];
    cells.push({ u: 0, v: 0, x: left, y: top, width: Math.ceil(right) - left, height: Math.ceil(bottom) - top, pivotX, pivotY, piece, from, to });
    paints.push(paint);
  };
  const bounds = groups.map((g) => ({ left: Math.min(...g.map((r) => r.x)), right: Math.max(...g.map((r) => r.x + r.width)), y: g[0].y, height: Math.max(...g.map((r) => r.seg.scale)) * fontPx }));
  const center = (i: number) => [(bounds[i].left + bounds[i].right) / 2, bounds[i].y] as const;
  for (const box of layout.boxes) {
    const own = groups.flatMap((g, i) => (g.some((r) => r.line === box.line && (box.word === null || r.word === box.word)) ? [i] : []));
    if (!own.length) continue;
    const [x, y] = own.length === 1 ? center(own[0]) : [0, 0];
    add(box.x - 1, box.y - 1, box.x + box.width + 1, box.y + box.height + 1, x, y, own.length === 1 ? own[0] : null, own[0], own.at(-1)!, (ctx) => paintBox(ctx, box));
  }
  for (const paint of hasUnder ? [paintUnder, paintOver] : [paintOver])
    groups.forEach((g, i) => {
      const b = bounds[i];
      add(b.left - bleed, b.y - b.height * 0.6 - bleed, b.right + bleed, b.y + b.height * 0.6 + bleed, ...center(i), i, i, i, (ctx) => g.forEach((run) => paint(ctx, layout, run)));
    });

  // Shelves: cells side by side in rows, a clear pixel between them.
  const area = cells.reduce((sum, c) => sum + (c.width + 1) * (c.height + 1), 0);
  const width = Math.min(MAX_ATLAS, Math.max(256, Math.ceil(Math.sqrt(area) * 1.1), ...cells.map((c) => c.width + 1)));
  let [u, v, shelf] = [0, 0, 0];
  for (const c of cells) {
    if (u + c.width + 1 > width) [u, v, shelf] = [0, v + shelf, 0];
    [c.u, c.v] = [u, v];
    u += c.width + 1;
    shelf = Math.max(shelf, c.height + 1);
    if (c.width > MAX_ATLAS) return null;
  }
  const height = v + shelf;
  if (!cells.length || height > MAX_ATLAS) return null;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  prepare(ctx);
  cells.forEach((c, i) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.u, c.v, c.width, c.height);
    ctx.clip();
    ctx.translate(c.u - c.x, c.v - c.y);
    paints[i](ctx);
    ctx.restore();
  });
  return { canvas, width, height, textWidth: layout.width, textHeight: layout.height, cells, pieces: groups.map((g) => ({ start: g[0].start, source: g[0].seg.start })) };
}
