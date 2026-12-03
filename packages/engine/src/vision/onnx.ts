import { spawn } from "node:child_process";
import fs from "node:fs";
import { EditError } from "@jamcut/core";
import { ffmpegPath } from "../ffmpeg.js";
import { MODELS, ensureModel, type ModelSpec } from "../models.js";
import { runModel, runModelAll } from "../onnx.js";
import type { Box, Detection } from "./helper.js";

/**
 * Subject detection without Apple Vision: small ONNX models run with onnxruntime's WebAssembly
 * build. Faces: UltraFace. People: SSD MobileNet (COCO person class). Subject and person masks:
 * U2-Net small and MODNet. Tracking: normalized cross-correlation of the subject's patch, frame to
 * frame. Each model downloads into the workspace's models folder on first use.
 */

let modelsDir = "";

/** Where models are kept (the workspace's models folder); set by the vision service. */
export function setVisionModelsDir(dir: string) {
  modelsDir = dir;
}

function model(spec: ModelSpec) {
  if (!modelsDir) throw new EditError("INTERNAL", "Vision models folder is not set");
  return ensureModel(modelsDir, spec);
}

export interface RgbFrame {
  data: Uint8Array;
  width: number;
  height: number;
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function ffmpeg(args: string[], signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), ["-v", "error", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    const abort = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    child.on("error", reject);
    child.on("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(new EditError("INTERNAL", "Cancelled"));
      if (code !== 0) return reject(new EditError("INTERNAL", `Could not read the frame: ${err.trim()}`));
      resolve(Buffer.concat(out));
    });
  });
}

/** Parse a binary PPM (P6) image. */
function parsePpm(buf: Buffer): RgbFrame {
  let pos = 0;
  const fields: string[] = [];
  while (fields.length < 4) {
    while (/\s/.test(String.fromCharCode(buf[pos]))) pos++;
    if (buf[pos] === 0x23) {
      while (buf[pos] !== 0x0a) pos++;
      continue;
    }
    let s = "";
    while (!/\s/.test(String.fromCharCode(buf[pos]))) s += String.fromCharCode(buf[pos++]);
    fields.push(s);
  }
  pos++;
  const width = Number(fields[1]);
  const height = Number(fields[2]);
  return { data: new Uint8Array(buf.buffer, buf.byteOffset + pos, width * height * 3), width, height };
}

/** One frame as RGB, scaled so its long side is at most `maxSide` (or exactly w x h when given). */
export async function grabFrame(file: string, time: number, opts: { maxSide?: number; width?: number; height?: number } = {}, signal?: AbortSignal): Promise<RgbFrame> {
  const scale = opts.width && opts.height ? `scale=${opts.width}:${opts.height}` : `scale='if(gt(iw,ih),min(${opts.maxSide ?? 1920},iw),-2)':'if(gt(iw,ih),-2,min(${opts.maxSide ?? 1920},ih))'`;
  // (No seek at 0: a still image seeked to 0 yields no frame at all.)
  const grab = (t: number) => ffmpeg([...(t > 0 ? ["-ss", t.toFixed(4)] : []), "-i", file, "-frames:v", "1", "-vf", scale, "-f", "image2pipe", "-vcodec", "ppm", "-"], signal);
  let buf = await grab(time);
  // A time at the very end (past the last frame's start) gives nothing: take the last frame.
  if (!buf.length && time > 0) buf = await grab(Math.max(0, time - 0.25));
  if (!buf.length) throw new EditError("INTERNAL", `No frame at ${time.toFixed(2)} s`);
  return parsePpm(buf);
}

/** Evenly spaced times (within a millisecond), decodable as one stream. */
function uniformStep(times: number[]): number | null {
  if (times.length < 3) return null;
  const step = times[1] - times[0];
  if (step <= 0) return null;
  for (let i = 2; i < times.length; i++) if (Math.abs(times[i] - times[i - 1] - step) > 1e-3) return null;
  return step;
}

/**
 * Frames at the given times, in order, at width x height. Evenly spaced times come from one
 * decode; others from one seek each.
 */
