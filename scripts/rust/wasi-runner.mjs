// Cargo runner for wasm32-wasip1: runs a test (or any program) built for WebAssembly in Node's
// WASI, so the WebAssembly check needs nothing beyond Node. Cargo calls it with the .wasm file
// and the program's arguments:
//   CARGO_TARGET_WASM32_WASIP1_RUNNER="node --no-warnings scripts/rust/wasi-runner.mjs"
import fs from "node:fs";
import path from "node:path";
import { WASI } from "node:wasi";

const [wasmPath, ...args] = process.argv.slice(2);
if (!wasmPath) {
  console.error("usage: wasi-runner.mjs <program.wasm> [args...]");
  process.exit(2);
}
const wasi = new WASI({
  version: "preview1",
  args: [path.basename(wasmPath), ...args],
  env: { RUST_BACKTRACE: process.env.RUST_BACKTRACE ?? "0" },
  // The working directory, so tests that read files relative to it can.
  preopens: { ".": process.cwd() },
  returnOnExit: true,
});
const module = await WebAssembly.compile(fs.readFileSync(wasmPath));
const instance = await WebAssembly.instantiate(module, wasi.getImportObject());
process.exitCode = wasi.start(instance);
