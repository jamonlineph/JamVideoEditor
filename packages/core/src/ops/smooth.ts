import { EditError } from "../errors.js";
import type { Element, MediaAsset, Project, VideoElement } from "../schema.js";
import { rateAt } from "../speed.js";
import { assertUnlocked } from "../timeline/query.js";
import { exactFps } from "../units.js";
import type { EditContext } from "./context.js";
import { pictureMediaId } from "./stabilize.js";

/** More frames than this a second cost a lot and add little. */
export const MAX_SMOOTH_FPS = 240;
const SLOW = 0.999;

export interface SmoothCopy {
  mediaId: string;
  /** The part of the source the copy holds. */
  fromSourceSeconds: number;
  toSourceSeconds: number;
  fps: number;
}

/** Whether a clip is slowed down where it shows this moment of its source. */
export function slowedAt(el: VideoElement, sourceSeconds: number): boolean {
  if (el.speed.mode === "constant") return el.speed.rate < SLOW;
  const along = (sourceSeconds - el.sourceInSourceSeconds) / el.sourceDurationSourceSeconds;
  return rateAt(el.speed.points, Math.min(1, Math.max(0, el.reversed ? 1 - along : along))) < SLOW;
}

/** The part of its source a clip shows slowed down, and how many frames a second that needs. Null when nothing is slow. */
export function smoothNeeds(project: Project, el: VideoElement): { fromSourceSeconds: number; toSourceSeconds: number; fps: number; slowestRate: number } | null {
  let [first, last, slowestRate] = [0, 1, 1];
  if (el.speed.mode === "constant") slowestRate = el.speed.rate;
  else {
    const { points } = el.speed;
    slowestRate = Math.min(...points.map((p) => p.rate));
    const steps = 400;
    const slow = Array.from({ length: steps + 1 }, (_, i) => i).filter((i) => rateAt(points, i / steps) < SLOW);
    if (slow.length) [first, last] = [Math.max(0, slow[0] - 1) / steps, Math.min(steps, slow.at(-1)! + 1) / steps];
  }
  if (slowestRate >= SLOW) return null;
  if (el.reversed) [first, last] = [1 - last, 1 - first];
  const at = (p: number) => el.sourceInSourceSeconds + p * el.sourceDurationSourceSeconds;
  return { fromSourceSeconds: at(first), toSourceSeconds: at(last), fps: Math.min(MAX_SMOOTH_FPS, Math.ceil(exactFps(project.canvas.fps) / slowestRate - 1e-6)), slowestRate };
}

/** What is wrong with making a smooth copy of this clip, or null. */
export function smoothProblem(el: VideoElement, needs: ReturnType<typeof smoothNeeds>, media: MediaAsset | undefined): string | null {
  if (!needs) return "This clip is not slowed down. Set a speed below 1×, or a speed curve with a slow part, first";
  if (media?.fps && media.fps >= needs.fps - 0.5) return `This clip already has enough frames for its speed (${Math.round(media.fps)} a second)`;
  return null;
}

/** Whether the smooth copy of a clip still fits its speed and trim. */
export function smoothFits(project: Project, el: VideoElement): boolean {
  const needs = smoothNeeds(project, el);
  return !el.smooth || !needs || (el.smooth.fps >= needs.fps - 0.5 && el.smooth.fromSourceSeconds <= needs.fromSourceSeconds + 0.02 && el.smooth.toSourceSeconds >= needs.toSourceSeconds - 0.02);
}

/** Draw the slow parts of a clip from a copy with frames in between (made by the engine), or from its own frames with `undefined`. */
export function setSmooth(ctx: EditContext, el: Element, value: SmoothCopy | undefined) {
  if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `Smooth slow motion needs a video clip; ${el.id} is ${el.type}`);
  assertUnlocked(ctx.draft, el);
  if (value) {
    if (ctx.draft.media[value.mediaId]?.kind !== "video") throw new EditError("MEDIA_NOT_FOUND", `No video with id "${value.mediaId}"`);
    el.smooth = value;
  } else delete el.smooth;
  ctx.touch(el.id);
}

/** Where to read a clip's picture from for these moments of its source: its smooth copy only when that has them all. */
export function pictureSource(el: VideoElement, sourceSeconds: number, others: readonly number[] = []): { mediaId: string; offsetSeconds: number } {
  const { smooth } = el;
  const inside = (s: number) => s >= smooth!.fromSourceSeconds - 1e-6 && s <= smooth!.toSourceSeconds + 1e-6;
  if (smooth && slowedAt(el, sourceSeconds) && [sourceSeconds, ...others].every(inside)) return { mediaId: smooth.mediaId, offsetSeconds: smooth.fromSourceSeconds };
  return { mediaId: pictureMediaId(el), offsetSeconds: 0 };
}
