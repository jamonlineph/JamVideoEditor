import type { Marker, Project } from "../schema.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { compositionDuration } from "../timeline/query.js";
import type { EditContext } from "./context.js";

export const MARKER_COLORS = ["#ff7a8c", "#ffb547", "#5fd39a", "#6aa8ff", "#c38bff"] as const;
/** YouTube needs chapters of at least this length. */
export const MIN_CHAPTER_SECONDS = 10;

function sortMarkers(project: Project) {
  project.markers.sort((a, b) => a.timeSeconds - b.timeSeconds);
}

function requireMarker(project: Project, id: string): Marker {
  const m = project.markers.find((x) => x.id === id);
  if (!m) throw new EditError("INVALID_ARGUMENT", `No marker ${id}`, { markerId: id });
  return m;
}

/** Add a marker. A marker already at that time is updated instead of duplicated. */
export function addMarker(ctx: EditContext, opts: { timeSeconds: number; name?: string; kind?: Marker["kind"]; color?: string }): Marker {
  const project = ctx.draft;
  const time = cleanTime(Math.max(0, opts.timeSeconds));
  const existing = project.markers.find((m) => Math.abs(m.timeSeconds - time) <= EPS);
  if (existing) {
    if (opts.name !== undefined) existing.name = opts.name.trim().slice(0, 100);
    if (opts.kind) existing.kind = opts.kind;
    if (opts.color) existing.color = opts.color;
    return existing;
  }
  const kind = opts.kind ?? "note";
  const count = project.markers.filter((m) => m.kind === kind).length;
  const marker: Marker = {
    id: ctx.ids("mk"),
    timeSeconds: time,
    name: (opts.name?.trim() || (kind === "chapter" ? `Chapter ${count + 1}` : `Marker ${count + 1}`)).slice(0, 100),
    kind,
    ...(opts.color ? { color: opts.color } : {}),
  };
  project.markers.push(marker);
  sortMarkers(project);
  return marker;
}

export function updateMarker(ctx: EditContext, id: string, patch: { timeSeconds?: number; name?: string; kind?: Marker["kind"]; color?: string | null }): Marker {
  const project = ctx.draft;
  const m = requireMarker(project, id);
  if (patch.timeSeconds !== undefined) m.timeSeconds = cleanTime(Math.max(0, patch.timeSeconds));
  if (patch.name !== undefined) m.name = patch.name.trim().slice(0, 100) || m.name;
  if (patch.kind) m.kind = patch.kind;
  if (patch.color === null) delete m.color;
  else if (patch.color) m.color = patch.color;
  sortMarkers(project);
  return m;
}

export function removeMarker(ctx: EditContext, id: string) {
  const project = ctx.draft;
  requireMarker(project, id);
  project.markers = project.markers.filter((m) => m.id !== id);
}

/** 0:00, 1:05, 1:02:03 — the timestamp style YouTube reads in descriptions. */
export function chapterTimestamp(seconds: number): string {
  const s = Math.floor(seconds + 1e-6);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * YouTube chapter text from chapter markers ("0:00 Intro" per line), with warnings for the rules
 * YouTube enforces: the first chapter at 0:00, at least three chapters, each at least 10 s long.
 */
export function chapterText(project: Project): { text: string; chapters: { timeSeconds: number; name: string }[]; warnings: string[] } {
  const chapters = project.markers.filter((m) => m.kind === "chapter").map((m) => ({ timeSeconds: m.timeSeconds, name: m.name }));
  const warnings: string[] = [];
  const end = compositionDuration(project);
  if (chapters.length === 0) return { text: "", chapters, warnings: ["There are no chapter markers. Add a marker and set its type to Chapter."] };
  if (chapters[0].timeSeconds >= 1) warnings.push(`The first chapter starts at ${chapterTimestamp(chapters[0].timeSeconds)}; YouTube needs one at 0:00.`);
  if (chapters.length < 3) warnings.push(`YouTube needs at least 3 chapters; there ${chapters.length === 1 ? "is 1" : `are ${chapters.length}`}.`);
  chapters.forEach((c, i) => {
    const next = i + 1 < chapters.length ? chapters[i + 1].timeSeconds : end;
    if (next - c.timeSeconds < MIN_CHAPTER_SECONDS) warnings.push(`"${c.name}" is ${Math.max(0, next - c.timeSeconds).toFixed(1)} s long; YouTube chapters must be at least ${MIN_CHAPTER_SECONDS} s.`);
  });
  const text = chapters.map((c) => `${chapterTimestamp(c.timeSeconds)} ${c.name}`).join("\n");
  return { text, chapters, warnings };
}
