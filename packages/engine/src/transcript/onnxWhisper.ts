import fs from "node:fs";
import { EditError } from "@jamcut/core";
import type { JobContext } from "../jobs.js";
import { MODELS, ensureModel } from "../models.js";
import { ort, onnxSession, type OrtSession } from "../onnx.js";
import type { RawWord } from "./service.js";

/**
 * Whisper (base, quantized ONNX) run with onnxruntime's WebAssembly build: transcripts on
 * computers and phones without whisper.cpp (Android, or a desktop where it is not installed).
 * Greedy decoding with Whisper's timestamp rules gives segments; words inside a segment get
 * times in proportion to their length, which the caller then aligns to the audio's energy.
 */

const SR = 16000;
const N_FFT = 400;
const HOP = 160;
const N_MELS = 80;
const WINDOW_SAMPLES = 30 * SR;
const FRAMES = 3000;

const EOT = 50257;
const SOT = 50258;
const TRANSCRIBE = 50359;
const SOT_PREV = 50361;
const NO_TIMESTAMPS = 50363;
const TS_BEGIN = 50364;
const MAX_INITIAL_TS = 50;
const MAX_TOKENS = 224;
/** From the model's generation_config.json. */
const SUPPRESS = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254, 50258, 50358, 50359, 50360, 50361, 50362, NO_TIMESTAMPS];
const BEGIN_SUPPRESS = [220, EOT];
/**
 * " Umm, let me think like, hmm... Okay, here's what I'm, like, thinking." as tokens: the same
 * prompt whisper.cpp gets, which keeps fillers ("um", "uh") in the transcript.
 */
const VERBATIM_PROMPT_TOKENS = [18918, 11, 718, 385, 519, 411, 11, 16478, 485, 1033, 11, 510, 311, 437, 286, 478, 11, 411, 11, 1953, 13];

// ---- Log-mel features (as Whisper's feature extractor computes them) ----

let melFilters: Float32Array | undefined;
let dft: { cos: Float32Array; sin: Float32Array } | undefined;
let hann: Float32Array | undefined;

const hzToMel = (f: number) => (f < 1000 ? f / (200 / 3) : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27));
const melToHz = (m: number) => (m < 15 ? m * (200 / 3) : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));

/** librosa.filters.mel(sr=16000, n_fft=400, n_mels=80): Slaney mel scale and area normalization. */
function filters(): Float32Array {
  if (melFilters) return melFilters;
  const bins = N_FFT / 2 + 1;
  const out = new Float32Array(N_MELS * bins);
  const lo = hzToMel(0);
  const hi = hzToMel(SR / 2);
  const melF = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz(lo + ((hi - lo) * i) / (N_MELS + 1)));
  for (let m = 0; m < N_MELS; m++) {
    const enorm = 2 / (melF[m + 2] - melF[m]);
    for (let k = 0; k < bins; k++) {
      const f = (k * SR) / N_FFT;
      const lower = (f - melF[m]) / (melF[m + 1] - melF[m]);
      const upper = (melF[m + 2] - f) / (melF[m + 2] - melF[m + 1]);
      out[m * bins + k] = Math.max(0, Math.min(lower, upper)) * enorm;
    }
  }
  return (melFilters = out);
}

