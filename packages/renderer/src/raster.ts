import { BOX_SLIDE_SECONDS, stepped, type CaptionLayer, type ShapeLayer, type StickerLayer, type TextLayer } from "@jamcut/core";
import { fontGeneration } from "./fonts.js";
import { layoutText, paintPieces, paintText, type Raster, type Segment, type TextAtlas, type TextLayout } from "./textPaint.js";

export type { Raster } from "./textPaint.js";

type Ctx = OffscreenCanvasRenderingContext2D;

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** How many characters a typewriter-style animation shows. */
export function shownCharacters(layer: TextLayer): number {
  const chars = [...(layer.style.uppercase ? layer.text.toUpperCase() : layer.text)];
  if (layer.reveal >= 1) return chars.length;
  if (layer.revealUnit !== "word") return Math.floor(layer.reveal * chars.length + 1e-6);
  const starts: number[] = [];
  chars.forEach((ch, i) => {
    if (!/\s/.test(ch) && (i === 0 || /\s/.test(chars[i - 1]))) starts.push(i);
  });
  const shown = Math.floor(layer.reveal * starts.length + 1e-6);
  return shown >= starts.length ? chars.length : (starts[shown] ?? 0);
}

function textLayout(layer: TextLayer): TextLayout {
  const style = layer.style;
  const text = style.uppercase ? layer.text.toUpperCase() : layer.text;
  const { focus } = layer;
  const chars = [...text];
  // Small capitals keep their number of letters, so the places of emphasis and typing stay right.
  const lead = style.leadCaps ? (/^\s*\S+/.exec(text)?.[0].length ?? 0) : 0;
  const leadStart = lead && /^\s*/.exec(text)![0].length;
  let word = -1;
  const visibleChars = shownCharacters(layer);
  const emphasisAt = (i: number) => layer.emphasis.find((e) => i >= e.startChar && i < e.endChar);
  const segments: Segment[] = [];
  let pendingSpace = false;
  let pendingNewline = false;
  let cur: Segment | null = null;
  let curKey = "";
  chars.forEach((ch, i) => {
    if (ch === "\n") {
      pendingNewline = true;
      cur = null;
      return;
    }
    if (/\s/.test(ch)) {
      pendingSpace = true;
      cur = null;
      return;
    }
    if (i === 0 || /\s/.test(chars[i - 1])) word++;
    if (focus?.mode === "single" && word !== focus.word) {
      cur = null;
      pendingSpace = pendingNewline = false;
      return;
    }
    const em = emphasisAt(i);
    const hidden = i >= visibleChars;
    const small = i < lead && i > leadStart;
    const lit = focus && (focus.mode === "word" ? word === focus.word : focus.mode === "karaoke" && word < focus.word);
    if (i < lead && ch.toUpperCase().length === 1) ch = ch.toUpperCase();
    const key = `${em ? layer.emphasis.indexOf(em) : -1}:${hidden}:${small}`;
    if (!cur || key !== curKey || pendingSpace || pendingNewline) {
      cur = {
        text: "",
        color: lit ? focus.color : (em?.color ?? style.color),
        ownColor: !!lit || !!em?.color,
        start: i,
        fontWeight: em?.fontWeight ?? style.fontWeight,
        scale: (em?.scale ?? 1) * (small ? 0.78 : 1),
        ...(small && { onBaseline: true }),
        ...(em?.backgroundColor ? { background: em.backgroundColor } : {}),
        spaceBefore: pendingSpace,
        newlineBefore: pendingNewline,
        hidden,
      };
      segments.push(cur);
      curKey = key;
      pendingSpace = false;
      pendingNewline = false;
    }
    cur.text += ch;
  });
  return layoutText(segments, style, layer.fontPx, layer.maxWidthPx, layer.blurPadPx, {
    ...(focus?.mode === "box" && { box: { word: focus.word, progress: focus.progress, color: focus.color, radius: 0.2, padX: 0.18 } }),
    ...(focus?.mode === "karaoke" && { fill: { word: focus.word, amount: focus.progress, color: focus.color } }),
    ...(layer.cursor && { cursor: true }),
  });
}

