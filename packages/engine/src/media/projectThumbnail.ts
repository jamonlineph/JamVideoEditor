import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mainTrack, type Project } from "@jamcut/core";
import { runFfmpeg } from "../ffmpeg.js";
import { sdrStillFilters } from "./hdr.js";

/** Width of the Home screen's project thumbnails (height follows the picture). */
export const THUMBNAIL_WIDTH = 480;

export interface ThumbnailSource {
  path: string;
  kind: "video" | "image";
  colorTransfer?: string;
  hdrPeakNits?: number;
  /** Source time to grab, seconds (video only). */
  atSourceSeconds: number;
}

/** The picture that represents a project: a frame from the first clip on the main track. */
export function thumbnailSource(project: Project): ThumbnailSource | null {
  for (const id of mainTrack(project).elementIds) {
    const el = project.elements[id];
    if (!el || (el.type !== "video" && el.type !== "image")) continue;
    const media = project.media[el.mediaId];
    if (!media?.path) continue;
    if (el.type === "image") return { path: media.path, kind: "image", atSourceSeconds: 0 };
    // A moment in, so the frame is not a fade-in from black.
    const at = el.sourceInSourceSeconds + Math.min(1, el.sourceDurationSourceSeconds * 0.25);
    return { path: media.path, kind: "video", atSourceSeconds: Math.round(at * 100) / 100, ...(media.colorTransfer ? { colorTransfer: media.colorTransfer } : {}), ...(media.hdrPeakNits ? { hdrPeakNits: media.hdrPeakNits } : {}) };
  }
  return null;
}

/**
 * Writes `thumbnail-<hash>.jpg` in the project folder and returns its path, or null when the
 * project has nothing to show. The name changes with the picture, so viewers never show a stale
 * cached copy; older thumbnails are removed. Returns the existing file when nothing changed.
 */
export async function writeProjectThumbnail(project: Project, dir: string): Promise<string | null> {
  const src = thumbnailSource(project);
  if (!src) return null;
  const hash = createHash("sha1").update(JSON.stringify([src, THUMBNAIL_WIDTH])).digest("hex").slice(0, 12);
  const out = path.join(dir, `thumbnail-${hash}.jpg`);
  if (fs.existsSync(out)) return out;
  const tmp = `${out}.tmp.jpg`;
  const input = src.kind === "video" ? ["-ss", String(src.atSourceSeconds), "-i", src.path] : ["-i", src.path];
  await runFfmpeg(["-y", ...input, "-frames:v", "1", "-vf", `${sdrStillFilters(src)}scale=${THUMBNAIL_WIDTH}:-2`, "-q:v", "4", tmp]);
  fs.renameSync(tmp, out);
  for (const f of fs.readdirSync(dir)) {
    if (/^thumbnail-[0-9a-f]+\.jpg$/.test(f) && path.join(dir, f) !== out) fs.rmSync(path.join(dir, f), { force: true });
  }
  return out;
}