/** Whisper's input: 80 x 3000 log-mel frames of 30 s of audio (zero-padded). */
export function logMel(pcm: Float32Array): Float32Array {
  const bins = N_FFT / 2 + 1;
  hann ??= Float32Array.from({ length: N_FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT));
  if (!dft) {
    const cos = new Float32Array(bins * N_FFT);
    const sin = new Float32Array(bins * N_FFT);
    for (let k = 0; k < bins; k++) {
      for (let n = 0; n < N_FFT; n++) {
        cos[k * N_FFT + n] = Math.cos((2 * Math.PI * k * n) / N_FFT);
        sin[k * N_FFT + n] = Math.sin((2 * Math.PI * k * n) / N_FFT);
      }
    }
    dft = { cos, sin };
  }
  const audio = new Float32Array(WINDOW_SAMPLES);
  audio.set(pcm.subarray(0, WINDOW_SAMPLES));
  // Centered frames: reflect-pad by half a window on each side.
  const pad = N_FFT / 2;
  const padded = new Float32Array(WINDOW_SAMPLES + 2 * pad);
  padded.set(audio, pad);
  for (let i = 0; i < pad; i++) {
    padded[pad - 1 - i] = audio[i + 1];
    padded[pad + WINDOW_SAMPLES + i] = audio[WINDOW_SAMPLES - 2 - i];
  }
  const mel = filters();
  const spec = new Float32Array(N_MELS * FRAMES);
  const frame = new Float32Array(N_FFT);
  const power = new Float32Array(bins);
  const speechFrames = Math.min(FRAMES, Math.ceil((pcm.length + pad) / HOP) + 1);
  let max = -Infinity;
  for (let t = 0; t < FRAMES; t++) {
    if (t < speechFrames) {
      for (let n = 0; n < N_FFT; n++) frame[n] = padded[t * HOP + n] * hann[n];
      for (let k = 0; k < bins; k++) {
        let re = 0;
        let im = 0;
        const row = k * N_FFT;
        for (let n = 0; n < N_FFT; n++) {
          re += frame[n] * dft.cos[row + n];
          im -= frame[n] * dft.sin[row + n];
        }
        power[k] = re * re + im * im;
      }
    } else power.fill(0);
    for (let m = 0; m < N_MELS; m++) {
      let e = 0;
      for (let k = 0; k < bins; k++) e += mel[m * bins + k] * power[k];
      const v = Math.log10(Math.max(e, 1e-10));
      spec[m * FRAMES + t] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < spec.length; i++) spec[i] = (Math.max(spec[i], max - 8) + 4) / 4;
  return spec;
}

// ---- Tokens to text ----

interface Vocab {
  pieces: string[];
  languages: Map<string, number>;
  byteOf: Map<string, number>;
}

let vocabCache: { file: string; vocab: Vocab } | undefined;

function loadVocab(vocabFile: string, addedFile: string): Vocab {
  if (vocabCache?.file === vocabFile) return vocabCache.vocab;
  const pieces: string[] = [];
  for (const [piece, id] of Object.entries(JSON.parse(fs.readFileSync(vocabFile, "utf8")) as Record<string, number>)) pieces[id] = piece;
  const languages = new Map<string, number>();
  for (const [token, id] of Object.entries(JSON.parse(fs.readFileSync(addedFile, "utf8")) as Record<string, number>)) {
    const m = /^<\|([a-z]{2,3})\|>$/.exec(token);
    if (m && id > SOT && id < TRANSCRIBE - 1) languages.set(m[1], id);
  }
  // GPT-2's byte-to-character table, reversed.
  const bs = [...range(33, 126), ...range(161, 172), ...range(174, 255)];
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n++);
    }
  }
  const byteOf = new Map(cs.map((c, i) => [String.fromCharCode(c), bs[i]]));
  const vocab = { pieces, languages, byteOf };
  vocabCache = { file: vocabFile, vocab };
  return vocab;
}

