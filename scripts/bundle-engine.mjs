// The engine (HTTP + MCP server, CLI) as one ES module, for the packaged desktop apps and the Android
// app. CommonJS dependencies inside it still call require(), so the bundle gets a real one.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function bundleEngine(outfile) {
  await build({
    entryPoints: [path.join(root, "packages/mcp/src/cli.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    conditions: ["@jamcut/source"],
    external: ["electron", "bufferutil", "utf-8-validate"],
    banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
    logLevel: "warning",
  });
  // onnxruntime (speaker diarization) loads its WebAssembly build from next to the module that
  // imports it, which in the bundle is the bundle itself.
  const ort = path.dirname(fileURLToPath(import.meta.resolve("onnxruntime-web")));
  for (const f of ORT_FILES) fs.copyFileSync(path.join(ort, f), path.join(path.dirname(outfile), f));
}

/** The onnxruntime-web files the Node build needs at run time (CPU, single file pair). */
export const ORT_FILES = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];
