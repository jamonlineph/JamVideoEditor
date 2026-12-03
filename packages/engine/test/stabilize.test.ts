import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFfprobe, stabilizeMethod, stabilizeVideo } from "../src/index.js";

const probeMedia = createFfprobe();
import { tempWorkspace, testMedia } from "./media.js";

const job = { signal: new AbortController().signal, progress: () => {} };

/** Mean frame-to-frame difference (0..255) over the middle of a clip: lower is steadier. */
function jitter(file: string): number {
  const out = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "crop=iw*0.6:ih*0.6,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"], { encoding: "utf8" });
  const values = [...out.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  return values.reduce((a, b) => a + b, 0) / values.length;
}

const frames = (file: string) => Number(execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file], { encoding: "utf8" }).trim());

async function run(method: "vidstab" | "deshake") {
  const file = testMedia().shaky;
  const media = { id: "med_shaky", name: "shaky.mp4", path: file, importedAt: 0, ...(await probeMedia(file)) };
  const dir = path.join(tempWorkspace(`stab-${method}`), "stabilized");
  const out = await stabilizeVideo(media, 70, dir, job);
  return { file, media, dir, out };
}

describe("stabilization", () => {
  const env = process.env.JAMCUT_STABILIZE;
  afterEach(() => {
    if (env === undefined) delete process.env.JAMCUT_STABILIZE;
    else process.env.JAMCUT_STABILIZE = env;
  });

  it.runIf(stabilizeMethod() === "vidstab")("steadies shaky footage with vid.stab, keeping every frame", async () => {
    const { file, media, dir, out } = await run("vidstab");
    expect(out.method).toBe("vidstab");
    expect(jitter(out.path)).toBeLessThan(jitter(file) * 0.75);
    expect(frames(out.path)).toBe(frames(file));
    const info = await probeMedia(out.path);
    expect(info.hasAudio).toBe(false);
    expect(info.durationSourceSeconds).toBeCloseTo(media.durationSourceSeconds!, 1);
    // Cached on the second run.
    expect((await stabilizeVideo(media, 70, dir, job)).cached).toBe(true);
    expect(fs.readdirSync(dir).filter((f) => f.includes(".part"))).toEqual([]);
  }, 120_000);

  it("falls back to deshake", async () => {
    process.env.JAMCUT_STABILIZE = "deshake";
    const { file, out } = await run("deshake");
    expect(out.method).toBe("deshake");
    expect(jitter(out.path)).toBeLessThan(jitter(file));
    expect(frames(out.path)).toBe(frames(file));
  }, 120_000);
});
