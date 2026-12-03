import os from "node:os";

/**
 * onnxruntime's WebAssembly build, shared by the speaker and vision models: it runs wherever Node
 * does (macOS, Windows, Linux, Android) with no native module to ship. In the bundled engine its
 * .wasm and .mjs files sit next to cli.mjs (scripts/bundle-engine.mjs copies them there).
 */
type Ort = typeof import("onnxruntime-web");
export type OrtSession = import("onnxruntime-web").InferenceSession;

let runtime: Promise<Ort> | undefined;
const sessions = new Map<string, Promise<OrtSession>>();

/** Threads for inference: up to 4 (JAMCUT_ORT_THREADS overrides). */
export function ortThreads(): number {
  const env = Number(process.env.JAMCUT_ORT_THREADS);
  if (env >= 1) return Math.floor(env);
  return Math.max(1, Math.min(4, (os.availableParallelism?.() ?? os.cpus().length) - 1));
}

export function ort(): Promise<Ort> {
  runtime ??= import("onnxruntime-web").then((m) => {
    const o = ((m as unknown as { default?: Ort }).default ?? m) as Ort;
    o.env.wasm.numThreads = ortThreads();
    o.env.logLevel = "error";
    if (process.env.JAMCUT_ORT_WASM_DIR) o.env.wasm.wasmPaths = process.env.JAMCUT_ORT_WASM_DIR.replace(/\/?$/, "/");
    return o;
  });
  return runtime;
}

/** One cached inference session per model file. */
export function onnxSession(file: string): Promise<OrtSession> {
  let s = sessions.get(file);
  if (!s) {
    s = ort().then((o) => o.InferenceSession.create(file, { logSeverityLevel: 3 }));
    s.catch(() => sessions.delete(file));
    sessions.set(file, s);
  }
  return s;
}

/** Run a model on one input tensor and return its first (or named) output. */
export async function runModel(file: string, data: Float32Array | Uint8Array, dims: number[], output?: string): Promise<{ data: Float32Array; dims: readonly number[] }> {
  const o = await ort();
  const s = await onnxSession(file);
  const input = data instanceof Uint8Array ? new o.Tensor("uint8", data, dims) : new o.Tensor("float32", data, dims);
  const res = await s.run({ [s.inputNames[0]]: input });
  const t = res[output ?? s.outputNames[0]];
  return { data: t.data as Float32Array, dims: t.dims };
}

/** Run a model and return every output by name. */
export async function runModelAll(file: string, data: Float32Array | Uint8Array, dims: number[]): Promise<Record<string, Float32Array>> {
  const o = await ort();
  const s = await onnxSession(file);
  const input = data instanceof Uint8Array ? new o.Tensor("uint8", data, dims) : new o.Tensor("float32", data, dims);
  const res = await s.run({ [s.inputNames[0]]: input });
  return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.data as Float32Array]));
}
