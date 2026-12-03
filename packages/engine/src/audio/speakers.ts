import { EditError, labelWordSpeakers, type SpeakerMap } from "@jamcut/core";
import type { EngineHost } from "../host.js";
import type { JobContext, JobInfo } from "../jobs.js";
import { decodePcm } from "../ffmpeg.js";
import { MODELS, ensureModel } from "../models.js";
import { findPauses, levelStats, rmsEnvelope } from "./dsp.js";
import { kaldiFbank, meanNormalized } from "./fbank.js";
import { DEFAULT_THRESHOLD, clusterSpeakers, embeddingWindows, regionsFromWords, speakerTurns, type TimeRange } from "./diarize.js";

const SAMPLE_RATE = 16000;

type Ort = typeof import("onnxruntime-web");
let ortModule: Promise<Ort> | undefined;
const sessions = new Map<string, Promise<import("onnxruntime-web").InferenceSession>>();

/** onnxruntime's WebAssembly build: runs everywhere Node does, with no native module to ship. */
function ort(): Promise<Ort> {
  ortModule ??= import("onnxruntime-web").then((m) => {
    const o = ((m as unknown as { default?: Ort }).default ?? m) as Ort;
    o.env.wasm.numThreads = 1;
    o.env.logLevel = "error";
    if (process.env.JAMCUT_ORT_WASM_DIR) o.env.wasm.wasmPaths = process.env.JAMCUT_ORT_WASM_DIR.replace(/\/?$/, "/");
    return o;
  });
  return ortModule;
}

async function session(file: string) {
  let s = sessions.get(file);
  if (!s) {
    s = ort().then((o) => o.InferenceSession.create(file));
    sessions.set(file, s);
  }
  return s;
}

/** Speech regions from the audio level, for media without a transcript. */
export function regionsFromAudio(pcm: Float32Array, sampleRate: number): TimeRange[] {
  const env = rmsEnvelope(pcm, sampleRate);
  const total = pcm.length / sampleRate;
  const pauses = findPauses(env, levelStats(pcm, env).silenceThresholdDb, 0.25, total);
  const out: TimeRange[] = [];
  let t = 0;
  for (const p of pauses) {
    if (p.start - t > 0.05) out.push({ start: t, end: p.start });
    t = p.end;
  }
  if (total - t > 0.05) out.push({ start: t, end: total });
  return out;
}

/** Unit-length speaker embedding of each window (the model's own CMN'd fbank input). */
export async function embedWindows(modelFile: string, pcm: Float32Array, windows: TimeRange[], signal?: AbortSignal): Promise<Float32Array[]> {
  const o = await ort();
  const s = await session(modelFile);
  const out: Float32Array[] = [];
  for (const w of windows) {
    if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
    const a = Math.max(0, Math.floor(w.start * SAMPLE_RATE));
    const b = Math.min(pcm.length, Math.ceil(w.end * SAMPLE_RATE));
    const feats = kaldiFbank(pcm.subarray(a, b), SAMPLE_RATE);
    if (feats.frames < 10) {
      out.push(new Float32Array(0));
      continue;
    }
    const input = new o.Tensor("float32", meanNormalized(feats, 0, feats.frames), [1, feats.frames, feats.bins]);
    const res = await s.run({ [s.inputNames[0]]: input });
    out.push(Float32Array.from(res[s.outputNames[0]].data as Float32Array));
  }
  return out;
}

export interface DiarizeOptions {
  /** Exact number of people, when known (otherwise found from how alike the voices are). */
  numSpeakers?: number;
  /** Cosine similarity at which two voices count as one (default about 0.4). */
  threshold?: number;
  /** Download address override for the model (tests, mirrors). */
  modelUrl?: string;
}

/** Who speaks when: speaker turns per media file, with speaker numbers shared across the files. */
export class SpeakerService {
  constructor(private readonly host: EngineHost) {}

  maps(): Record<string, SpeakerMap> {
    return this.host.store.loadSpeakerMaps();
  }

  names(): Record<string, string> {
    return this.host.store.loadSpeakerNames();
  }

  rename(speaker: number, name: string) {
    const names = { ...this.names() };
    if (name.trim()) names[String(speaker)] = name.trim();
    else delete names[String(speaker)];
    this.host.store.saveSpeakerNames(names);
    this.host.emit("transcript", { projectId: this.host.projectId, speakers: true });
    return names;
  }

  async diarize(mediaIds: string[], job: JobContext, opts: DiarizeOptions = {}): Promise<{ mediaId: string; speakers: number[]; turns: number }[]> {
    const host = this.host;
    const media = mediaIds.map((id) => {
      const m = host.project.media[id];
      if (!m) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${id}"`);
      if (!m.hasAudio) throw new EditError("UNSUPPORTED_MEDIA", `${m.name} has no audio`);
      return m;
    });
    const model = await ensureModel(host.paths.models, MODELS.speaker, job, { url: opts.modelUrl });
    const transcripts = host.transcripts.all();
    const perFile: { pcm: Float32Array; regions: TimeRange[]; windows: TimeRange[] }[] = [];
    const vectors: Float32Array[] = [];
    for (const [i, m] of media.entries()) {
      job.progress(0.3 + (0.6 * i) / media.length, `Listening to ${m.name}`);
      const pcm = await decodePcm(m.path, { sampleRate: SAMPLE_RATE, channels: 1, signal: job.signal });
      const words = transcripts[m.id]?.words;
      const regions = words?.length ? regionsFromWords(words) : regionsFromAudio(pcm, SAMPLE_RATE);
      const windows = embeddingWindows(regions);
      const emb = await embedWindows(model, pcm, windows, job.signal);
      perFile.push({ pcm, regions, windows });
      vectors.push(...emb);
    }
    const usable = vectors.map((v) => v.length > 0);
    const labels = clusterSpeakers(vectors.filter((_, i) => usable[i]), { threshold: opts.threshold ?? DEFAULT_THRESHOLD, numSpeakers: opts.numSpeakers });
    let k = 0;
    let v = 0;
    const results: { mediaId: string; speakers: number[]; turns: number }[] = [];
    for (const [i, m] of media.entries()) {
      const { regions, windows } = perFile[i];
      const kept: TimeRange[] = [];
      const ownLabels: number[] = [];
      for (const w of windows) {
        if (usable[v++]) {
          kept.push(w);
          ownLabels.push(labels[k++]);
        }
      }
      const turns = speakerTurns(regions, kept, ownLabels);
      const map: SpeakerMap = { mediaId: m.id, model: MODELS.speaker.file, createdAt: host.now(), turns };
      host.store.saveSpeakerMap(map);
      const t = transcripts[m.id];
      if (t) host.store.saveTranscript({ ...t, words: labelWordSpeakers(t.words, turns) });
      results.push({ mediaId: m.id, speakers: [...new Set(turns.map((x) => x.speaker))].sort((a, b) => a - b), turns: turns.length });
    }
    job.progress(1, `${new Set(labels).size} speaker${new Set(labels).size === 1 ? "" : "s"}`);
    host.emit("transcript", { projectId: host.projectId, speakers: true });
    return results;
  }

  start(mediaIds: string[], opts: DiarizeOptions = {}): JobInfo {
    return this.host.jobs.start("diarize", (job) => this.diarize(mediaIds, job, opts), { projectId: this.host.projectId });
  }
}
