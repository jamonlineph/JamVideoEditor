import fs from "node:fs";
import path from "node:path";

/** One recorded tool call and the normalized project state after it. */
export interface ParityStep {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  result?: unknown;
  error?: { code: string; message: string };
  project?: unknown;
}

export interface ParityRecording {
  name: string;
  schemaVersion: number;
  recordedAt: string;
  steps: ParityStep[];
}

/**
 * Normalize dynamic fields (ids, absolute timestamps) so recordings stay deterministic across
 * runs and can be compared cleanly between TypeScript and Rust engines.
 */
export function normalizeForParity(value: unknown, idMap = new Map<string, string>()): unknown {
  if (typeof value === "string") {
    if (/^(prj|trk|el|med|fld|bm|mk|tr|seq|mc|rev|job)_[a-zA-Z0-9_-]+$/.test(value)) {
      if (!idMap.has(value)) {
        const prefix = value.slice(0, value.indexOf("_"));
        idMap.set(value, `${prefix}_${idMap.size + 1}`);
      }
      return idMap.get(value)!;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => normalizeForParity(v, idMap));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "createdAt" || k === "updatedAt" || k === "importedAt" || k === "openedAt") {
        out[k] = 0;
        continue;
      }
      const key = typeof k === "string" && /^(prj|trk|el|med|fld|bm|mk|tr|seq|mc|rev|job)_[a-zA-Z0-9_-]+$/.test(k)
        ? (normalizeForParity(k, idMap) as string)
        : k;
      out[key] = normalizeForParity(v, idMap);
    }
    return out;
  }
  return value;
}

/** Opt-in recorder that captures tool calls + resulting project JSON for Rust parity replay (R0.6). */
export class ParityRecorder {
  private readonly steps: ParityStep[] = [];
  private readonly idMap = new Map<string, string>();

  constructor(
    readonly name: string,
    readonly schemaVersion: number,
  ) {}

  record(step: { tool: string; args: Record<string, unknown>; ok: boolean; result?: unknown; error?: { code: string; message: string }; project?: unknown }) {
    this.steps.push({
      tool: step.tool,
      args: normalizeForParity(step.args, this.idMap) as Record<string, unknown>,
      ok: step.ok,
      ...(step.result !== undefined ? { result: normalizeForParity(step.result, this.idMap) } : {}),
      ...(step.error ? { error: step.error } : {}),
      ...(step.project !== undefined ? { project: normalizeForParity(step.project, this.idMap) } : {}),
    });
  }

  toJSON(): ParityRecording {
    return {
      name: this.name,
      schemaVersion: this.schemaVersion,
      recordedAt: "deterministic",
      steps: this.steps,
    };
  }

  writeTo(filePath: string) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(this.toJSON(), null, 2) + "\n");
  }
}