async function* framesAt(file: string, times: number[], width: number, height: number, signal?: AbortSignal): AsyncGenerator<RgbFrame> {
  const step = uniformStep(times);
  if (!step) {
    for (const t of times) yield await grabFrame(file, t, { width, height }, signal).catch(() => ({ data: new Uint8Array(width * height * 3), width, height }));
    return;
  }
  const size = width * height * 3;
  const child = spawn(ffmpegPath(), ["-v", "error", ...(times[0] > 0 ? ["-ss", times[0].toFixed(4)] : []), "-i", file, "-vf", `fps=${(1 / step).toFixed(6)},scale=${width}:${height}`, "-frames:v", String(times.length), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const abort = () => child.kill("SIGKILL");
  signal?.addEventListener("abort", abort, { once: true });
  let pending: Buffer = Buffer.alloc(0);
  let sent = 0;
  let last: RgbFrame | null = null;
  try {
    for await (const chunk of child.stdout as AsyncIterable<Buffer>) {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= size && sent < times.length) {
        last = { data: new Uint8Array(pending.subarray(0, size)), width, height };
        yield last;
        pending = pending.subarray(size);
        sent++;
      }
    }
    if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
    // A stream that ends early (the file is shorter than asked) repeats its last frame.
    while (sent < times.length) {
      last ??= await grabFrame(file, times[sent], { width, height }, signal);
      yield last;
      sent++;
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    child.kill("SIGKILL");
  }
}

/** Planar float input from RGB, resized (nearest) to w x h, with per-channel normalization. */
function planar(f: RgbFrame, w: number, h: number, norm: (v: number, c: number) => number): Float32Array {
  const out = new Float32Array(3 * w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(f.height - 1, Math.floor(((y + 0.5) * f.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(f.width - 1, Math.floor(((x + 0.5) * f.width) / w));
      const s = (sy * f.width + sx) * 3;
      const d = y * w + x;
      for (let c = 0; c < 3; c++) out[c * w * h + d] = norm(f.data[s + c], c);
    }
  }
  return out;
}

/** Interleaved uint8 RGB resized (nearest) to w x h. */
function resizedRgb(f: RgbFrame, w: number, h: number): Uint8Array {
  if (f.width === w && f.height === h) return f.data;
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(f.height - 1, Math.floor(((y + 0.5) * f.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(f.width - 1, Math.floor(((x + 0.5) * f.width) / w));
      out.set(f.data.subarray((sy * f.width + sx) * 3, (sy * f.width + sx) * 3 + 3), (y * w + x) * 3);
    }
  }
  return out;
}

function iou(a: Box, b: Box) {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
}

function nms(dets: Detection[], threshold: number): Detection[] {
  const out: Detection[] = [];
  for (const d of [...dets].sort((a, b) => b.confidence - a.confidence)) if (out.every((o) => iou(o.box, d.box) < threshold)) out.push(d);
  return out;
}

const boxOf = (x0: number, y0: number, x1: number, y1: number): Box => {
  const a = clamp01(x0);
  const b = clamp01(y0);
  return { x: r4(a), y: r4(b), w: r4(clamp01(x1) - a), h: r4(clamp01(y1) - b) };
};

export async function detectFaces(f: RgbFrame): Promise<Detection[]> {
  const file = await model(MODELS.faces);
  const out = await runModelAll(file, planar(f, 320, 240, (v) => (v - 127) / 128), [1, 3, 240, 320]);
  const scores = out.scores;
  const boxes = out.boxes;
  const dets: Detection[] = [];
  for (let i = 0; i < scores.length / 2; i++) {
    const s = scores[i * 2 + 1];
    if (s < 0.7) continue;
    const box = boxOf(boxes[i * 4], boxes[i * 4 + 1], boxes[i * 4 + 2], boxes[i * 4 + 3]);
    if (box.w > 0.005 && box.h > 0.005) dets.push({ box, confidence: r4(s) });
  }
  return nms(dets, 0.3);
}

export async function detectPeople(f: RgbFrame): Promise<Detection[]> {
  const file = await model(MODELS.people);
  const out = await runModelAll(file, resizedRgb(f, 300, 300), [1, 300, 300, 3]);
  const n = Math.round(out.num_detections[0]);
  const dets: Detection[] = [];
  for (let i = 0; i < n; i++) {
    if (out.detection_classes[i] !== 1 || out.detection_scores[i] < 0.5) continue;
    const [y0, x0, y1, x1] = out.detection_boxes.subarray(i * 4, i * 4 + 4);
    dets.push({ box: boxOf(x0, y0, x1, y1), confidence: r4(out.detection_scores[i]) });
  }
  return nms(dets, 0.5);
}

/** A soft mask (0..1) at the model's resolution. */
export interface SoftMask {
  data: Float32Array;
  width: number;
  height: number;
}

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** Foreground mask: the salient subject (U2-Net small) or people (MODNet). */
export async function segment(f: RgbFrame, kind: "person" | "subject"): Promise<SoftMask> {
  if (kind === "subject") {
    const file = await model(MODELS.subjectMask);
    const out = await runModel(file, planar(f, 320, 320, (v, c) => (v / 255 - MEAN[c]) / STD[c]), [1, 3, 320, 320]);
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of out.data) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const range = hi - lo || 1;
    return { data: out.data.map((v) => (v - lo) / range), width: 320, height: 320 };
  }
  const file = await model(MODELS.personMask);
  // MODNet wants sides that are multiples of 32; about 320 on the short side.
  const k = 320 / Math.min(f.width, f.height);
  const w = Math.max(32, Math.round((f.width * k) / 32) * 32);
  const h = Math.max(32, Math.round((f.height * k) / 32) * 32);
  const out = await runModel(file, planar(f, w, h, (v) => (v - 127.5) / 127.5), [1, 3, h, w]);
  return { data: Float32Array.from(out.data), width: w, height: h };
}

/** Bilinear resample of a soft mask to w x h, as bytes 0..255. */
export function maskBytes(m: SoftMask, w: number, h: number, keep?: (x: number, y: number) => boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, ((y + 0.5) * m.height) / h - 0.5);
    const y0 = Math.min(m.height - 1, Math.floor(fy));
    const y1 = Math.min(m.height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, ((x + 0.5) * m.width) / w - 0.5);
      const x0 = Math.min(m.width - 1, Math.floor(fx));
      const x1 = Math.min(m.width - 1, x0 + 1);
      const tx = fx - x0;
      if (keep && !keep(Math.round(fx), Math.round(fy))) continue;
      const v = (m.data[y0 * m.width + x0] * (1 - tx) + m.data[y0 * m.width + x1] * tx) * (1 - ty) + (m.data[y1 * m.width + x0] * (1 - tx) + m.data[y1 * m.width + x1] * tx) * ty;
      out[y * w + x] = Math.round(clamp01((v - 0.1) / 0.8) * 255);
    }
  }
  return out;
}

/** Connected regions of a mask above 0.5 (4-neighbour), largest first; tiny specks dropped. */
export function regions(m: SoftMask): { label: Int32Array; parts: { id: number; area: number; box: Box; confidence: number }[] } {
  const { width: w, height: h, data } = m;
  const label = new Int32Array(w * h);
  const parts: { id: number; area: number; box: Box; confidence: number }[] = [];
  const stack: number[] = [];
  let next = 0;
  for (let i = 0; i < w * h; i++) {
    if (label[i] || data[i] < 0.5) continue;
    const id = ++next;
    let area = 0;
    let sum = 0;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      area++;
      sum += data[p];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && !label[q] && data[q] >= 0.5) {
          label[q] = id;
          stack.push(q);
        }
      }
    }
    parts.push({ id, area, box: boxOf(minX / w, minY / h, (maxX + 1) / w, (maxY + 1) / h), confidence: r4(sum / area) });
  }
  parts.sort((a, b) => b.area - a.area);
  const min = Math.max(4, (parts[0]?.area ?? 0) * 0.02);
  return { label, parts: parts.filter((p) => p.area >= min) };
}

