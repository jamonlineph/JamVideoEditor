import { fontStack, isVisibleHexColor, type CaptionLayer, type ShapeLayer, type StickerLayer, type TextLayer, type TextStyle } from "@jamcut/core";
import { fontGeneration } from "./fonts.js";

export interface Raster {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
}

interface Segment {
  text: string;
  color: string;
  fontWeight: number;
  scale: number;
  background?: string;
  /** Starts a new word (a space precedes it). */
  spaceBefore: boolean;
  newlineBefore: boolean;
  hidden: boolean;
  width?: number;
}

type Ctx = OffscreenCanvasRenderingContext2D;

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

/** Lay out styled segments with word wrapping and draw them with stroke, shadow and backgrounds. */
function drawSegments(segments: Segment[], style: TextStyle, fontPx: number, maxWidthPx: number, extraMargin = 0): Raster {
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
  const backgroundColor = isVisibleHexColor(style.backgroundColor) ? style.backgroundColor : undefined;
  const strokeColor = isVisibleHexColor(style.strokeColor) ? style.strokeColor : undefined;
  const shadowColor = isVisibleHexColor(style.shadowColor) ? style.shadowColor : undefined;
  const hasBoxes = !!backgroundColor || segments.some((s) => s.background);
  const bgPad = hasBoxes ? fontPx * style.backgroundPadding : 0;
  const strokePx = strokeColor ? style.strokeWidth * fontPx : 0;
  const shadowPx = shadowColor ? (style.shadowBlur * 2 + Math.max(Math.abs(style.shadowOffsetX), Math.abs(style.shadowOffsetY))) * fontPx : 0;
  const curveAmount = Math.max(-1, Math.min(1, style.curveAmount ?? 0));
  const extraCurvePad = Math.abs(curveAmount) > 0.02 ? Math.ceil(Math.abs(curveAmount) * fontPx * 3.5) : 0;
  const margin = Math.ceil(bgPad + strokePx + shadowPx + fontPx * 0.2 + 2 + extraMargin + extraCurvePad);
  const blockWidth = Math.max(1, ...lines.map((l) => l.width));
  const width = Math.ceil(blockWidth + margin * 2);
  const height = Math.ceil(lines.length * lineHeight + margin * 2);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const lineX = (l: Line) => margin + (style.align === "left" ? 0 : style.align === "right" ? blockWidth - l.width : (blockWidth - l.width) / 2);
  const radiusFor = (h: number) => style.backgroundCornerRadius * (h / 2);

  // Pass 1: line backgrounds and per-segment boxes.
  lines.forEach((line, i) => {
    const visible = line.words.some((w) => w.segs.some((s) => !s.hidden));
    const top = margin + i * lineHeight;
    if (backgroundColor && visible && line.width > 0) {
      ctx.fillStyle = backgroundColor;
      roundedRect(ctx, lineX(line) - bgPad, top - bgPad * 0.35, line.width + bgPad * 2, lineHeight + bgPad * 0.7, radiusFor(lineHeight + bgPad * 0.7));
      ctx.fill();
    }
    let x = lineX(line);
    for (const word of line.words) {
      for (const seg of word.segs) {
        if (seg.background && !seg.hidden) {
          const pad = fontPx * 0.18;
          ctx.fillStyle = seg.background;
          roundedRect(ctx, x - pad, top + lineHeight * 0.06, seg.width! + pad * 2, lineHeight * 0.88, fontPx * 0.2);
          ctx.fill();
        }
        x += seg.width!;
      }
      x += spaceWidth;
    }
  });

  // Pass 2: glyphs.
  lines.forEach((line, i) => {
    const mid = margin + i * lineHeight + lineHeight / 2;
    let x = lineX(line);
    for (const word of line.words) {
      for (const seg of word.segs) {
        if (!seg.hidden && seg.text) {
          ctx.font = fontString(style, fontPx * seg.scale, seg.fontWeight);
          setSpacing(ctx, spacing);
          if (shadowColor) {
            ctx.shadowColor = shadowColor;
            ctx.shadowBlur = style.shadowBlur * fontPx;
            ctx.shadowOffsetX = style.shadowOffsetX * fontPx;
            ctx.shadowOffsetY = style.shadowOffsetY * fontPx;
          }
          if (strokeColor && strokePx > 0) {
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = strokePx * 2;
            ctx.strokeText(seg.text, x, mid);
            ctx.shadowColor = "transparent";
          }
          const gradTo = isVisibleHexColor(style.fillGradientTo) ? style.fillGradientTo : undefined;
          const makeFill = (gx: number, gy: number, gh: number) => {
            if (!gradTo) return seg.color;
            const g = ctx.createLinearGradient(gx, gy - gh * 0.55, gx, gy + gh * 0.55);
            g.addColorStop(0, seg.color);
            g.addColorStop(1, gradTo);
            return g;
          };
          const curve = Math.max(-1, Math.min(1, style.curveAmount ?? 0));
          if (Math.abs(curve) > 0.02 && seg.text.length > 0) {
            const totalW = Math.max(1, line.width);
            const cx = lineX(line) + totalW / 2;
            const arcSpan = curve * 1.4; // radians across the line width
            const radius = totalW / Math.max(0.05, Math.abs(arcSpan));
            const cy = mid + (curve > 0 ? radius : -radius);
            let cursor = x;
            for (const ch of [...seg.text]) {
              const cw = ctx.measureText(ch).width;
              const u = ((cursor + cw / 2) - cx) / totalW; // -0.5..0.5
              const theta = u * arcSpan;
              ctx.save();
              ctx.translate(cx + Math.sin(theta) * radius, cy - Math.cos(theta) * radius * Math.sign(curve));
              ctx.rotate(theta * Math.sign(curve));
              ctx.fillStyle = makeFill(0, 0, fontPx * seg.scale);
              if (strokeColor && strokePx > 0) {
                ctx.strokeStyle = strokeColor;
                ctx.lineWidth = strokePx * 2;
                ctx.strokeText(ch, -cw / 2, 0);
              }
              ctx.fillText(ch, -cw / 2, 0);
              ctx.restore();
              cursor += cw;
            }
          } else {
            ctx.fillStyle = makeFill(x, mid, fontPx * seg.scale);
            ctx.fillText(seg.text, x, mid);
          }
          ctx.shadowColor = "transparent";
          if (style.underline) ctx.fillRect(x, mid + fontPx * seg.scale * 0.42, seg.width!, Math.max(1, fontPx * 0.06));
        }
        x += seg.width!;
      }
      x += spaceWidth;
    }
  });
  return { canvas, width, height };
}

