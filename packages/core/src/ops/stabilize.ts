import { EditError } from "../errors.js";
import type { Element } from "../schema.js";
import { assertUnlocked } from "../timeline/query.js";
import type { EditContext } from "./context.js";

/** Default stabilization strength (0..100). */
export const DEFAULT_STABILIZE_STRENGTH = 50;

/**
 * Draw a clip from a stabilized copy of its source (made by the engine), or from the original
 * again with `undefined`. The copy must have the same timing as the original.
 */
export function setStabilization(ctx: EditContext, el: Element, value: { strength: number; mediaId: string } | undefined) {
  if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `Stabilization needs a video clip; ${el.id} is ${el.type}`);
  assertUnlocked(ctx.draft, el);
  if (value) {
    const copy = ctx.draft.media[value.mediaId];
    if (!copy) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${value.mediaId}"`);
    if (copy.kind !== "video") throw new EditError("UNSUPPORTED_MEDIA", `${copy.name} is not a video`);
    el.stabilization = { strength: value.strength, mediaId: value.mediaId };
  } else delete el.stabilization;
  // Its frames came from the other picture.
  delete el.smooth;
  ctx.touch(el.id);
}

/** Media a clip draws its picture from: the stabilized copy when there is one. */
export function pictureMediaId(el: { mediaId: string; stabilization?: { mediaId: string } }): string {
  return el.stabilization?.mediaId ?? el.mediaId;
}
