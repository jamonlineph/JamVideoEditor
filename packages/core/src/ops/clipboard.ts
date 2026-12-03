import type { Element, MediaAsset, Project, TrackKind, Transition } from "../schema.js";
import { EditError } from "../errors.js";
import { cleanTime } from "../units.js";
import { isOnMain, mainTrack, requireElement, requireTrack } from "../timeline/query.js";
import { attachToTrack, findOrCreateLane } from "../timeline/tracks.js";
import type { EditContext } from "./context.js";
import { cloneElement, plainClone } from "./elements.js";
import { insertIntoMain } from "./arrange.js";

export interface ClipboardItem {
  element: Element;
  /** Copied from the main track (pasted back into the main track, in order). */
  main: boolean;
  trackKind: TrackKind;
}

/** A snapshot of copied elements, independent of the project they came from. */
export interface Clipboard {
  sourceProjectId: string;
  /** Earliest start among the copied elements; pasted elements keep their offsets from it. */
  origin: number;
  items: ClipboardItem[];
  /** Media the copied elements use, so a paste into another project can bring it along. */
  media: MediaAsset[];
  /** Transitions between two copied main clips. */
  transitions: Transition[];
}

/** Snapshot elements for a later paste. Main clips keep their timeline order. */
export function copyElements(project: Project, ids: string[]): Clipboard {
  if (ids.length === 0) throw new EditError("INVALID_ARGUMENT", "Nothing to copy (no elements given or selected)");
  const unique = [...new Set(ids)];
  const all = unique.map((id) => requireElement(project, id));
  const mainOrder = mainTrack(project).elementIds;
  // Main clips first, in track order; then everything else by start time.
  const els = [
    ...all.filter((e) => isOnMain(project, e)).sort((a, b) => mainOrder.indexOf(a.id) - mainOrder.indexOf(b.id)),
    ...all.filter((e) => !isOnMain(project, e)).sort((a, b) => a.start - b.start),
  ];
  const media = new Map<string, MediaAsset>();
  for (const el of els) {
    const mediaId = "mediaId" in el ? el.mediaId : el.type === "caption" ? el.sourceMediaId : undefined;
    if (mediaId && project.media[mediaId]) media.set(mediaId, plainClone(project.media[mediaId]));
    if (el.type === "video" && el.stabilization && project.media[el.stabilization.mediaId]) media.set(el.stabilization.mediaId, plainClone(project.media[el.stabilization.mediaId]));
  }
  const copied = new Set(unique);
  return {
    sourceProjectId: project.id,
    origin: Math.min(...els.map((e) => e.start)),
    items: els.map((el) => ({ element: cloneElement(el), main: isOnMain(project, el), trackKind: requireTrack(project, el.trackId).kind })),
    media: [...media.values()],
    transitions: project.transitions.filter((t) => copied.has(t.fromElementId) && copied.has(t.toElementId)).map((t) => ({ ...t })),
  };
}

/**
 * Paste a clipboard at `at` seconds. Main clips are inserted as one run at `at` (splitting a clip
 * there if needed); everything else keeps its offset from the earliest copied element and goes to
 * the first free lane of its kind. Returns the new element ids in clipboard order.
 */
export function pasteElements(ctx: EditContext, clip: Clipboard, at: number): string[] {
  const project = ctx.draft;
  if (clip.items.length === 0) throw new EditError("INVALID_ARGUMENT", "The clipboard is empty");
  for (const asset of clip.media) {
    if (project.media[asset.id]) continue;
    const copy = plainClone(asset);
    if (copy.folderId && !project.mediaFolders.some((f) => f.id === copy.folderId)) delete copy.folderId;
    project.media[copy.id] = copy;
  }
  const idMap = new Map<string, string>();
  for (const item of clip.items) idMap.set(item.element.id, ctx.ids("el"));

  const created: string[] = [];
  let mainIndex: number | undefined;
  const base = cleanTime(Math.max(0, at));
  for (const item of clip.items) {
    const el = cloneElement(item.element);
    const mediaId = "mediaId" in el ? el.mediaId : undefined;
    if (mediaId && !project.media[mediaId]) throw new EditError("MEDIA_NOT_FOUND", `The copied clip uses media that is not in this project`, { mediaId });
    el.id = idMap.get(item.element.id)!;
    delete el.anchor;
    if (el.type === "video") {
      const linked = el.linkedAudioId && idMap.get(el.linkedAudioId);
      if (linked) el.linkedAudioId = linked;
      else delete el.linkedAudioId;
    }
    if (el.type === "audio") {
      const linked = el.linkedVideoId && idMap.get(el.linkedVideoId);
      if (linked) el.linkedVideoId = linked;
      else delete el.linkedVideoId;
    }
    if (el.type === "caption" && el.sourceMediaId && !project.media[el.sourceMediaId]) delete el.sourceMediaId;
    el.trackId = "";
    project.elements[el.id] = el;
    created.push(el.id);
    ctx.created.push(el.id);
    if (item.main && (el.type === "video" || el.type === "image")) {
      if (mainIndex === undefined) insertIntoMain(ctx, el, { atTime: base });
      else insertIntoMain(ctx, el, { index: mainIndex });
      mainIndex = mainTrack(project).elementIds.indexOf(el.id) + 1;
      continue;
    }
    el.start = cleanTime(base + (item.element.start - clip.origin));
    const kind: TrackKind = item.main ? "overlay" : item.trackKind;
    const lane = findOrCreateLane(ctx, kind, el.start, el.start + el.duration, { excludeId: el.id });
    attachToTrack(project, el, lane);
    ctx.positioned.add(el.id);
    ctx.touch(el.id);
  }
  for (const tr of clip.transitions) {
    const from = idMap.get(tr.fromElementId);
    const to = idMap.get(tr.toElementId);
    if (from && to) project.transitions.push({ ...tr, id: ctx.ids("tr"), fromElementId: from, toElementId: to });
  }
  return created;
}