export function rasterText(layer: TextLayer): Raster {
  const style = layer.style;
  const text = style.uppercase ? layer.text.toUpperCase() : layer.text;
  const chars = [...text];
  // Reveal: how many characters are visible.
  let visibleChars = chars.length;
  if (layer.reveal < 1) {
    if (layer.revealUnit === "word") {
      const wordStarts: number[] = [];
      chars.forEach((ch, i) => {
        if (!/\s/.test(ch) && (i === 0 || /\s/.test(chars[i - 1]))) wordStarts.push(i);
      });
      const shown = Math.floor(layer.reveal * wordStarts.length + 1e-6);
      visibleChars = shown >= wordStarts.length ? chars.length : wordStarts[shown] ?? 0;
    } else visibleChars = Math.floor(layer.reveal * chars.length + 1e-6);
  }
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
  const raster = drawSegments(segments, style, layer.fontPx, layer.maxWidthPx, layer.blurPadPx);
  if (layer.revealMask && layer.revealMask.progress < 0.999) {
    const p = Math.max(0, Math.min(1, layer.revealMask.progress));
    const out = new OffscreenCanvas(raster.width, raster.height);
    const ctx = out.getContext("2d")!;
    ctx.beginPath();
    if (layer.revealMask.side === "up") ctx.rect(0, raster.height * (1 - p), raster.width, raster.height * p);
    else if (layer.revealMask.side === "down") ctx.rect(0, 0, raster.width, raster.height * p);
    else if (layer.revealMask.side === "left") ctx.rect(raster.width * (1 - p), 0, raster.width * p, raster.height);
    else ctx.rect(0, 0, raster.width * p, raster.height);
    ctx.clip();
    ctx.drawImage(raster.canvas, 0, 0);
    return { canvas: out, width: raster.width, height: raster.height };
  }
  return raster;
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

export function rasterCaption(layer: CaptionLayer): Raster {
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
      fontWeight: style.fontWeight,
      scale,
      ...(background ? { background } : {}),
      spaceBefore: i > from,
      newlineBefore: false,
      hidden: layer.mode === "typewriter" && !spoken,
    });
  }
  return drawSegments(segments, style, layer.fontPx, layer.maxWidthPx);
}

