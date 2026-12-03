import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EditError, type MediaAsset } from "@jamcut/core";
import { ffmpegPath, runFfmpeg } from "../ffmpeg.js";
import type { JobContext } from "../jobs.js";

export type StabilizeMethod = "vidstab" | "deshake";

let filters: string | undefined;
/** Which stabilizer this FFmpeg has: two-pass vid.stab when built in, else the single-pass deshake filter. */
export function stabilizeMethod(): StabilizeMethod {
  if (process.env.JAMCUT_STABILIZE === "deshake") return "deshake";
  if (filters === undefined) {
    try {
      filters = execFileSync(ffmpegPath(), ["-hide_banner", "-filters"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      filters = "";
    }
  }
  return /\bvidstabdetect\b/.test(filters) && /\bvidstabtransform\b/.test(filters) ? "vidstab" : "deshake";
}

/** A path inside a filter option: forward slashes, with `\`, `:`, `'` and `,` escaped. */
function filterPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/([:',\\[\]])/g, "\\\\$1");
}

/** Strength 0..100 to filter settings. */
export function stabilizeSettings(strength: number) {
  const s = Math.max(0, Math.min(100, strength));
  return {
    /** vidstabdetect: how shaky the footage is (1..10). */
    shakiness: Math.max(1, Math.min(10, Math.round(s / 10))),
    /** vidstabtransform: frames each way used to smooth the camera path. */
    smoothing: Math.round(4 + s * 0.4),
    /** deshake: search range in pixels (FFmpeg needs a multiple of 16, up to 64). */
    range: 16 * Math.max(1, Math.min(4, Math.round(1 + s * 0.03))),
  };
}

const parseTime = (line: string) => {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined;
};

/**
 * Write a stabilized, video-only copy of a whole media file (same frames and timestamps, so a clip
 * can switch to it without retiming). Cached by source file, size, date and strength.
 */
export async function stabilizeVideo(media: MediaAsset, strength: number, outDir: string, job: JobContext): Promise<{ path: string; method: StabilizeMethod; cached: boolean }> {
  if (media.kind !== "video" || !media.hasVideo) throw new EditError("UNSUPPORTED_MEDIA", `${media.name} has no video to stabilize`);
  if (!fs.existsSync(media.path)) throw new EditError("MEDIA_NOT_FOUND", `${media.name} is missing (${media.path})`);
  const method = stabilizeMethod();
  const st = fs.statSync(media.path);
  const key = crypto.createHash("sha1").update(JSON.stringify([media.path, st.size, st.mtimeMs, Math.round(strength), method])).digest("hex").slice(0, 16);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `stabilized-${key}.mp4`);
  if (fs.existsSync(out)) return { path: out, method, cached: true };

  const duration = media.durationSourceSeconds ?? 0;
  const settings = stabilizeSettings(strength);
  const progress = (from: number, span: number, message: string) => (line: string) => {
    const t = parseTime(line);
    if (t !== undefined && duration > 0) job.progress(from + span * Math.min(1, t / duration), message);
  };
  const encode = ["-an", "-sn", "-dn", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-fps_mode", "passthrough", "-movflags", "+faststart"];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "jamcut-stabilize-"));
  const part = `${out}.part.mp4`;
  try {
    if (method === "vidstab") {
      const trf = path.join(work, "motion.trf");
      job.progress(0.01, "Analyzing camera shake");
      await runFfmpeg(["-v", "error", "-stats", "-i", media.path, "-an", "-vf", `vidstabdetect=shakiness=${settings.shakiness}:accuracy=15:result=${filterPath(trf)}`, "-f", "null", "-"], { signal: job.signal, onLine: progress(0, 0.45, "Analyzing camera shake") });
      job.progress(0.45, "Smoothing the camera path");
      await runFfmpeg(["-v", "error", "-stats", "-y", "-i", media.path, "-vf", `vidstabtransform=input=${filterPath(trf)}:smoothing=${settings.smoothing}:optzoom=1:interpol=bicubic,unsharp=5:5:0.5:3:3:0.25`, ...encode, part], { signal: job.signal, onLine: progress(0.45, 0.55, "Smoothing the camera path") });
    } else {
      job.progress(0.01, "Stabilizing");
      // deshake fills uncovered edges by mirroring; a slight zoom hides them.
      const zoom = 1 + settings.range / 600;
      await runFfmpeg(["-v", "error", "-stats", "-y", "-i", media.path, "-vf", `deshake=rx=${settings.range}:ry=${settings.range}:edge=mirror,scale=trunc(iw*${zoom.toFixed(4)}/2)*2:trunc(ih*${zoom.toFixed(4)}/2)*2,crop=trunc(iw/${zoom.toFixed(4)}/2)*2:trunc(ih/${zoom.toFixed(4)}/2)*2`, ...encode, part], { signal: job.signal, onLine: progress(0, 1, "Stabilizing") });
    }
    fs.renameSync(part, out);
    return { path: out, method, cached: false };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(part, { force: true });
  }
}
