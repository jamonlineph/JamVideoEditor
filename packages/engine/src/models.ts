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
  faces: {
    id: "faces",
    file: "ultraface-RFB-320.onnx",
    url: "https://huggingface.co/onnxmodelzoo/version-RFB-320/resolve/main/version-RFB-320.onnx",
    sha256: "34cd7e60aeff28744c657de7a3dc64e872d506741de66987f3426f2b79f88017",
    bytes: 1270727,
    about: "Ultra-Light-Fast-Generic-Face-Detector-1MB, RFB-320 (MIT), from the ONNX model zoo",
  },
  people: {
    id: "people",
    file: "ssd_mobilenet_v1_12.onnx",
    url: "https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12/resolve/main/ssd_mobilenet_v1_12.onnx",
    sha256: "b8fba5e404077d4048d27fcd1667e85e27e192eb9bf51e696c46a3acd7d21058",
    bytes: 29461455,
    about: "SSD MobileNet v1 object detector trained on COCO (Apache 2.0), from the ONNX model zoo; only its person class is used",
  },
  subjectMask: {
    id: "subjectMask",
    file: "u2netp.onnx",
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
    sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    bytes: 4574861,
    about: "U2-Net small (u2netp) salient object segmentation (Apache 2.0), ONNX export from the rembg project",
  },
  personMask: {
    id: "personMask",
    file: "modnet_quantized.onnx",
    url: "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx",
    sha256: "92e49898c3e05a6d7a944fc67a8cb87c4aad754ffb6ebd949528c7d1105fee3a",
    bytes: 6632188,
    about: "MODNet portrait matting (Apache 2.0), quantized ONNX export from Xenova/modnet",
  },
  whisperEncoder: {
    id: "whisperEncoder",
    file: "whisper-base-encoder_model_quantized.onnx",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/onnx/encoder_model_quantized.onnx",
    sha256: "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46",
    bytes: 23201314,
    about: "OpenAI Whisper base (MIT), quantized ONNX encoder from onnx-community/whisper-base",
  },
  whisperDecoder: {
    id: "whisperDecoder",
    file: "whisper-base-decoder_model_merged_quantized.onnx",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/onnx/decoder_model_merged_quantized.onnx",
    sha256: "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b",
    bytes: 53693315,
    about: "OpenAI Whisper base (MIT), quantized ONNX decoder from onnx-community/whisper-base",
  },
  whisperVocab: {
    id: "whisperVocab",
    file: "whisper-base-vocab.json",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/vocab.json",
    sha256: "50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a",
    bytes: 1036584,
    about: "Whisper's token vocabulary",
  },
  whisperAddedTokens: {
    id: "whisperAddedTokens",
    file: "whisper-base-added_tokens.json",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/added_tokens.json",
    sha256: "9715fd2243b6f06a5858b5e32950d2853f73dd5bc201aafcf76f5082a2d8acd1",
    bytes: 34604,
    about: "Whisper's special tokens (languages, tasks, timestamps)",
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
    // fetch() reports "fetch failed" and keeps the reason (DNS, TLS, refused) in `cause`.
    const cause = (e as { cause?: { message?: string; code?: string } }).cause;
    const why = [(e as Error).message, cause?.code ?? cause?.message].filter(Boolean).join(": ");
    throw new EditError("FILE_NOT_FOUND", `Could not download the ${spec.id} model (${why}). Download ${spec.url} yourself and put it in ${workspaceModels} as ${spec.file}.`, { path: out });
  }
}