/** Deterministic pseudo-random helper for animated generators. */
function genHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawGenerator(ctx: Ctx, layer: ShapeLayer, pad: number, w: number, h: number) {
  const g = layer.generator!;
  const id = g.id;
  const t = (layer.localSeconds ?? 0) * (g.speed ?? 1);
  const dur = Math.max(0.05, layer.durationSeconds ?? 5);
  const progress = Math.max(0, Math.min(1, (layer.localSeconds ?? 0) / dur));
  const c1 = g.color1 ?? layer.fillColor;
  const c2 = g.color2 ?? layer.gradientToColor ?? "#FFFFFF";
  ctx.save();
  ctx.translate(pad, pad);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  switch (id) {
    case "aurora_mesh": {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, c1);
      bg.addColorStop(1, "#0B1020");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const cx = w * (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.65 + i * 2.1)));
        const cy = h * (0.25 + 0.5 * (0.5 + 0.5 * Math.cos(t * 0.5 + i * 1.7)));
        const r = Math.max(w, h) * 0.55;
        const orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        orb.addColorStop(0, i % 2 === 0 ? c2 + "AA" : c1 + "CC");
        orb.addColorStop(1, "#00000000");
        ctx.fillStyle = orb;
        ctx.fillRect(0, 0, w, h);
      }
      break;
    }
    case "bokeh": {
      for (let i = 0; i < 18; i++) {
        const r = (0.04 + genHash(i * 3.1) * 0.09) * Math.min(w, h);
        const x = ((genHash(i * 5.7) + t * (0.02 + genHash(i) * 0.03)) % 1.2 - 0.1) * w;
        const y = ((genHash(i * 9.3) - t * (0.03 + genHash(i + 2) * 0.04)) % 1.2 + 1.2) % 1.2 * h - 0.1 * h;
        const alpha = 0.22 + 0.28 * (0.5 + 0.5 * Math.sin(t * 1.6 + i));
        const col = i % 2 === 0 ? c1 : c2;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, col);
        grad.addColorStop(0.7, col);
        grad.addColorStop(1, "#00000000");
        ctx.globalAlpha = alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "sparkles": {
      for (let i = 0; i < 24; i++) {
        const x = genHash(i * 7.1) * w;
        const y = genHash(i * 11.3) * h;
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * (2.5 + genHash(i) * 2.5) + i * 2), 4);
        const s = (0.015 + genHash(i * 4.2) * 0.03) * Math.min(w, h) * pulse;
        if (s < 1) continue;
        ctx.fillStyle = i % 2 === 0 ? c1 : c2;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.moveTo(x, y - s);
        ctx.quadraticCurveTo(x, y, x + s, y);
        ctx.quadraticCurveTo(x, y, x, y + s);
        ctx.quadraticCurveTo(x, y, x - s, y);
        ctx.quadraticCurveTo(x, y, x, y - s);
        ctx.fill();
      }
      break;
    }
    case "snow": {
      for (let i = 0; i < 65; i++) {
        const speed = 0.12 + genHash(i * 2.3) * 0.18;
        const y = ((genHash(i * 8.1) + t * speed) % 1.1) * h - 0.05 * h;
        const sway = Math.sin(t * 1.4 + i) * w * 0.025;
        const x = ((genHash(i * 4.7) * w + sway) + w) % w;
        const r = Math.max(1.5, (0.004 + genHash(i * 6.9) * 0.008) * Math.min(w, h));
        ctx.globalAlpha = 0.45 + 0.45 * genHash(i * 1.9);
        ctx.fillStyle = i % 3 === 0 ? c2 : c1;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "rain_streaks": {
      ctx.strokeStyle = c1;
      ctx.lineCap = "round";
      for (let i = 0; i < 75; i++) {
        const speed = 1.4 + genHash(i * 3.7) * 0.9;
        const y = ((genHash(i * 9.1) + t * speed) % 1.2 - 0.1) * h;
        const x = genHash(i * 5.3) * w;
        const len = (0.06 + genHash(i) * 0.06) * h;
        ctx.globalAlpha = 0.25 + genHash(i * 2.1) * 0.4;
        ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.003);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.22, y + len);
        ctx.stroke();
      }
      break;
    }
    case "confetti": {
      const palette = [c1, c2, "#5FD39A", "#6AA8FF", "#C38BFF", "#FFFFFF"];
      for (let i = 0; i < 55; i++) {
        const x = genHash(i * 3.9) * w + Math.sin(t * 2.8 + i) * w * 0.04;
        const y = ((genHash(i * 7.7) + t * (0.28 + genHash(i) * 0.25)) % 1.15 - 0.08) * h;
        const sz = Math.max(4, (0.015 + genHash(i * 5.1) * 0.015) * Math.min(w, h));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * (3 + genHash(i) * 4) + i);
        ctx.fillStyle = palette[i % palette.length];
        ctx.fillRect(-sz / 2, -sz / 4, sz, sz / 2);
        ctx.restore();
      }
      break;
    }
    case "speed_lines": {
      ctx.translate(w / 2, h / 2);
      const maxR = Math.hypot(w, h) * 0.6;
      const frame = Math.floor(t * 18);
      ctx.fillStyle = c1;
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2 + genHash(i + frame * 13) * 0.14;
        const inner = maxR * (0.34 + genHash(i * 2.7 + frame * 7) * 0.22);
        const spread = 0.012 + genHash(i * 5.3 + frame) * 0.025;
        ctx.globalAlpha = 0.45 + 0.45 * genHash(i * 3.1 + frame);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        ctx.lineTo(Math.cos(ang - spread) * maxR, Math.sin(ang - spread) * maxR);
        ctx.lineTo(Math.cos(ang + spread) * maxR, Math.sin(ang + spread) * maxR);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "starfield": {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.fillStyle = c2;
      for (let i = 0; i < 90; i++) {
        const ang = genHash(i * 4.1) * Math.PI * 2;
        const z = (genHash(i * 9.7) + t * 0.45) % 1;
        const r = z * z * Math.hypot(w, h) * 0.55;
        const sz = Math.max(1, z * Math.min(w, h) * 0.009);
        ctx.globalAlpha = z;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * r, Math.sin(ang) * r, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "countdown_3": {
      const rem = Math.max(1, Math.ceil((1 - progress) * 3));
      const frac = 1 - ((progress * 3) % 1);
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.42;
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = Math.max(4, r * 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = c1;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = c2;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${Math.round(r * 1.1)}px "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(String(rem), cx, cy + r * 0.04);
      break;
    }
    case "progress_bar": {
      const rad = h / 2;
      ctx.fillStyle = c2;
      roundedRect(ctx, 0, 0, w, h, rad);
      ctx.fill();
      ctx.fillStyle = c1;
      roundedRect(ctx, 0, 0, Math.max(h, w * progress), h, rad);
      ctx.fill();
      break;
    }
    case "audio_bars": {
      const count = 20;
      const bw = w / (count * 1.6);
      const step = w / count;
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      for (let i = 0; i < count; i++) {
        const amp = 0.18 + 0.78 * Math.abs(Math.sin(t * (3.2 + (i % 5) * 0.9) + i * 0.65));
        const bh = h * amp;
        roundedRect(ctx, i * step + (step - bw) / 2, (h - bh) / 2, bw, bh, bw / 2);
        ctx.fill();
      }
      break;
    }
    case "lower_third": {
      const slide = Math.min(1, progress * 6);
      const ease = 1 - Math.pow(1 - slide, 3);
      ctx.translate(-w * (1 - ease) * 0.35, 0);
      ctx.globalAlpha = ease;
      const barW = Math.max(8, h * 0.12);
      ctx.fillStyle = "rgba(12,12,16,0.82)";
      roundedRect(ctx, 0, 0, w, h, h * 0.16);
      ctx.fill();
      ctx.fillStyle = c1;
      roundedRect(ctx, 0, 0, barW, h, barW * 0.4);
      ctx.fill();
      ctx.fillStyle = c2;
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.round(h * 0.38)}px "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(g.label ?? "YOUR NAME · CREATOR", barW + h * 0.28, h * 0.52);
      break;
    }
    case "cta_subscribe": {
      const pulse = 1 + 0.04 * Math.sin(t * 7);
      ctx.translate(w / 2, h / 2);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = c1;
      roundedRect(ctx, -w * 0.48, -h * 0.44, w * 0.96, h * 0.88, h * 0.44);
      ctx.fill();
      ctx.fillStyle = c2;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${Math.round(h * 0.42)}px "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(g.label ?? "SUBSCRIBE", 0, h * 0.02);
      break;
    }
    case "letterbox": {
      const barH = h * 0.125;
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
      break;
    }
    case "viewfinder_rec": {
      const padF = Math.min(w, h) * 0.05;
      const leg = Math.min(w, h) * 0.09;
      ctx.strokeStyle = c1;
      ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.006);
      ctx.beginPath();
      // 4 corners
      ctx.moveTo(padF, padF + leg); ctx.lineTo(padF, padF); ctx.lineTo(padF + leg, padF);
      ctx.moveTo(w - padF - leg, padF); ctx.lineTo(w - padF, padF); ctx.lineTo(w - padF, padF + leg);
      ctx.moveTo(padF, h - padF - leg); ctx.lineTo(padF, h - padF); ctx.lineTo(padF + leg, h - padF);
      ctx.moveTo(w - padF - leg, h - padF); ctx.lineTo(w - padF, h - padF); ctx.lineTo(w - padF, h - padF - leg);
      ctx.stroke();
      const blink = Math.floor(t * 2) % 2 === 0;
      const dotR = Math.max(5, Math.min(w, h) * 0.014);
      if (blink) {
        ctx.fillStyle = c2;
        ctx.beginPath();
        ctx.arc(padF + leg * 0.65, padF + leg * 0.6, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = c1;
      ctx.textBaseline = "middle";
      ctx.font = `700 ${Math.round(dotR * 2.1)}px "IBM Plex Mono", monospace`;
      ctx.fillText("REC", padF + leg * 0.65 + dotR * 1.8, padF + leg * 0.62);
      const sec = Math.floor(layer.localSeconds ?? 0);
      const tc = `00:${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
      ctx.textAlign = "right";
      ctx.fillText(g.label ? `${g.label}  ${tc}` : tc, w - padF - leg * 0.25, padF + leg * 0.62);
      break;
    }
  }
  ctx.restore();
}

export function rasterShape(layer: ShapeLayer): Raster {
  const pad = Math.ceil(layer.strokeWidthPx) + 2;
  const w = Math.max(1, layer.width);
  const h = Math.max(1, layer.height);
  const width = Math.ceil(w + pad * 2);
  const height = Math.ceil(h + pad * 2);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  if (layer.shape === "generator" && layer.generator) {
    drawGenerator(ctx, layer, pad, w, h);
    return { canvas, width, height };
  }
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
      return JSON.stringify(["t", fontGeneration(), layer.text, layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.emphasis, layer.reveal < 1 ? layer.reveal.toFixed(4) : 1, layer.revealUnit, layer.revealMask ? [layer.revealMask.side, layer.revealMask.progress.toFixed(3)] : null, layer.blurPadPx]);
    case "caption": {
      const w = captionWindow(layer);
      return JSON.stringify(["c", fontGeneration(), layer.elementId, layer.words.map((x) => [x.text, x.highlighted]), layer.style, layer.fontPx.toFixed(2), layer.maxWidthPx.toFixed(1), layer.mode, layer.highlightColor, w]);
    }
    case "shape":
      if (layer.shape === "generator" && layer.generator) {
        const frame = Math.floor((layer.localSeconds ?? 0) * 24);
        return JSON.stringify(["g", layer.generator.id, frame, layer.generator.color1, layer.generator.color2, layer.generator.label, layer.generator.speed, layer.width.toFixed(1), layer.height.toFixed(1), Math.round((layer.durationSeconds ?? 5) * 10)]);
      }
      return JSON.stringify(["s", layer.shape, layer.width.toFixed(1), layer.height.toFixed(1), layer.fillColor, layer.gradientToColor, layer.strokeColor, layer.strokeWidthPx.toFixed(2), layer.cornerRadius]);
    case "sticker":
      return JSON.stringify(["k", layer.stickerId, Math.ceil(layer.width), layer.fillColor]);
  }
}