export const rasterText = (layer: TextLayer): Raster => paintText(textLayout(layer));

/** The text cut into the pieces its motions move (the smallest unit of them), all visible. */
export function rasterPieces(layer: TextLayer | CaptionLayer): TextAtlas | null {
  const units = layer.motions!.map((m) => m.recipe.unit);
  const layout = layer.kind === "text" ? textLayout({ ...layer, reveal: 1 }) : captionLayout(layer);
  const altMotion = layer.motions!.find((m) => m.recipe.alt);
  const alt = altMotion?.recipe.alt;
  const sizes = ["letter", "word", "line"] as const;
  // Very long or large text falls back to bigger pieces.
  for (const unit of sizes.slice(sizes.findIndex((u) => units.includes(u)))) {
    const atlas = paintPieces(layout, unit, alt && { ...alt, highlight: altMotion!.color ?? (layer.kind === "caption" ? layer.highlightColor : "#FFE14D") });
    if (atlas) return atlas;
  }
  return null;
}

/** Which words of a caption are on screen, and which one is being spoken. */
export function captionWindow(layer: Pick<CaptionLayer, "words" | "localSeconds" | "maxWords" | "mode">): { from: number; to: number; active: number } {
  const { words, localSeconds: t } = layer;
  let active = -1;
  for (let i = 0; i < words.length; i++) if (words[i].startOffsetSeconds <= t + 1e-6) active = i;
  const size = Math.max(1, layer.maxWords);
  const chunk = Math.floor(Math.max(0, active) / size);
  return { from: chunk * size, to: Math.min(words.length, (chunk + 1) * size), active };
}

/** How far the moving box or the marker has come over the word being spoken. 1 when nothing moves. */
function captionProgress(layer: CaptionLayer, active: number): number {
  const seconds = layer.mode === "marker" ? 0.22 : layer.mode === "box" && layer.look?.box?.slide ? BOX_SLIDE_SECONDS : 0;
  return active < 0 || !seconds ? 1 : stepped((layer.localSeconds - layer.words[active].startOffsetSeconds) / seconds);
}

function captionLayout(layer: CaptionLayer): TextLayout {
  const { style, look } = layer;
  const { from, to, active } = captionWindow(layer);
  const progress = captionProgress(layer, active);
  const marked: { word: number; amount: number }[] = [];
  const segments: Segment[] = [];
  for (let i = from; i < to; i++) {
    const w = layer.words[i];
    const isActive = i === active;
    const spoken = i <= active;
    let color = style.color;
    let scale = 1;
    let background: string | undefined;
    const highlight = look?.palette?.[i % look.palette.length] ?? layer.highlightColor;
    if (w.highlighted) color = highlight;
    if (layer.mode === "word" && isActive) {
      color = highlight;
      scale = layer.activeWordScale;
    }
    if (layer.mode === "karaoke" && spoken) color = layer.highlightColor;
    if (layer.mode === "pop" && isActive) {
      color = highlight;
      scale = layer.activeWordScale;
    }
    if (layer.mode === "box" && isActive && !look?.box) background = layer.highlightColor;
    if (layer.mode === "marker" && spoken) {
      const amount = isActive ? progress : 1;
      marked.push({ word: i - from, amount });
      if (amount >= 0.5) color = look?.spokenColor ?? color;
    }
    segments.push({
      text: style.uppercase ? w.text.toUpperCase() : look?.lowercase ? w.text.toLowerCase() : w.text,
      color,
      ownColor: color !== style.color,
      start: i,
      fontWeight: style.fontWeight,
      scale,
      ...(background ? { background } : {}),
      spaceBefore: i > from,
      newlineBefore: !!layer.wordsPerLine && i > from && (i - from) % layer.wordsPerLine === 0,
      hidden: layer.mode === "typewriter" && !spoken,
    });
  }
  return layoutText(segments, style, layer.fontPx, layer.maxWidthPx, 0, {
    ...(layer.mode === "box" && look?.box && active >= from && { box: { word: active - from, progress: active > from ? progress : 1, color: layer.highlightColor, ...look.box } }),
    ...(marked.length && { marks: { words: marked, color: layer.highlightColor } }),
  });
}

