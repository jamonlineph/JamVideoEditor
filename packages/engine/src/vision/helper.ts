import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { EditError } from "@jamcut/core";
import { onnxCutout, onnxMasks, onnxSaliency, onnxSubjects, onnxTrack } from "./onnx.js";

const execFileAsync = promisify(execFile);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Detection {
  box: Box;
  confidence: number;
}

/**
 * Subject detection runs on Apple's Vision framework when the helper is built (macOS), and on
 * small ONNX models everywhere else (downloaded on first use; see vision/onnx.ts).
 */
export function visionAvailable(): boolean {
  return true;
}

/** Which implementation detects subjects here: "apple" (Vision framework) or "onnx". */
export function visionBackend(): "apple" | "onnx" {
  if (process.env.JAMCUT_VISION_BACKEND === "onnx") return "onnx";
  // The helper is built for macOS 14 (Darwin 23) and later.
  if (process.platform === "darwin" && Number(os.release().split(".")[0]) < 23 && !process.env.JAMCUT_VISION) return "onnx";
  try {
    return visionHelperPath() ? "apple" : "onnx";
  } catch {
    return "onnx";
  }
}

/** The compiled Apple Vision helper (built from packages/engine/native/vision.swift). */
export function visionHelperPath(): string {
  if (process.env.JAMCUT_VISION) return process.env.JAMCUT_VISION;
  if (process.platform !== "darwin") throw new EditError("NOT_IMPLEMENTED", "The Apple Vision helper only exists on macOS");
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const candidate of [path.resolve(here, "../../bin/jamcut-vision"), path.resolve(here, "../bin/jamcut-vision")]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new EditError("NOT_IMPLEMENTED", "The Apple Vision helper is not built (run npm run build on macOS with Xcode command line tools)");
}

async function run<T>(command: string, file: string, options: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const args = [command, file, ...Object.entries(options).flatMap(([k, v]) => [`--${k}`, v])];
  const helper = visionHelperPath();
  try {
    const { stdout } = await execFileAsync(helper, args, { maxBuffer: 64 * 1024 * 1024, signal });
    return JSON.parse(stdout) as T;
  } catch (e) {
    if (signal?.aborted) throw new EditError("INTERNAL", "Cancelled");
    const stderr = (e as { stderr?: string }).stderr ?? "";
    const message = /"error":"([^"]+)"/.exec(stderr)?.[1] ?? (e as Error).message.split("\n")[0];
    throw new EditError("INTERNAL", `Vision: ${message}`);
  }
}

const times = (t: number[]) => t.map((x) => x.toFixed(4)).join(",");

export function visionSubjects(file: string, t: number[], signal?: AbortSignal) {
  if (visionBackend() === "onnx") return onnxSubjects(file, t, signal);
  return run<{ frames: { time: number; faces?: Detection[]; people?: Detection[]; error?: string }[] }>("subjects", file, { times: times(t) }, signal);
}

export function visionSaliency(file: string, t: number[], signal?: AbortSignal) {
  if (visionBackend() === "onnx") return onnxSaliency(file, t, signal);
  return run<{ frames: { time: number; objects?: Detection[]; error?: string }[] }>("saliency", file, { times: times(t) }, signal);
}

export function visionTrack(file: string, start: Box, t: number[], signal?: AbortSignal) {
  if (visionBackend() === "onnx") return onnxTrack(file, start, t, signal);
  return run<{ frames: { time: number; box?: Box; confidence?: number; error?: string }[]; lost: boolean }>("track", file, { box: [start.x, start.y, start.w, start.h].join(","), times: times(t) }, signal);
}

export function visionCutout(file: string, time: number, out: string, opts: { kind?: "person" | "subject"; point?: [number, number] } = {}) {
  if (visionBackend() === "onnx") return onnxCutout(file, time, out, opts);
  return run<{ path: string; width: number; height: number; box?: Box; instances: number }>("cutout", file, {
    time: time.toFixed(4),
    out,
    kind: opts.kind ?? "subject",
    ...(opts.point ? { point: opts.point.join(",") } : {}),
  });
}

/** Stream 8-bit subject masks (width*height bytes per time) into a sink. */
export function visionMasks(file: string, t: number[], width: number, height: number, kind: "person" | "subject", onMask: (mask: Buffer, index: number) => void, signal?: AbortSignal): Promise<void> {
  if (visionBackend() === "onnx") return onnxMasks(file, t, width, height, kind, onMask, signal);
  return new Promise((resolve, reject) => {
    const child = spawn(visionHelperPath(), ["masks", file, "--times", times(t), "--width", String(width), "--height", String(height), "--kind", kind], { stdio: ["ignore", "pipe", "pipe"] });
    const size = width * height;
    let pending: Buffer = Buffer.alloc(0);
    let index = 0;
    let stderr = "";
    const abort = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      pending = pending.length ? Buffer.concat([pending, d]) : Buffer.from(d);
      while (pending.length >= size) {
        onMask(pending.subarray(0, size), index++);
        pending = pending.subarray(size);
      }
    });
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    child.on("error", reject);
    child.on("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(new EditError("INTERNAL", "Cancelled"));
      if (code !== 0) return reject(new EditError("INTERNAL", `Vision masks failed: ${/"error":"([^"]+)"/.exec(stderr)?.[1] ?? stderr.trim()}`));
      resolve();
    });
  });
}
