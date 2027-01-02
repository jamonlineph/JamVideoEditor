import type { ImageElement, MediaAsset, VideoElement } from "../schema.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { assertUnlocked, isOnMain, mainTrack } from "../timeline/query.js";
import { sourceTimeAt } from "../render/timeMap.js";
import type { EditContext } from "./context.js";
import { buildMediaElement, plainClone } from "./elements.js";
import { insertIntoMain } from "./arrange.js";
import { splitElement } from "./edit.js";

export const DEFAULT_FREEZE_SECONDS = 2;

/** Source timestamp a freeze frame at `atTime` should hold (the frame shown at that instant). */
export function freezeSourceTime(project: Parameters<typeof sourceTimeAt>[0], el: VideoElement, atTime: number): number {
  if (atTime < el.start - EPS || atTime > el.start + el.duration + EPS) throw new EditError("INVALID_RANGE", `${atTime.toFixed(2)}s is outside ${el.name ?? el.id}`);
  // At the very end, hold the last frame shown rather than the one after it.
  const t = Math.min(atTime, el.start + el.duration - 1 / 120);
  return sourceTimeAt(project, el, Math.max(el.start, t));
}

/**
 * Hold a main-track video's frame at `atTime` for `durationSeconds`: the clip is split there and a
 * still image of that frame (already imported as `still`) is inserted between the halves, keeping
 * the clip's static look (transform, crop, flip, color, effects, mask, blend).
 */
export function freezeFrame(ctx: EditContext, el: VideoElement, atTime: number, still: MediaAsset, durationSeconds = DEFAULT_FREEZE_SECONDS): ImageElement {
  const project = ctx.draft;
  if (!isOnMain(project, el)) throw new EditError("INVALID_ARGUMENT", "Freeze frame works on main-track clips");
  assertUnlocked(project, el);
  if (still.kind !== "image") throw new EditError("UNSUPPORTED_MEDIA", "The freeze frame must be an image");
  const at = cleanTime(Math.min(Math.max(atTime, el.start), el.start + el.duration));
  const ids = mainTrack(project).elementIds;
  let index: number;
  if (at - el.start <= EPS) index = ids.indexOf(el.id);
  else if (el.start + el.duration - at <= EPS) index = ids.indexOf(el.id) + 1;
  else {
    splitElement(ctx, el, at);
    index = mainTrack(project).elementIds.indexOf(el.id) + 1;
  }
  const image = buildMediaElement(ctx, still, { trackId: "", start: at, durationSeconds: cleanTime(durationSeconds), name: `${el.name ?? "Clip"} (freeze)` }) as ImageElement;
  image.transform = plainClone(el.transform);
  image.opacity = el.opacity;
  image.blendMode = el.blendMode;
  image.mask = plainClone(el.mask);
  image.color = plainClone(el.color);
  image.effects = plainClone(el.effects);
  image.flip = plainClone(el.flip);
  if (el.groupId) image.groupId = el.groupId;
  if (el.crop) image.crop = plainClone(el.crop);
  insertIntoMain(ctx, image, { index });
  ctx.created.push(image.id);
  return image;
}
