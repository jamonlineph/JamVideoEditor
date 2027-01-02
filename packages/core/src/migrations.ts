import type { Project } from "./schema.js";
import { ProjectSchema, SCHEMA_VERSION } from "./schema.js";
import { DEFAULT_EXPORT, DEFAULT_RIPPLE } from "./defaults.js";
import { EditError } from "./errors.js";

type Raw = Record<string, unknown>;

/** Each migration upgrades a document from version N to N + 1. */
const MIGRATIONS: Record<number, (doc: Raw) => Raw> = {
  // v0: pre-release documents without schemaVersion and without the later optional groups.
  0: (doc) => ({
    ...doc,
    schemaVersion: 1,
    mediaFolders: doc.mediaFolders ?? [],
    transitions: doc.transitions ?? [],
    beatMarkers: doc.beatMarkers ?? [],
    beatDensity: doc.beatDensity ?? "off",
    rippleSettings: { ...DEFAULT_RIPPLE, ...((doc.rippleSettings as object) ?? {}) },
    teleprompter: doc.teleprompter ?? { text: "", fontSize: 48, scrollSpeed: 140 },
    exportSettings: { ...DEFAULT_EXPORT, ...((doc.exportSettings as object) ?? {}) },
    brief: doc.brief ?? "",
  }),
  // v2: named markers and chapters.
  1: (doc) => ({ ...doc, schemaVersion: 2, markers: doc.markers ?? [] }),
  // v3: export formats (GIF, WebM, audio only, still).
  2: (doc) => ({ ...doc, schemaVersion: 3, exportSettings: { format: "video", audioFormat: "mp3", ...((doc.exportSettings as object) ?? {}) } }),
  // v4: effects may have a timing. It is optional, so older effects keep acting on the whole clip.
  3: (doc) => ({ ...doc, schemaVersion: 4 }),
  // v5: optional settings for transitions and richer text styles. Nothing changes without them.
  4: (doc) => ({ ...doc, schemaVersion: 5 }),
  // v6: optional settings for text animations, word times on titles, and more text looks.
  5: (doc) => ({ ...doc, schemaVersion: 6 }),
  // v7: more text looks (stars, bevel, drawings at the corners). Nothing changes without them.
  6: (doc) => ({ ...doc, schemaVersion: 7 }),
  // v8: effects on every second beat, and how many words and lines a caption shows. All optional.
  7: (doc) => ({ ...doc, schemaVersion: 8 }),
  // v9: groups, locked clips and smooth slow motion (all optional), and a switch of its own for
  // sound that follows a clip, which one switch used to decide for everything.
  8: (doc) => {
    const ripple = doc.rippleSettings as Raw | undefined;
    return { ...doc, ...(ripple && { rippleSettings: { ...ripple, linkAudioEnabled: ripple.linkAudioEnabled ?? ripple.tier1RippleEnabled ?? true } }), schemaVersion: 9 };
  },
  // v10: the 5:4 canvas and the 2K resolution. Nothing changes in older projects.
  9: (doc) => ({ ...doc, schemaVersion: 10 }),
};

/** Upgrade any stored document to the current schema and validate it. */
export function migrateProject(raw: unknown): Project {
  if (!raw || typeof raw !== "object") throw new EditError("INVALID_ARGUMENT", "Project document must be an object");
  let doc = raw as Raw;
  let version = typeof doc.schemaVersion === "number" ? doc.schemaVersion : 0;
  if (version > SCHEMA_VERSION) {
    throw new EditError("INVALID_ARGUMENT", `Project schema v${version} is newer than this app supports (v${SCHEMA_VERSION})`);
  }
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new EditError("INTERNAL", `No migration from schema v${version}`);
    doc = step(doc);
    version++;
  }
  const parsed = ProjectSchema.safeParse(doc);
  if (!parsed.success) {
    throw new EditError("INVALID_ARGUMENT", "Project document failed validation", {
      issues: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }
  return parsed.data;
}
