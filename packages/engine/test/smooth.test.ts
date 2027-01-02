import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MediaAsset } from "@jamcut/core";
import { createFfprobe, estimateSmooth, smoothVideo } from "../src/index.js";
import { tempWorkspace } from "./media.js";

const [W, H] = [320, 180];
const job = (signal = new AbortController().signal) => ({ signal, progress: () => {} });

/** A white square that moves 4 pixels a frame over black. */
async function movingSquare(name: string): Promise<{ media: MediaAsset; dir: string }> {
  const dir = tempWorkspace(name);
  const file = path.join(dir, "square.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${W}x${H}:r=30:d=2`, "-f", "lavfi", "-i", "color=white:s=40x40:r=30:d=2", "-filter_complex", "[0][1]overlay=x='10+120*t':y=70:shortest=1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "10", file]);
  return { media: { id: "med_sq", name: "square.mp4", path: file, importedAt: 0, ...(await createFfprobe()(file)) }, dir: path.join(dir, "out") };
}

/** Where the middle of the square is in every frame. */
function positions(file: string): number[] {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 28 });
  return Array.from({ length: raw.length / (W * H) }, (_, i) => {
    const row = raw.subarray((i * H + 90) * W, (i * H + 91) * W);
    let [sum, n] = [0, 0];
    row.forEach((v, x) => {
      if (v > 128) [sum, n] = [sum + x, n + 1];
    });
    return sum / n;
  });
}

describe("smooth slow motion", () => {
  it("has no repeated frame at a quarter of the speed", async () => {
    const { media, dir } = await movingSquare("smooth");
    const spec = { fromSourceSeconds: 0.5, toSourceSeconds: 1.3, fps: 120 };
    const out = await smoothVideo(media, spec, dir, job());
    const at = positions(out.path);
    expect(at).toHaveLength(97);
    // The source shows the square at 29.5 + 120 t; each new frame is a pixel further.
    expect(Math.abs(at[0] - (29.5 + 120 * 0.5))).toBeLessThan(1);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1], `frame ${i}`).toBeGreaterThan(0.4);
    expect(Math.abs(at.at(-1)! - (29.5 + 120 * 1.3))).toBeLessThan(1.5);
    expect(fs.readdirSync(dir)).toEqual([path.basename(out.path)]);
    expect((await smoothVideo(media, spec, dir, job())).cached).toBe(true);
    const estimate = await estimateSmooth(media, spec);
    expect(estimate).toMatchObject({ width: W, height: H, frames: 97 });
    expect(estimate.seconds).toBeGreaterThan(0);
    expect(estimate.bytes).toBeGreaterThan(1000);
  }, 60_000);

  it("reaches the very end of a file, and stops without leaving files", async () => {
    const { media, dir } = await movingSquare("smooth-end");
    const out = await smoothVideo(media, { fromSourceSeconds: 1.6, toSourceSeconds: 2, fps: 60 }, dir, job());
    expect(positions(out.path)).toHaveLength(25);
    fs.rmSync(out.path);
    const controller = new AbortController();
    const running = smoothVideo(media, { fromSourceSeconds: 0, toSourceSeconds: 2, fps: 240 }, dir, job(controller.signal));
    setTimeout(() => controller.abort(), 300);
    await expect(running).rejects.toThrow();
    expect(fs.readdirSync(dir)).toEqual([]);
  }, 60_000);

  it("keeps phones at 1080p", async () => {
    const { media } = await movingSquare("smooth-phone");
    process.env.JAMCUT_ANDROID = "1";
    try {
      expect(await estimateSmooth({ ...media, width: 3840, height: 2160 }, { fromSourceSeconds: 0, toSourceSeconds: 1, fps: 60 })).toMatchObject({ width: 1920, height: 1080 });
    } finally {
      delete process.env.JAMCUT_ANDROID;
    }
  }, 60_000);
});
