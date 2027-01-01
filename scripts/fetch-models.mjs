// Downloads the on-device models (captions, cutouts, speakers) into build/models, checked against their
// SHA-256, so they can be bundled in the apps. The apps never download anything themselves.
//
//   node scripts/fetch-models.mjs
//
// `npm run dist` and the Android build run this. Files that are already there are kept.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function sha256(file) {
  const h = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

/** One model into `dir`; returns its path. */
export async function fetchModel(dir, spec, { tries = 3 } = {}) {
  const out = path.join(dir, spec.file);
  if (fs.statSync(out, { throwIfNoEntry: false })?.size === spec.bytes && (await sha256(out)) === spec.sha256) return out;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${out}.${process.pid}.part`;
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(spec.url);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      const digest = await sha256(tmp);
      if (digest !== spec.sha256) throw new Error(`checksum mismatch (got ${digest.slice(0, 12)}…)`);
      fs.renameSync(tmp, out);
      return out;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      if (n >= tries) throw new Error(`Could not download ${spec.file} from ${spec.url}: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`);
      await new Promise((r) => setTimeout(r, 2000 * n));
    }
  }
}

/** The model list, from the engine's TypeScript source so there is one copy of it. */
async function modelList() {
  const { transform } = await import("esbuild");
  const source = fs.readFileSync(path.join(root, "packages", "engine", "src", "modelList.ts"), "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  return Object.values((await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).MODELS);
}

/** Every model and the licence file into build/models. */
export async function fetchModels() {
  const dir = path.join(root, "build", "models");
  const specs = await modelList();
  const results = await Promise.allSettled(specs.map((spec) => fetchModel(dir, spec)));
  const failed = results.filter((r) => r.status === "rejected").map((r) => r.reason.message);
  if (failed.length) throw new Error(failed.join("\n"));
  fs.copyFileSync(path.join(root, "packages", "engine", "models", "LICENSES.txt"), path.join(dir, "LICENSES.txt"));
  console.log(`models  -> build/models (${specs.length} files, ${Math.round(specs.reduce((n, s) => n + s.bytes, 0) / 1e6)} MB)`);
  return { dir, specs };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await fetchModels();