// ---- The helper's operations ----

/** Faces and people at each time (source seconds). */
export async function onnxSubjects(file: string, times: number[], signal?: AbortSignal) {
  const frames: { time: number; faces?: Detection[]; people?: Detection[]; error?: string }[] = [];
  for (const time of times) {
    if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
    try {
      const f = await grabFrame(file, time, { maxSide: 640 }, signal);
      frames.push({ time, faces: await detectFaces(f), people: await detectPeople(f) });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e instanceof EditError && e.code !== "INTERNAL") throw e;
      frames.push({ time, error: (e as Error).message });
    }
  }
  return { frames };
}

/** The most noticeable subject regions at each time. */
export async function onnxSaliency(file: string, times: number[], signal?: AbortSignal) {
  const frames: { time: number; objects?: Detection[]; error?: string }[] = [];
  for (const time of times) {
    if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
    try {
      const f = await grabFrame(file, time, { maxSide: 640 }, signal);
      const { parts } = regions(await segment(f, "subject"));
      frames.push({ time, objects: parts.slice(0, 3).map((p) => ({ box: p.box, confidence: p.confidence })) });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e instanceof EditError && e.code !== "INTERNAL") throw e;
      frames.push({ time, error: (e as Error).message });
    }
  }
  return { frames };
}

