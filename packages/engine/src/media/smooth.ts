import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EditError, type MediaAsset } from "@jamcut/core";
import { ffmpegFilters, runFfmpeg } from "../ffmpeg.js";
import type { JobContext } from "../jobs.js";

/** In-between frames that follow what moves, instead of blending one picture into the next. */
const INTERPOLATE = "mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1";
/** The filter needs pictures before and after the ones it makes. */
const PAD_SECONDS = 0.25;
/** What the filter holds in memory for each pixel, measured at 1080p. */
const BYTES_PER_PIXEL = 340;
const BITS_PER_PIXEL = 0.06;
const ENCODE = ["-an", "-sn", "-dn", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-bf", "0", "-g", "30", "-pix_fmt", "yuv420p"];

const android = () => process.env.JAMCUT_ANDROID === "1";
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export interface SmoothSpec {
  fromSourceSeconds: number;
  toSourceSeconds: number;
  fps: number;
}

/** Phones get at most 1080p. */
function outputSize(media: MediaAsset) {
  const [width, height] = [media.width ?? 1920, media.height ?? 1080];
  const scale = android() ? Math.min(1, 1080 / Math.min(width, height)) : 1;
  return { width: even(width * scale), height: even(height * scale), scaled: scale < 1 };
}

/** The filter uses one processor core, so a long part is made in pieces side by side, as far as memory allows. */
function pieceCount(pixels: number, frames: number) {
  const cores = Math.max(1, Math.min(android() ? 2 : 6, os.availableParallelism() - (android() ? 2 : 0)));
  const memory = Math.floor((os.freemem() * 0.5) / (pixels * BYTES_PER_PIXEL + 60e6));
  return Math.max(1, Math.min(cores, memory, Math.floor(frames / 8)));
}

let pixelsPerSecond: Promise<number> | undefined;
/** How much one core of this device makes in a second, from a short trial. */
function measureSpeed(): Promise<number> {
  return (pixelsPerSecond ??= (async () => {
    // Two lengths, so that the time FFmpeg takes to start, long on a phone, does not count as work.
    const trial = async (seconds: number) => {
      const started = performance.now();
      await runFfmpeg(["-v", "error", "-f", "lavfi", "-i", `testsrc2=s=320x180:r=30:d=${seconds}`, "-vf", `minterpolate=fps=60:${INTERPOLATE}`, "-f", "null", "-"]);
      return (performance.now() - started) / 1000;
    };
    const short = await trial(0.2);
    const long = await trial(0.8);
    return (320 * 180 * 36) / Math.max(long - short, long / 10);
  })().catch((e) => {
    pixelsPerSecond = undefined;
    throw e;
  }));
}

function check(media: MediaAsset) {
  if (media.kind !== "video" || !media.hasVideo) throw new EditError("UNSUPPORTED_MEDIA", `${media.name} has no video`);
  if (!/\bminterpolate\b/.test(ffmpegFilters())) throw new EditError("UNSUPPORTED_MEDIA", "This FFmpeg cannot make frames in between (it has no minterpolate filter)");
}

const frameCount = (spec: SmoothSpec) => Math.max(1, Math.ceil((spec.toSourceSeconds - spec.fromSourceSeconds) * spec.fps - 1e-6) + 1);

/** About how long a smooth copy takes to make here, and how much space it needs. */
export async function estimateSmooth(media: MediaAsset, spec: SmoothSpec): Promise<{ seconds: number; bytes: number; width: number; height: number; frames: number }> {
  check(media);
  const { width, height } = outputSize(media);
  const frames = frameCount(spec);
  const pixels = width * height;
  const pieces = pieceCount(pixels, frames);
  // Twice the trial: pieces that run together, and real footage, are slower than the test clip.
  const seconds = (2 * pixels * (frames / pieces + 2 * PAD_SECONDS * spec.fps)) / (await measureSpeed());
  return { seconds: Math.max(1, Math.round(seconds)), bytes: Math.round((pixels * frames * BITS_PER_PIXEL) / 8), width, height, frames };
}

/**
 * Write a video-only copy of part of a file with `fps` frames a second, the new ones made from the
 * movement between the old. Its first frame is the source's at `fromSourceSeconds`. Cached by
 * source file, size, date, part and frame rate.
 */
export async function smoothVideo(media: MediaAsset, spec: SmoothSpec, outDir: string, job: JobContext): Promise<{ path: string; cached: boolean }> {
  check(media);
  if (!fs.existsSync(media.path)) throw new EditError("MEDIA_NOT_FOUND", `${media.name} is missing (${media.path})`);
  const { width, height, scaled } = outputSize(media);
  const st = fs.statSync(media.path);
  const key = crypto.createHash("sha1").update(JSON.stringify([media.path, st.size, st.mtimeMs, spec.fromSourceSeconds.toFixed(4), spec.toSourceSeconds.toFixed(4), spec.fps, width])).digest("hex").slice(0, 16);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `smooth-${key}.mp4`);
  if (fs.existsSync(out)) return { path: out, cached: true };
  const frames = frameCount(spec);
  const needed = ((width * height * frames * BITS_PER_PIXEL) / 8) * 3;
  const disk = fs.statfsSync(outDir);
  if (disk.bavail * disk.bsize < needed) throw new EditError("INTERNAL", `There is not enough free space for the smooth copy (about ${Math.ceil(needed / 1e6)} MB)`);

  const pieces = pieceCount(width * height, frames);
  const work = fs.mkdtempSync(path.join(outDir, "part-"));
  // When one piece fails the others have no use.
  const stop = new AbortController();
  const signal = AbortSignal.any([job.signal, stop.signal]);
  const made = new Array<number>(pieces).fill(0);
  const message = "Making frames in between";
  job.progress(0.01, message);
  try {
    const files = Array.from({ length: pieces }, (_, i) => path.join(work, `${i}.mp4`));
    await Promise.all(files.map(async (file, i) => {
      const first = Math.floor((frames * i) / pieces);
      const count = Math.floor((frames * (i + 1)) / pieces) - first;
      const start = spec.fromSourceSeconds + first / spec.fps;
      // Whole frames of padding, so the pieces share one grid.
      const pad = Math.floor(Math.min(PAD_SECONDS, start) * spec.fps + 1e-6);
      const seek = start - pad / spec.fps;
      const read = (pad + count) / spec.fps + PAD_SECONDS;
      const filter = [
        ...(scaled ? [`scale=${width}:${height}`] : [`crop=${width}:${height}:0:0`]),
        // The last frames of a file have nothing after them: the last picture stands in.
        `tpad=stop_mode=clone:stop_duration=${PAD_SECONDS * 2}`,
        `minterpolate=fps=${spec.fps}:${INTERPOLATE}`,
        `fps=fps=${spec.fps}:start_time=0`,
        `trim=start_frame=${pad}:end_frame=${pad + count}`,
        "setpts=PTS-STARTPTS",
      ].join(",");
      await runFfmpeg(["-v", "error", "-stats", "-y", "-ss", seek.toFixed(6), "-t", read.toFixed(6), "-i", media.path, "-vf", filter, "-frames:v", String(count), ...ENCODE, file], {
        signal,
        onLine: (line) => {
          const m = /frame=\s*(\d+)/.exec(line);
          if (!m) return;
          made[i] = Number(m[1]);
          job.progress(0.01 + 0.96 * Math.min(1, made.reduce((a, b) => a + b, 0) / frames), message);
        },
      });
    })).catch((e) => {
      stop.abort();
      throw e;
    });
    const list = path.join(work, "list.txt");
    fs.writeFileSync(list, files.map((_, i) => `file '${i}.mp4'\n`).join(""));
    const joined = path.join(work, "joined.mp4");
    await runFfmpeg(["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", joined], { signal: job.signal });
    fs.renameSync(joined, out);
    return { path: out, cached: false };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