function range(a: number, b: number) {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

const utf8 = new TextDecoder("utf-8", { fatal: false });

function detokenize(vocab: Vocab, ids: number[]): string {
  const bytes: number[] = [];
  for (const id of ids) {
    if (id >= EOT) continue;
    for (const ch of vocab.pieces[id] ?? "") bytes.push(vocab.byteOf.get(ch) ?? 32);
  }
  return utf8.decode(Uint8Array.from(bytes));
}

// ---- Decoding ----

type Tensor = import("onnxruntime-web").Tensor;

interface Models {
  encoder: OrtSession;
  decoder: OrtSession;
  vocab: Vocab;
  layers: number;
}

async function loadModels(modelsDir: string, job?: JobContext): Promise<Models> {
  const files = [];
  for (const spec of [MODELS.whisperEncoder, MODELS.whisperDecoder, MODELS.whisperVocab, MODELS.whisperAddedTokens]) files.push(await ensureModel(modelsDir, spec, job));
  const [encoder, decoder] = await Promise.all([onnxSession(files[0]), onnxSession(files[1])]);
  const layers = decoder.inputNames.filter((n) => /^past_key_values\.\d+\.decoder\.key$/.test(n)).length;
  return { encoder, decoder, vocab: loadVocab(files[2], files[3]), layers };
}

function logSoftmax(logits: Float32Array): Float32Array {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  for (const v of logits) sum += Math.exp(v - max);
  const lse = max + Math.log(sum);
  return logits.map((v) => v - lse);
}

/** Runs the decoder one step at a time, keeping its self-attention cache. */
class Decoder {
  private past: Record<string, Tensor> = {};
  private started = false;

  constructor(
    private readonly o: typeof import("onnxruntime-web"),
    private readonly m: Models,
    private readonly encoded: Tensor,
  ) {
    const empty = new o.Tensor("float32", new Float32Array(0), [1, 8, 0, 64]);
    for (let l = 0; l < m.layers; l++) for (const part of ["decoder", "encoder"]) for (const kv of ["key", "value"]) this.past[`past_key_values.${l}.${part}.${kv}`] = empty;
  }

  /** Feed tokens; returns the logits after the last one. */
  async step(tokens: number[]): Promise<Float32Array> {
    const o = this.o;
    const res = await this.m.decoder.run({
      input_ids: new o.Tensor("int64", BigInt64Array.from(tokens.map(BigInt)), [1, tokens.length]),
      encoder_hidden_states: this.encoded,
      use_cache_branch: new o.Tensor("bool", [this.started], [1]),
      ...this.past,
    });
    for (let l = 0; l < this.m.layers; l++) {
      for (const kv of ["key", "value"]) {
        this.past[`past_key_values.${l}.decoder.${kv}`] = res[`present.${l}.decoder.${kv}`];
        // The cross-attention cache is computed on the first step and reused after.
        if (!this.started) this.past[`past_key_values.${l}.encoder.${kv}`] = res[`present.${l}.encoder.${kv}`];
      }
    }
    this.started = true;
    const logits = res.logits;
    const vocab = logits.dims[2];
    return (logits.data as Float32Array).slice((tokens.length - 1) * vocab, tokens.length * vocab);
  }
}

/** Whisper's timestamp rules (openai/whisper ApplyTimestampRules) on one step's logits. */
function applyRules(logits: Float32Array, sampled: number[]) {
  for (const t of SUPPRESS) logits[t] = -Infinity;
  if (!sampled.length) for (const t of BEGIN_SUPPRESS) logits[t] = -Infinity;
  const last = sampled.length >= 1 && sampled[sampled.length - 1] >= TS_BEGIN;
  const penultimate = sampled.length < 2 || sampled[sampled.length - 2] >= TS_BEGIN;
  if (last) {
    if (penultimate) logits.fill(-Infinity, TS_BEGIN);
    else logits.fill(-Infinity, 0, EOT);
  }
  const stamps = sampled.filter((t) => t >= TS_BEGIN);
  if (stamps.length) {
    const lastTs = last && !penultimate ? stamps[stamps.length - 1] : stamps[stamps.length - 1] + 1;
    logits.fill(-Infinity, TS_BEGIN, lastTs);
  }
  if (!sampled.length) {
    logits.fill(-Infinity, 0, TS_BEGIN);
    logits.fill(-Infinity, TS_BEGIN + MAX_INITIAL_TS + 1);
  }
  const lp = logSoftmax(logits);
  let tsMax = -Infinity;
  for (let i = TS_BEGIN; i < lp.length; i++) if (lp[i] > tsMax) tsMax = lp[i];
  let tsSum = 0;
  for (let i = TS_BEGIN; i < lp.length; i++) tsSum += Math.exp(lp[i] - tsMax);
  const tsLogprob = tsMax + Math.log(tsSum);
  let textMax = -Infinity;
  for (let i = 0; i < TS_BEGIN; i++) if (lp[i] > textMax) textMax = lp[i];
  if (tsLogprob > textMax) logits.fill(-Infinity, 0, TS_BEGIN);
}

export interface Segment {
  start: number;
  end: number;
  tokens: number[];
  probs: number[];
}

/** Decode one 30 s window: its segments (window seconds) and how far the audio was consumed. */
async function decodeWindow(o: typeof import("onnxruntime-web"), m: Models, pcm: Float32Array, language: number | "auto"): Promise<{ segments: Segment[]; consumed: number; language: number }> {
  const enc = await m.encoder.run({ [m.encoder.inputNames[0]]: new o.Tensor("float32", logMel(pcm), [1, N_MELS, FRAMES]) });
  const encoded = enc[m.encoder.outputNames[0]];
  let lang = language;
  if (lang === "auto") {
    const probe = new Decoder(o, m, encoded);
    const logits = await probe.step([SOT]);
    let best = -Infinity;
    let id = m.vocab.languages.get("en")!;
    for (const l of m.vocab.languages.values()) if (logits[l] > best) [best, id] = [logits[l], l];
    lang = id;
  }
  const dec = new Decoder(o, m, encoded);
  const prompt = [SOT_PREV, ...VERBATIM_PROMPT_TOKENS, SOT, lang, TRANSCRIBE];
  let logits = await dec.step(prompt);
  const sampled: number[] = [];
  const probs: number[] = [];
  while (sampled.length < MAX_TOKENS) {
    applyRules(logits, sampled);
    let best = 0;
    for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i;
    if (best === EOT) break;
    probs.push(Math.exp(logSoftmax(logits)[best]));
    sampled.push(best);
    // A text loop (the same three tokens over and over) is a hallucination: stop.
    const n = sampled.length;
    if (n >= 12 && sampled.slice(n - 3).join() === sampled.slice(n - 6, n - 3).join() && sampled.slice(n - 6, n - 3).join() === sampled.slice(n - 9, n - 6).join()) break;
    logits = await dec.step([best]);
  }
  const windowSeconds = Math.min(30, pcm.length / SR);
  const isTs = sampled.map((t) => t >= TS_BEGIN);
  const singleEnding = isTs.length >= 2 && !isTs[isTs.length - 2] && isTs[isTs.length - 1];
  const consecutive: number[] = [];
  for (let i = 1; i < sampled.length; i++) if (isTs[i - 1] && isTs[i]) consecutive.push(i);
  const segments: Segment[] = [];
  const text = (from: number, to: number) => {
    const tokens: number[] = [];
    const p: number[] = [];
    for (let i = from; i < to; i++) {
      if (!isTs[i]) {
        tokens.push(sampled[i]);
        p.push(probs[i]);
      }
    }
    return { tokens, probs: p };
  };
  let consumed: number;
  if (consecutive.length) {
    const slices = singleEnding ? [...consecutive, sampled.length] : consecutive;
    let lastSlice = 0;
    for (const cur of slices) {
      const start = (sampled[lastSlice] - TS_BEGIN) * 0.02;
      const end = (sampled[cur - 1] - TS_BEGIN) * 0.02;
      const t = text(lastSlice, cur);
      if (t.tokens.length) segments.push({ start, end: Math.max(end, start + 0.1), ...t });
      lastSlice = cur;
    }
    consumed = singleEnding ? windowSeconds : (sampled[lastSlice - 1] - TS_BEGIN) * 0.02;
  } else {
    const stamps = sampled.filter((t) => t >= TS_BEGIN);
    const end = stamps.length && stamps[stamps.length - 1] !== TS_BEGIN ? (stamps[stamps.length - 1] - TS_BEGIN) * 0.02 : windowSeconds;
    const t = text(0, sampled.length);
    if (t.tokens.length) segments.push({ start: stamps.length ? (stamps[0] - TS_BEGIN) * 0.02 : 0, end, ...t });
    consumed = windowSeconds;
  }
  // Never stall: a window always moves forward by at least a second.
  return { segments, consumed: Math.max(consumed, Math.min(windowSeconds, 1)), language: lang };
}

/** Words of a segment, with times shared out in proportion to their length. */
/**
 * Where there is sound in `pcm` between `from` and `to` (seconds): runs of 20 ms frames louder
 * than a tenth of the loudest frame, with gaps shorter than `minGap` bridged (the breaks between
 * words), so only real pauses split runs.
 */
export function voicedRuns(pcm: Float32Array, from: number, to: number, minGap = 0.25): [number, number][] {
  const hop = Math.round(0.02 * SR);
  const a = Math.max(0, Math.floor(from * SR));
  const b = Math.min(pcm.length, Math.ceil(to * SR));
  const levels: number[] = [];
  for (let i = a; i < b; i += hop) {
    let e = 0;
    const end = Math.min(b, i + hop);
    for (let j = i; j < end; j++) e += pcm[j] * pcm[j];
    levels.push(Math.sqrt(e / Math.max(1, end - i)));
  }
  const peak = Math.max(0, ...levels);
  const threshold = Math.max(0.002, peak * 0.1);
  const runs: [number, number][] = [];
  levels.forEach((level, k) => {
    if (level < threshold) return;
    const t0 = (a + k * hop) / SR;
    const t1 = Math.min(to, t0 + hop / SR);
    const last = runs[runs.length - 1];
    if (last && t0 - last[1] < minGap) last[1] = t1;
    else runs.push([t0, t1]);
  });
  return runs;
}

/**
 * Lay out a segment's words in time. Whisper gives times per segment only, so each word gets a
 * share of the segment's voiced time by its length, and each pause in the audio is placed at the
 * word edge nearest to it.
 */
function segmentWords(vocab: Vocab, seg: Segment, offset: number, pcm?: Float32Array): RawWord[] {
  const groups: { ids: number[]; probs: number[] }[] = [];
  seg.tokens.forEach((id, i) => {
    const piece = vocab.pieces[id] ?? "";
    // A piece that starts with a space ("Ġ") begins a new word.
    if (!groups.length || piece.startsWith("Ġ")) groups.push({ ids: [], probs: [] });
    groups[groups.length - 1].ids.push(id);
    groups[groups.length - 1].probs.push(seg.probs[i]);
  });
  const words = groups.map((g) => ({ text: detokenize(vocab, g.ids).trim(), p: g.probs.reduce((a, b) => a + b, 0) / g.probs.length })).filter((w) => w.text);
  const weight = (w: { text: string }) => w.text.replace(/[^\p{L}\p{N}]/gu, "").length + 1;
  const total = words.reduce((s, w) => s + weight(w), 0);
  let runs = pcm ? voicedRuns(pcm, seg.start, seg.end) : [];
  if (!runs.length) runs = [[seg.start, seg.end]];
  const voiced = runs.reduce((s, [r0, r1]) => s + (r1 - r0), 0);
  // Position `x` along the voiced time, as a time. At a run's edge, an end stays in the run before
  // the pause and a start moves to the run after it.
  const at = (x: number, side: "start" | "end") => {
    let left = x;
    for (let k = 0; k < runs.length; k++) {
      const len = runs[k][1] - runs[k][0];
      const last = k === runs.length - 1;
      if (left < len - 1e-9 || last || (side === "end" && left <= len + 1e-9)) return runs[k][0] + Math.min(left, len);
      left -= len;
    }
    return runs[runs.length - 1][1];
  };
  // Word edges along the voiced time, by length; then the edge nearest each pause moves onto it,
  // so the pause falls between two words instead of inside one.
  const edges = [0];
  for (const w of words) edges.push(edges[edges.length - 1] + (voiced * weight(w)) / total);
  let gapAt = 0;
  let lastEdge = 0;
  for (let k = 0; k < runs.length - 1; k++) {
    gapAt += runs[k][1] - runs[k][0];
    let best = -1;
    for (let j = lastEdge + 1; j < edges.length - 1; j++) if (best < 0 || Math.abs(edges[j] - gapAt) < Math.abs(edges[best] - gapAt)) best = j;
    if (best < 0) break;
    edges[best] = gapAt;
    lastEdge = best;
  }
  return words.map((w, i) => ({ text: w.text, start: offset + at(edges[i], "start"), end: offset + at(edges[i + 1], "end"), confidence: w.p }));
}

/**
 * Transcribe `pcm` (16 kHz mono) from `fromSeconds` to `toSeconds`, 30 s at a time. Times are
 * in seconds of `pcm`. `language` is a code ("en") or "auto".
 */
export async function transcribeOnnx(modelsDir: string, pcm: Float32Array, fromSeconds: number, toSeconds: number, language: string, job: JobContext, onProgress?: (seconds: number) => void): Promise<{ words: RawWord[]; language?: string }> {
  const o = await ort();
  const m = await loadModels(modelsDir, job);
  let lang: number | "auto" = language === "auto" ? "auto" : (m.vocab.languages.get(language) ?? (() => { throw new EditError("INVALID_ARGUMENT", `Whisper does not know the language "${language}"`); })());
  const words: RawWord[] = [];
  let seek = fromSeconds;
  while (toSeconds - seek > 0.3) {
    if (job.signal.aborted) throw new EditError("INTERNAL", "Cancelled");
    const a = Math.floor(seek * SR);
    const b = Math.min(pcm.length, Math.floor(toSeconds * SR), a + WINDOW_SAMPLES);
    const window = pcm.subarray(a, b);
    // Silence needs no model (and Whisper tends to invent words in it).
    let energy = 0;
    for (const v of window) energy += v * v;
    if (Math.sqrt(energy / Math.max(1, window.length)) < 0.002) {
      seek += window.length / SR;
      onProgress?.(seek);
      continue;
    }
    const r = await decodeWindow(o, m, window, lang);
    lang = r.language;
    for (const seg of r.segments) words.push(...segmentWords(m.vocab, seg, seek, window));
    seek += r.consumed;
    onProgress?.(seek);
  }
  const code = typeof lang === "number" ? [...m.vocab.languages.entries()].find(([, id]) => id === lang)?.[0] : undefined;
  return { words, language: code };
}
