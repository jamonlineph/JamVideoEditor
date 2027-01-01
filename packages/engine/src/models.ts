import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EditError } from "@jamcut/core";
import type { ModelSpec } from "./modelList.js";

export { MODELS, type ModelId, type ModelSpec } from "./modelList.js";

/**
 * Folders searched for model files: the workspace's, JAMCUT_MODEL_DIR (set by the Android app), the
 * ones in the installed app (resources/models, two folders up from app/engine/cli.mjs), then
 * build/models in a source checkout.
 */
export function modelDirs(workspaceModels: string): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    workspaceModels,
    ...(process.env.JAMCUT_MODEL_DIR ? [process.env.JAMCUT_MODEL_DIR] : []),
    path.resolve(here, "..", "..", "models"),
    path.resolve(here, "..", "..", "..", "build", "models"),
  ];
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });
}

const verified = new Set<string>();

/** Path of a model that came with the app, checked against its SHA-256 once per run. Never downloads. */
export async function findModel(workspaceModels: string, spec: ModelSpec): Promise<string> {
  let damaged: string | undefined;
  for (const dir of modelDirs(workspaceModels)) {
    const file = path.join(dir, spec.file);
    if (verified.has(file)) return file;
    const size = fs.statSync(file, { throwIfNoEntry: false })?.size;
    if (size === undefined) continue;
    if (size === spec.bytes && (await sha256(file)) === spec.sha256) {
      verified.add(file);
      return file;
    }
    damaged ??= file;
  }
  const what = damaged ? `The ${spec.id} model at ${damaged} is damaged or the wrong version.` : `The ${spec.id} model (${spec.file}) is missing.`;
  throw new EditError(
    "FILE_NOT_FOUND",
    `${what} It comes with the installed app: reinstalling JamCut Studio restores it. In a source checkout, run "node scripts/fetch-models.mjs". Or download ${spec.url} on any computer and put it in ${workspaceModels} as ${spec.file}.`,
    { path: path.join(workspaceModels, spec.file) },
  );
}
