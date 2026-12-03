import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { EditError } from "@jamcut/core";
import type { JobContext } from "./jobs.js";

/** A model file fetched on first use and kept in the workspace's models folder. */
export interface ModelSpec {
  id: string;
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  /** What it is and where it comes from, for people reading settings or errors. */
  about: string;
}

export const MODELS = {
  speaker: {
    id: "speaker",
    file: "wespeaker_en_voxceleb_CAM++.onnx",
    url: "https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/main/wespeaker_en_voxceleb_CAM%2B%2B.onnx",
    sha256: "7acd352a0372de23ce49379b02864833b7f3f501b4ea25248fc977389f08e5fc",
    bytes: 29281636,
    about: "WeSpeaker CAM++ speaker embedding (VoxCeleb, CC BY 4.0), ONNX export from the sherpa-onnx project",
  },
} satisfies Record<string, ModelSpec>;

export type ModelId = keyof typeof MODELS;

/** Folders searched for model files: the workspace's, then JAMCUT_MODEL_DIR (a shared cache). */
export function modelDirs(workspaceModels: string): string[] {
  return [workspaceModels, ...(process.env.JAMCUT_MODEL_DIR ? [process.env.JAMCUT_MODEL_DIR] : [])];
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });
}

const verified = new Set<string>();

/**
 * Path of a model, downloading it into the workspace's models folder the first time (checked
 * against its SHA-256). `url` overrides the download address (tests, mirrors).
 */
export async function ensureModel(workspaceModels: string, spec: ModelSpec, job?: JobContext, opts: { url?: string } = {}): Promise<string> {
  for (const dir of modelDirs(workspaceModels)) {
    const file = path.join(dir, spec.file);
    if (verified.has(file)) return file;
    if (fs.statSync(file, { throwIfNoEntry: false })?.size === spec.bytes && (await sha256(file)) === spec.sha256) {
      verified.add(file);
      return file;
    }
  }
  fs.mkdirSync(workspaceModels, { recursive: true });
  const out = path.join(workspaceModels, spec.file);
  const tmp = `${out}.${process.pid}.part`;
  job?.progress(0, `Downloading ${spec.file} (${Math.round(spec.bytes / 1e6)} MB, first use only)`);
  try {
    const res = await fetch(opts.url ?? spec.url, { signal: job?.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    let got = 0;
    const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream<Uint8Array>);
    body.on("data", (chunk: Buffer) => {
      got += chunk.length;
      job?.progress(Math.min(0.99, got / spec.bytes) * 0.3, `Downloading ${spec.file}: ${Math.round(got / 1e6)} of ${Math.round(spec.bytes / 1e6)} MB`);
    });
    await pipeline(body, fs.createWriteStream(tmp));
    const digest = await sha256(tmp);
    if (digest !== spec.sha256) throw new Error(`checksum mismatch (got ${digest.slice(0, 12)}…)`);
    fs.renameSync(tmp, out);
    verified.add(out);
    return out;
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (job?.signal.aborted) throw new EditError("INTERNAL", "Cancelled");
    throw new EditError("FILE_NOT_FOUND", `Could not download the ${spec.id} model (${(e as Error).message}). Download ${spec.url} yourself and put it in ${workspaceModels} as ${spec.file}.`, { path: out });
  }
}
