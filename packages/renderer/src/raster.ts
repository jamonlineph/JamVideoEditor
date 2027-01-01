import type { CaptionLayer, ShapeLayer, StickerLayer, TextLayer } from "@jamcut/core";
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
  const chars = [...text];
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
    const em = emphasisAt(i);
    const hidden = i >= visibleChars;
    const key = `${em ? layer.emphasis.indexOf(em) : -1}:${hidden}`;
    if (!cur || key !== curKey || pendingSpace || pendingNewline) {
      cur = {
        text: "",
        color: em?.color ?? style.color,
        ownColor: !!em?.color,
        start: i,
        fontWeight: em?.fontWeight ?? style.fontWeight,
        scale: em?.scale ?? 1,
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
  return layoutText(segments, style, layer.fontPx, layer.maxWidthPx, layer.blurPadPx);
}

export const rasterText = (layer: TextLayer): Raster => paintText(textLayout(layer));

/** The text cut into the pieces its motions move (the smallest unit of them), all visible. */
export function rasterPieces(layer: TextLayer | CaptionLayer): TextAtlas | null {
  const units = layer.motions!.map((m) => m.recipe.unit);
  const layout = layer.kind === "text" ? textLayout({ ...layer, reveal: 1 }) : captionLayout(layer);
  const sizes = ["letter", "word", "line"] as const;
  // Very long or large text falls back to bigger pieces.
  for (const unit of sizes.slice(sizes.findIndex((u) => units.includes(u)))) {
    const atlas = paintPieces(layout, unit);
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

function captionLayout(layer: CaptionLayer): TextLayout {
  const style = layer.style;
  const { from, to, active } = captionWindow(layer);
  const segments: Segment[] = [];
  for (let i = from; i < to; i++) {
    const w = layer.words[i];
    const isActive = i === active;
    const spoken = i <= active;
    let color = style.color;
    let scale = 1;
    let background: string | undefined;
    if (w.highlighted) color = layer.highlightColor;
    if (layer.mode === "word" && isActive) color = layer.highlightColor;
    if (layer.mode === "karaoke" && spoken) color = layer.highlightColor;
    if (layer.mode === "pop" && isActive) {
      color = layer.highlightColor;
      scale = layer.activeWordScale;
    }
    if (layer.mode === "box" && isActive) background = layer.highlightColor;
    segments.push({
      text: style.uppercase ? w.text.toUpperCase() : w.text,
      color,
      ownColor: color !== style.color,
      start: i,
      fontWeight: style.fontWeight,
      scale,
      ...(background ? { background } : {}),
      spaceBefore: i > from,
      newlineBefore: false,
      hidden: layer.mode === "typewriter" && !spoken,
    });
  }
  return layoutText(segments, style, layer.fontPx, layer.maxWidthPx);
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
      return JSON.stringify(["t", fontGeneration(), layer.text, layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.emphasis, layer.reveal < 1 ? layer.reveal.toFixed(4) : 1, layer.revealUnit, layer.blurPadPx]);
    case "caption": {
      const w = captionWindow(layer);
      return JSON.stringify(["c", fontGeneration(), layer.elementId, layer.words.map((x) => [x.text, x.highlighted]), layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.mode, layer.highlightColor, w]);
    }
    case "shape":
      return JSON.stringify(["s", layer.shape, layer.width.toFixed(1), layer.height.toFixed(1), layer.fillColor, layer.gradientToColor, layer.strokeColor, layer.strokeWidthPx.toFixed(2), layer.cornerRadius]);
    case "sticker":
      return JSON.stringify(["k", layer.stickerId, Math.ceil(layer.width), layer.fillColor]);
  }
}

/** Key of the pieces of a text: how far they have moved does not matter. */
export const piecesKey = (layer: TextLayer | CaptionLayer): string => `pieces ${layer.motions!.map((m) => m.recipe.unit).join()} ${rasterKey(layer.kind === "text" ? { ...layer, reveal: 1 } : layer)}`;