function gray(f: RgbFrame): Float32Array {
  const out = new Float32Array(f.width * f.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * f.data[i * 3] + 0.587 * f.data[i * 3 + 1] + 0.114 * f.data[i * 3 + 2];
  return out;
}

/** Normalized cross-correlation of template `t` (tw x th) against image `g` at (ox, oy). */
function ncc(g: Float32Array, gw: number, t: Float32Array, tw: number, th: number, tMean: number, tNorm: number, ox: number, oy: number): number {
  let sum = 0;
  let sum2 = 0;
  let cross = 0;
  const n = tw * th;
  for (let y = 0; y < th; y++) {
    const row = (oy + y) * gw + ox;
    const trow = y * tw;
    for (let x = 0; x < tw; x++) {
      const v = g[row + x];
      sum += v;
      sum2 += v * v;
      cross += v * (t[trow + x] - tMean);
    }
  }
  const var_ = sum2 - (sum * sum) / n;
  return var_ > 1e-6 && tNorm > 1e-6 ? cross / Math.sqrt(var_ * tNorm) : 0;
}

function patch(g: Float32Array, gw: number, x: number, y: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) out.set(g.subarray((y + r) * gw + x, (y + r) * gw + x + w), r * w);
  return out;
}

/** Follow a box from the first time through the rest (top-left normalized coordinates). */
export async function onnxTrack(file: string, start: Box, times: number[], signal?: AbortSignal) {
  const first = await grabFrame(file, times[0], { maxSide: 320 }, signal);
  const W = first.width;
  const H = first.height;
  const tw = Math.max(4, Math.min(W - 1, Math.round(start.w * W)));
  const th = Math.max(4, Math.min(H - 1, Math.round(start.h * H)));
  let px = Math.min(W - tw, Math.max(0, Math.round(start.x * W)));
  let py = Math.min(H - th, Math.max(0, Math.round(start.y * H)));
  let template = patch(gray(first), W, px, py, tw, th);
  const out: { time: number; box?: Box; confidence?: number }[] = [];
  let lost = false;
  let i = 0;
  for await (const f of framesAt(file, times, W, H, signal)) {
    const time = times[i++];
    if (i === 1) {
      out.push({ time, box: boxOf(px / W, py / H, (px + tw) / W, (py + th) / H), confidence: 1 });
      continue;
    }
    const g = gray(f);
    let tMean = 0;
    for (const v of template) tMean += v;
    tMean /= template.length;
    let tNorm = 0;
    for (const v of template) tNorm += (v - tMean) * (v - tMean);
    const reach = Math.round(Math.max(tw, th) * 0.75) + 6;
    const x0 = Math.max(0, px - reach);
    const x1 = Math.min(W - tw, px + reach);
    const y0 = Math.max(0, py - reach);
    const y1 = Math.min(H - th, py + reach);
    let best = -2;
    let bx = px;
    let by = py;
    for (let y = y0; y <= y1; y += 2) {
      for (let x = x0; x <= x1; x += 2) {
        const s = ncc(g, W, template, tw, th, tMean, tNorm, x, y);
        if (s > best) [best, bx, by] = [s, x, y];
      }
    }
    for (let y = Math.max(y0, by - 1); y <= Math.min(y1, by + 1); y++) {
      for (let x = Math.max(x0, bx - 1); x <= Math.min(x1, bx + 1); x++) {
        const s = ncc(g, W, template, tw, th, tMean, tNorm, x, y);
        if (s > best) [best, bx, by] = [s, x, y];
      }
    }
    if (best < 0.35) {
      lost = true;
      break;
    }
    px = bx;
    py = by;
    out.push({ time, box: boxOf(px / W, py / H, (px + tw) / W, (py + th) / H), confidence: r4(Math.max(0, best)) });
    // Let the template follow slow changes in look (lighting, turning) without drifting off.
    if (best > 0.7) {
      const now = patch(g, W, px, py, tw, th);
      for (let k = 0; k < template.length; k++) template[k] = template[k] * 0.85 + now[k] * 0.15;
    }
  }
  return { frames: out, lost };
}

