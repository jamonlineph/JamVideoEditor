import type { CompoundElement, Element, Sequence, Track } from "../schema.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { defaultVisualProps, makeTrack } from "../defaults.js";
import { assertUnlocked, compositionDuration, defaultKindFor, mainTrack, requireElement } from "../timeline/query.js";
import { attachToTrack, detachFromTrack, findOrCreateLane } from "../timeline/tracks.js";
import { finalize, snapshotMain } from "../timeline/finalize.js";
import { requireSequence, sequenceUsers } from "../timeline/sequences.js";
import { EditContext } from "./context.js";
import { cloneElement } from "./elements.js";
import { insertIntoMain } from "./arrange.js";
import { trimElement } from "./edit.js";

const end = (el: Element) => el.start + el.duration;

/** The selection plus the other half of any linked video/extracted-audio pair. */
function withLinkedPartners(ctx: EditContext, ids: string[]): string[] {
  const out = new Set(ids);
  for (const id of ids) {
    const el = requireElement(ctx.draft, id);
    if (el.type === "video" && el.linkedAudioId && ctx.draft.elements[el.linkedAudioId]) out.add(el.linkedAudioId);
    if (el.type === "audio" && el.linkedVideoId && ctx.draft.elements[el.linkedVideoId]) out.add(el.linkedVideoId);
  }
  return [...out];
}

/**
 * Group clips into one compound clip. The clips move into a new nested sequence (keeping their
 * tracks and timing); a compound clip takes their place: on the main track where the selection
 * had main-track clips (which must be next to each other), otherwise on an overlay lane.
 */
export function createCompound(ctx: EditContext, elementIds: string[], opts: { name?: string } = {}): { elementId: string; sequenceId: string; movedIds: string[] } {
  const project = ctx.draft;
  if (!elementIds.length) throw new EditError("INVALID_ARGUMENT", "Select the clips to group");
  const ids = withLinkedPartners(ctx, elementIds);
  const els = ids.map((id) => requireElement(project, id));
  for (const el of els) assertUnlocked(project, el);
  const selected = new Set(ids);
  const main = mainTrack(project);
  const mainIds = main.elementIds.filter((id) => selected.has(id));
  const mainIndex = main.elementIds.indexOf(mainIds[0]);
  if (mainIds.length && main.elementIds.slice(mainIndex, mainIndex + mainIds.length).some((id) => !selected.has(id))) {
    throw new EditError("INVALID_ARGUMENT", "The main-track clips in a compound clip must be next to each other");
  }
  const from = mainIds.length ? project.elements[mainIds[0]].start : Math.min(...els.map((e) => e.start));
  if (els.some((e) => e.start < from - EPS)) throw new EditError("INVALID_RANGE", "A selected clip starts before the first selected main-track clip; include the main-track clip under it");
  const to = Math.max(...els.map(end));

  // The nested sequence: a main track, then one track per source track, in the same order.
  const seqMain = makeTrack(ctx.ids("trk"), "main");
  const tracks: Track[] = [seqMain];
  const elements: Record<string, Element> = {};
  for (const track of project.tracks) {
    const mine = track.elementIds.filter((id) => selected.has(id));
    if (!mine.length) continue;
    const target = track === main ? seqMain : makeTrack(ctx.ids("trk"), track.kind, track.name);
    if (target !== seqMain) tracks.push(target);
    for (const id of mine) {
      const copy = cloneElement(project.elements[id]);
      copy.start = cleanTime(copy.start - from);
      copy.trackId = target.id;
      delete copy.anchor;
      elements[id] = copy;
      target.elementIds.push(id);
    }
    if (target !== seqMain) target.elementIds.sort((a, b) => elements[a].start - elements[b].start);
  }
  const transitions = project.transitions.filter((t) => selected.has(t.fromElementId) && selected.has(t.toElementId));
  const sequence: Sequence = { id: ctx.ids("seq"), name: opts.name?.trim() || "Compound clip", tracks, elements, transitions, durationSeconds: cleanTime(to - from) };
  project.sequences = { ...(project.sequences ?? {}), [sequence.id]: sequence };

  for (const el of els) {
    detachFromTrack(project, el);
    delete project.elements[el.id];
    ctx.removed.push(el.id);
  }
  project.transitions = project.transitions.filter((t) => !selected.has(t.fromElementId) && !selected.has(t.toElementId));

  const compound: CompoundElement = {
    type: "compound",
    id: ctx.ids("el"),
    trackId: main.id,
    name: sequence.name,
    start: cleanTime(from),
    duration: sequence.durationSeconds,
    ...defaultVisualProps(),
    sequenceId: sequence.id,
    sourceInSourceSeconds: 0,
    volume: 1,
    muted: false,
  };
  project.elements[compound.id] = compound;
  if (mainIds.length) insertIntoMain(ctx, compound, { index: mainIndex });
  else {
    attachToTrack(project, compound, findOrCreateLane(ctx, "overlay", from, to));
    ctx.positioned.add(compound.id);
  }
  ctx.touch(compound.id);
  ctx.created.push(compound.id);
  return { elementId: compound.id, sequenceId: sequence.id, movedIds: ids };
}

