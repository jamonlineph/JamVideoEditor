import { decodePcm } from "../ffmpeg.js";
import { audioOffset, type AudioOffset } from "./dsp.js";

const SYNC_RATE = 8000;

/**
 * Line recordings of the same event up by their sound. Returns, for each file, where its first
 * sample falls on the first file's clock (the first is 0 with confidence Infinity). Looks at up to
 * `maxSeconds` of each file (default 20 minutes), which is plenty to find the match.
 */
export async function syncRecordings(files: string[], opts: { maxSeconds?: number; signal?: AbortSignal } = {}): Promise<AudioOffset[]> {
  const max = opts.maxSeconds ?? 20 * 60;
  const pcm = await Promise.all(files.map((file) => decodePcm(file, { durationSeconds: max, sampleRate: SYNC_RATE, channels: 1, signal: opts.signal })));
  return pcm.map((p, i) => (i === 0 ? { offsetSeconds: 0, confidence: Infinity } : audioOffset(pcm[0], p, SYNC_RATE)));
}