/** Cut the subject (or the person) out of one frame into a cropped transparent PNG. */
export async function onnxCutout(file: string, time: number, out: string, opts: { kind?: "person" | "subject"; point?: [number, number] } = {}) {
  const f = await grabFrame(file, time, { maxSide: 2048 });
  const m = await segment(f, opts.kind ?? "subject");
  const { label, parts } = regions(m);
  let keep: Set<number>;
  if (opts.point) {
    const x = Math.min(m.width - 1, Math.max(0, Math.floor(opts.point[0] * m.width)));
    const y = Math.min(m.height - 1, Math.max(0, Math.floor(opts.point[1] * m.height)));
    const id = label[y * m.width + x];
    if (!id || !parts.some((p) => p.id === id)) throw new EditError("INVALID_ARGUMENT", "Vision: No subject at that point");
    keep = new Set([id]);
  } else keep = new Set(parts.map((p) => p.id));
  if (!keep.size) throw new EditError("INVALID_ARGUMENT", "Vision: No subject found in that frame");
  // Keep only the chosen regions (and the soft edge just around them).
  const near = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < m.width && yy < m.height && keep.has(label[yy * m.width + xx])) return true;
      }
    }
    return false;
  };
  const alpha = maskBytes(m, f.width, f.height, near);
  let minX = f.width;
  let minY = f.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      if (alpha[y * f.width + x] < 128) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new EditError("INVALID_ARGUMENT", "Vision: No subject found in that frame");
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const rgba = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const s = (minY + y) * f.width + minX + x;
      const d = (y * cw + x) * 4;
      rgba[d] = f.data[s * 3];
      rgba[d + 1] = f.data[s * 3 + 1];
      rgba[d + 2] = f.data[s * 3 + 2];
      rgba[d + 3] = alpha[s];
    }
  }
  await writePng(rgba, cw, ch, out);
  return { path: out, width: cw, height: ch, instances: keep.size, box: { x: r4(minX / f.width), y: r4(minY / f.height), w: r4(cw / f.width), h: r4(ch / f.height) } };
}

function writePng(rgba: Buffer, w: number, h: number, out: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tmp = `${out}.${process.pid}.png`;
    const child = spawn(ffmpegPath(), ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", "-", "-frames:v", "1", tmp], { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        fs.rmSync(tmp, { force: true });
        return reject(new EditError("INTERNAL", `Could not write ${out}: ${err.trim()}`));
      }
      fs.renameSync(tmp, out);
      resolve();
    });
    child.stdin.end(rgba);
  });
}

/**
 * 8-bit masks at width x height for each time. The model runs on keyframes (about 8 a second for
 * subjects, 15 for people) and the frames between blend the two nearest keyframe masks.
 */
export async function onnxMasks(file: string, times: number[], width: number, height: number, kind: "person" | "subject", onMask: (mask: Buffer, index: number) => void, signal?: AbortSignal): Promise<void> {
  const step = times.length > 1 ? times[1] - times[0] : 1;
  const every = Math.max(1, Math.round(1 / (step * (kind === "subject" ? 8 : 15))));
  const fw = Math.min(640, width * 2);
  const fh = Math.max(2, Math.round((fw * height) / width));
  let prev: Uint8Array | null = null;
  let prevIndex = -1;
  let i = 0;
  for await (const f of framesAt(file, times, fw, fh, signal)) {
    const index = i++;
    if (index % every !== 0 && index !== times.length - 1) continue;
    const mask = maskBytes(await segment(f, kind), width, height);
    // Frames since the last keyframe blend from it to this one.
    for (let k = prevIndex + 1; k < index; k++) {
      if (!prev) {
        onMask(Buffer.from(mask), k);
        continue;
      }
      const t = (k - prevIndex) / (index - prevIndex);
      const blend = Buffer.alloc(width * height);
      for (let p = 0; p < blend.length; p++) blend[p] = Math.round(prev[p] * (1 - t) + mask[p] * t);
      onMask(blend, k);
    }
    onMask(Buffer.from(mask), index);
    prev = mask;
    prevIndex = index;
  }
  if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
  for (let k = prevIndex + 1; k < times.length; k++) onMask(Buffer.from(prev ?? new Uint8Array(width * height)), k);
}