function hasOwnLook(el: CompoundElement) {
  const t = el.transform;
  return Math.abs(t.x - 0.5) > EPS || Math.abs(t.y - 0.5) > EPS || Math.abs(t.scale - 1) > EPS || Math.abs(t.rotationDegrees) > EPS
    || el.opacity < 1 || el.blendMode !== "normal" || el.mask.type !== "none" || el.effects.length > 0 || Object.keys(el.keyframes).length > 0
    || JSON.stringify(el.color) !== JSON.stringify(defaultVisualProps().color);
}

/**
 * Put a compound clip's contents back on the timeline where it showed them (copies with new ids;
 * the part outside the clip's trimmed window is cut off). The sequence is removed once no other
 * compound clip shows it.
 */
export function breakApartCompound(ctx: EditContext, el: Element): string[] {
  const project = ctx.draft;
  if (el.type !== "compound") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}, not a compound clip`);
  assertUnlocked(project, el);
  const seq = requireSequence(project, el.sequenceId);
  if (hasOwnLook(el)) ctx.warn("The compound clip's own transform, look and keyframes were not carried over to the clips inside it");
  if (el.muted || Math.abs(el.volume - 1) > EPS) ctx.warn("The compound clip's volume was not carried over to the clips inside it");
  const from = el.sourceInSourceSeconds;
  const to = from + el.duration;
  const shift = el.start - from;
  const main = mainTrack(project);
  const onMain = el.trackId === main.id;
  let mainIndex = main.elementIds.indexOf(el.id);

  const idMap = new Map<string, string>();
  const groups = new Map<string, string>();
  const created: Element[] = [];
  const inWindow = (inner: Element) => inner.start < to - EPS && end(inner) > from + EPS;
  for (const id of Object.keys(seq.elements)) if (inWindow(seq.elements[id])) idMap.set(id, ctx.ids("el"));

  detachFromTrack(project, el);
  delete project.elements[el.id];
  ctx.removed.push(el.id);

  seq.tracks.forEach((track, ti) => {
    let lane: Track | undefined;
    for (const innerId of track.elementIds) {
      const inner = seq.elements[innerId];
      const newId = idMap.get(innerId);
      if (!inner || !newId) continue;
      const copy = cloneElement(inner);
      copy.id = newId;
      copy.start = cleanTime(Math.max(0, inner.start + shift));
      delete copy.anchor;
      delete copy.locked;
      if (copy.groupId) {
        if (!groups.has(copy.groupId)) groups.set(copy.groupId, ctx.ids("grp"));
        copy.groupId = groups.get(copy.groupId);
      }
      if (copy.type === "video" && copy.linkedAudioId) copy.linkedAudioId = idMap.get(copy.linkedAudioId);
      if (copy.type === "audio" && copy.linkedVideoId) copy.linkedVideoId = idMap.get(copy.linkedVideoId);
      if (copy.type === "video" && !copy.linkedAudioId) delete copy.linkedAudioId;
      if (copy.type === "audio" && !copy.linkedVideoId) delete copy.linkedVideoId;
      project.elements[copy.id] = copy;
      if (ti === 0 && onMain) insertIntoMain(ctx, copy, { index: mainIndex++ });
      else {
        const kind = ti === 0 ? "overlay" : track.kind;
        lane = findOrCreateLane(ctx, kind === "main" ? defaultKindFor(copy) : kind, copy.start, end(copy), lane ? { preferTrackId: lane.id } : {});
        attachToTrack(project, copy, lane);
        ctx.positioned.add(copy.id);
      }
      // Cut off what the compound clip had trimmed away.
      const head = from - inner.start;
      const tail = end(inner) - to;
      if (head > EPS) trimElement(ctx, copy, "left", head);
      if (tail > EPS) trimElement(ctx, copy, "right", tail);
      if (!onMain || ti !== 0) copy.start = cleanTime(Math.max(0, Math.max(inner.start, from) + shift));
      created.push(copy);
      ctx.touch(copy.id);
      ctx.created.push(copy.id);
    }
  });
  if (onMain) {
    for (const t of seq.transitions) {
      const a = idMap.get(t.fromElementId);
      const b = idMap.get(t.toElementId);
      if (a && b) project.transitions.push({ ...t, id: ctx.ids("tr"), fromElementId: a, toElementId: b });
    }
  }
  if (!sequenceUsers(project, seq.id).length) delete project.sequences![seq.id];
  return created.map((c) => c.id);
}

/**
 * Run a standard timeline edit op inside a nested sequence (compound clip).
 * Temporarily swaps the project's top-level tracks/elements/transitions with the sequence's,
 * runs `fn` + `finalize` on the sequence, updates `seq.durationSeconds`, clamps any parent
 * compound clips that would otherwise extend past the shortened sequence, and restores the
 * outer project cleanly even on error.
 */
export function inSequence<T>(ctx: EditContext, sequenceId: string, fn: (sub: EditContext) => T): T {
  const project = ctx.draft;
  const seq = requireSequence(project, sequenceId);
  const outerTracks = project.tracks;
  const outerElements = project.elements;
  const outerTransitions = project.transitions;
  const sub = new EditContext(project, ctx.ids, ctx.now);
  project.tracks = seq.tracks;
  project.elements = seq.elements;
  project.transitions = seq.transitions;
  let result: T;
  try {
    const before = snapshotMain(project);
    result = fn(sub);
    finalize(sub, before);
    seq.tracks = project.tracks;
    seq.elements = project.elements;
    seq.transitions = project.transitions;
    seq.durationSeconds = cleanTime(Math.max(0.05, compositionDuration(project)));
  } finally {
    project.tracks = outerTracks;
    project.elements = outerElements;
    project.transitions = outerTransitions;
  }
  for (const w of sub.warnings) ctx.warn(w);
  // Keep every compound clip pointing at this sequence within the sequence's new length.
  for (const user of sequenceUsers(project, sequenceId)) {
    if (user.sourceInSourceSeconds >= seq.durationSeconds - EPS) {
      user.sourceInSourceSeconds = cleanTime(Math.max(0, seq.durationSeconds - 0.05));
    }
    if (user.sourceInSourceSeconds + user.duration > seq.durationSeconds + EPS) {
      user.duration = cleanTime(Math.max(0.05, seq.durationSeconds - user.sourceInSourceSeconds));
      ctx.warn(`Compound clip "${user.name ?? user.id}" shortened to fit the edited sequence`);
    }
    ctx.touch(user.id);
  }
  return result;
}

/** Rename a nested sequence (and update any compound clips still using its previous name). */
export function renameSequence(ctx: EditContext, sequenceId: string, name: string) {
  const project = ctx.draft;
  const seq = requireSequence(project, sequenceId);
  const next = name.trim();
  if (!next) throw new EditError("INVALID_ARGUMENT", "Sequence name cannot be empty");
  const prev = seq.name;
  seq.name = next;
  for (const user of sequenceUsers(project, sequenceId)) {
    if (!user.name || user.name === prev) {
      user.name = next;
      ctx.touch(user.id);
    }
  }
  return seq;
}
