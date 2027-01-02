import type { MediaAsset } from "@jamcut/core";
import { ui } from "./uiStore.js";

/** Ask which part of each new clip to use. Pictures have no length, so for those alone there is nothing to ask. */
export function offerTrim(media: MediaAsset[]): boolean {
  if (!media.some((m) => m.durationSourceSeconds)) return false;
  ui.set({ trimImport: media.map((m) => m.id) });
  return true;
}
