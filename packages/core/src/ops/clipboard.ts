import type { Element, MediaAsset, Project, Sequence, TrackKind, Transition } from "../schema.js";
import { EditError } from "../errors.js";
import { cleanTime } from "../units.js";
import { isOnMain, mainTrack, requireElement, requireTrack } from "../timeline/query.js";
import { attachToTrack, findOrCreateLane } from "../timeline/tracks.js";
import { nestedSequenceIds } from "../timeline/sequences.js";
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
  /** Nested sequences the copied compound clips show (and the ones those show). */
  sequences?: Sequence[];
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
  const sequenceIds = new Set<string>();
  for (const el of els) {
    if (el.type !== "compound" || !project.sequences?.[el.sequenceId]) continue;
    sequenceIds.add(el.sequenceId);
    for (const id of nestedSequenceIds(project, el.sequenceId)) sequenceIds.add(id);
  }
  const sequences = [...sequenceIds].flatMap((id) => (project.sequences?.[id] ? [plainClone(project.sequences[id])] : []));
  const media = new Map<string, MediaAsset>();
  for (const el of [...els, ...sequences.flatMap((seq) => Object.values(seq.elements))]) {
    const mediaId = "mediaId" in el ? el.mediaId : el.type === "caption" ? el.sourceMediaId : undefined;
    if (mediaId && project.media[mediaId]) media.set(mediaId, plainClone(project.media[mediaId]));
    if (el.type === "video")
      for (const copy of [el.stabilization, el.smooth]) if (copy && project.media[copy.mediaId]) media.set(copy.mediaId, plainClone(project.media[copy.mediaId]));
  }
  const copied = new Set(unique);
  return {
    sourceProjectId: project.id,
    origin: Math.min(...els.map((e) => e.start)),
    items: els.map((el) => ({ element: cloneElement(el), main: isOnMain(project, el), trackKind: requireTrack(project, el.trackId).kind })),
    media: [...media.values()],
    transitions: project.transitions.filter((t) => copied.has(t.fromElementId) && copied.has(t.toElementId)).map((t) => ({ ...t })),
    ...(sequences.length ? { sequences } : {}),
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
  const sequenceMap = addSequences(ctx, clip);
  const idMap = new Map<string, string>();
  for (const item of clip.items) idMap.set(item.element.id, ctx.ids("el"));

  const groups = new Map<string, string>();
  const created: string[] = [];
  let mainIndex: number | undefined;
  const base = cleanTime(Math.max(0, at));
  for (const item of clip.items) {
    const el = cloneElement(item.element);
    const mediaId = "mediaId" in el ? el.mediaId : undefined;
    if (mediaId && !project.media[mediaId]) throw new EditError("MEDIA_NOT_FOUND", `The copied clip uses media that is not in this project`, { mediaId });
    el.id = idMap.get(item.element.id)!;
    delete el.anchor;
    delete el.locked;
    // The copies of a group are a group of their own.
    if (el.groupId) {
      if (!groups.has(el.groupId)) groups.set(el.groupId, ctx.ids("grp"));
      el.groupId = groups.get(el.groupId);
    }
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
    if (el.type === "compound") el.sequenceId = sequenceMap.get(el.sequenceId) ?? el.sequenceId;
    el.trackId = "";
    project.elements[el.id] = el;
    created.push(el.id);
    ctx.created.push(el.id);
    if (item.main && (el.type === "video" || el.type === "image" || el.type === "compound")) {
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

/**
 * Make the copied compound clips' sequences available. In the project they came from they are
 * shared as they are; in another project they arrive as copies with fresh ids (so their ids and
 * the ids of everything inside cannot collide with the project's own). Returns old -> new ids.
 */
function addSequences(ctx: EditContext, clip: Clipboard): Map<string, string> {
  const project = ctx.draft;
  const map = new Map<string, string>();
  const incoming = clip.sequences ?? [];
  const same = clip.sourceProjectId === project.id;
  const shared = new Set(incoming.filter((seq) => same && project.sequences?.[seq.id]).map((seq) => seq.id));
  for (const seq of incoming) map.set(seq.id, shared.has(seq.id) ? seq.id : ctx.ids("seq"));
  for (const seq of incoming) {
    if (shared.has(seq.id)) continue;
    const id = map.get(seq.id)!;
    const ids = new Map(Object.keys(seq.elements).map((old) => [old, ctx.ids("el")]));
    const tracks = new Map(seq.tracks.map((t) => [t.id, ctx.ids("trk")]));
    const elements: Record<string, Element> = {};
    for (const [old, inner] of Object.entries(seq.elements)) {
      const el = cloneElement(inner);
      el.id = ids.get(old)!;
      el.trackId = tracks.get(el.trackId) ?? el.trackId;
      if (el.type === "video" && el.linkedAudioId) el.linkedAudioId = ids.get(el.linkedAudioId) ?? el.linkedAudioId;
      if (el.type === "audio" && el.linkedVideoId) el.linkedVideoId = ids.get(el.linkedVideoId) ?? el.linkedVideoId;
      if (el.type === "compound") el.sequenceId = map.get(el.sequenceId) ?? el.sequenceId;
      elements[el.id] = el;
    }
    project.sequences = {
      ...(project.sequences ?? {}),
      [id]: {
        ...plainClone(seq),
        id,
        tracks: seq.tracks.map((t) => ({ ...plainClone(t), id: tracks.get(t.id)!, elementIds: t.elementIds.map((e) => ids.get(e) ?? e) })),
        elements,
        transitions: seq.transitions.map((t) => ({ ...t, id: ctx.ids("tr"), fromElementId: ids.get(t.fromElementId) ?? t.fromElementId, toElementId: ids.get(t.toElementId) ?? t.toElementId })),
      },
    };
  }
  return map;
}