export const rasterCaption = (layer: CaptionLayer): Raster => paintText(captionLayout(layer));

export function rasterShape(layer: ShapeLayer): Raster {
  const pad = Math.ceil(layer.strokeWidthPx) + 2;
  const w = Math.max(1, layer.width);
  const h = Math.max(1, layer.height);
  const width = Math.ceil(w + pad * 2);
  const height = Math.ceil(h + pad * 2);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  if (layer.shape === "scrim") {
    const g = ctx.createLinearGradient(0, pad, 0, pad + h);
    g.addColorStop(0, layer.fillColor);
    g.addColorStop(1, layer.gradientToColor ?? "#00000000");
    ctx.fillStyle = g;
  } else ctx.fillStyle = layer.fillColor;
  if (layer.shape === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(pad + w / 2, pad + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else roundedRect(ctx, pad, pad, w, h, layer.shape === "rectangle" ? layer.cornerRadius * (Math.min(w, h) / 2) : 0);
  ctx.fill();
  if (layer.strokeColor && layer.strokeWidthPx > 0) {
    ctx.strokeStyle = layer.strokeColor;
    ctx.lineWidth = layer.strokeWidthPx;
    ctx.stroke();
  }
  return { canvas, width, height };
}

export function rasterSticker(layer: StickerLayer): Raster {
  const size = Math.max(2, Math.ceil(layer.width));
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = layer.fillColor;
  ctx.fill(new Path2D(layer.svgPath));
  return { canvas, width: size, height: size };
}

/** Stable cache key for a rasterized layer (pixel-identical output when equal). */
export function rasterKey(layer: TextLayer | CaptionLayer | ShapeLayer | StickerLayer): string {
  switch (layer.kind) {
    case "text":
      return JSON.stringify(["t", fontGeneration(), layer.text, layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.emphasis, layer.reveal < 1 ? layer.reveal.toFixed(4) : 1, layer.revealUnit, layer.blurPadPx, layer.focus, layer.cursor]);
    case "caption": {
      const w = captionWindow(layer);
      return JSON.stringify(["c", fontGeneration(), layer.elementId, layer.words.map((x) => [x.text, x.highlighted]), layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.mode, layer.wordsPerLine, layer.highlightColor, w, captionProgress(layer, w.active)]);
    }
    case "shape":
      return JSON.stringify(["s", layer.shape, layer.width.toFixed(1), layer.height.toFixed(1), layer.fillColor, layer.gradientToColor, layer.strokeColor, layer.strokeWidthPx.toFixed(2), layer.cornerRadius]);
    case "sticker":
      return JSON.stringify(["k", layer.stickerId, Math.ceil(layer.width), layer.fillColor]);
  }
}

/** Key of the pieces of a text: how far they have moved does not matter. */
export const piecesKey = (layer: TextLayer | CaptionLayer): string => `pieces ${layer.motions!.map((m) => [m.recipe.unit, m.recipe.alt && JSON.stringify(m.recipe.alt), m.recipe.alt && m.color]).join()} ${rasterKey(layer.kind === "text" ? { ...layer, reveal: 1 } : layer)}`;

/** How far the letters of a title or caption, and what is drawn behind them, reach from its centre. */
export function textBox(layer: TextLayer | CaptionLayer): { left: number; top: number; right: number; bottom: number } {
  const layout = layer.kind === "text" ? textLayout({ ...layer, reveal: 1 }) : captionLayout(layer);
  const drawn = [layout.block, ...layout.boxes.filter((box) => !box.accent)];
  const [cx, cy] = [layout.width / 2, layout.height / 2];
  return {
    left: Math.min(...drawn.map((b) => b.x)) - cx,
    top: Math.min(...drawn.map((b) => b.y)) - cy,
    right: Math.max(...drawn.map((b) => b.x + b.width)) - cx,
    bottom: Math.max(...drawn.map((b) => b.y + b.height)) - cy,
  };
}
