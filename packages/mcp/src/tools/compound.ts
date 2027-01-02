import { z } from "zod";
import {
  EditError,
  breakApartCompound,
  createCompound,
  deleteElements,
  duplicateElement,
  inSequence,
  moveElement,
  renameSequence,
  reorderMain,
  requireElement,
  requireSequence,
  sequenceUsers,
  splitElement,
  rollEdit,
  trimEndTo,
  trimStartTo,
} from "@jamcut/core";
import { defineTool } from "../defineTool.js";
import { element, expectedVersion, mutate, round } from "./common.js";

export const compoundTools = [
  defineTool({
    name: "createCompoundClip",
    title: "Create compound clip",
    category: "timeline",
    description: "Group clips (default: the selection) into one compound clip. They move into a nested sequence, keeping their tracks and timing, and a single clip takes their place (on the main track if any of them were there; those main-track clips must be next to each other). Move, trim, split, scale, fade, grade or add effects to it like any clip; duplicate or copy it to reuse the same contents. Undo restores the clips.",
    input: z.object({ elementIds: z.array(z.string()).min(1).optional(), name: z.string().max(80).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const ids = a.elementIds ?? ctx.host.appState.selection.elementIds;
      if (!ids.length) throw new EditError("INVALID_ARGUMENT", "Select the clips to group or pass elementIds");
      return mutate(ctx, "Create compound clip", (c) => createCompound(c, ids, { name: a.name }), { expectedVersion: a.expectedVersion }, (r) => ({ elementId: r.elementId, sequenceId: r.sequenceId, groupedIds: r.movedIds }));
    },
  }),
  defineTool({
    name: "breakApartCompoundClip",
    title: "Break apart compound clip",
    category: "timeline",
    description: "Put a compound clip's contents back on the timeline where it showed them (as new clips, cut to its trimmed range). The compound clip's own transform, look and volume are not carried over. The nested sequence is removed once no other compound clip uses it.",
    input: z.object({ elementId: z.string().optional(), expectedVersion }),
    handler: (a, ctx) => {
      const el = element(ctx, a.elementId);
      return mutate(ctx, "Break apart compound clip", (c) => breakApartCompound(c, c.draft.elements[el.id]), { expectedVersion: a.expectedVersion }, (ids) => ({ elementIds: ids }));
    },
  }),
  defineTool({
    name: "getCompoundClip",
    title: "Get compound clip",
    category: "timeline",
    description: "What a compound clip contains: its nested sequence's tracks and clips (times on the sequence's own clock), the stretch of it the clip shows, and how many clips use the same sequence.",
    input: z.object({ elementId: z.string().optional() }),
    readOnly: true,
    handler: (a, ctx) => {
      const el = element(ctx, a.elementId);
      if (el.type !== "compound") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}, not a compound clip`);
      const project = ctx.host.project;
      const seq = requireSequence(project, el.sequenceId);
      return {
        elementId: el.id,
        sequenceId: seq.id,
        name: seq.name,
        durationSeconds: round(seq.durationSeconds, 3),
        shows: { fromSeconds: round(el.sourceInSourceSeconds, 3), toSeconds: round(el.sourceInSourceSeconds + el.duration, 3) },
        usedBy: sequenceUsers(project, seq.id).map((u) => u.id),
        tracks: seq.tracks.map((t) => ({
          kind: t.kind,
          elements: t.elementIds.map((id) => {
            const inner = seq.elements[id];
            return {
              id,
              type: inner.type,
              name: inner.name ?? ("mediaId" in inner ? project.media[inner.mediaId]?.name : inner.type === "text" ? inner.text : undefined),
              start: round(inner.start, 3),
              duration: round(inner.duration, 3),
            };
          }),
        })),
      };
    },
  }),
  defineTool({
    name: "editCompoundClip",
    title: "Edit inside compound clip",
    category: "timeline",
    description: "Edit clips or tracks directly inside a compound clip's nested sequence without breaking it apart. All compound clips sharing the same sequence update together (one undo step). Supports rename, move, reorder, trimStart, trimEnd, split, duplicate, delete, and setTrackFlags.",
    input: z.object({
      sequenceId: z.string(),
      op: z.enum(["rename", "move", "reorder", "trimStart", "trimEnd", "roll", "split", "duplicate", "delete", "setTrackFlags"]),
      name: z.string().max(80).optional(),
      elementId: z.string().optional(),
      elementIds: z.array(z.string()).optional(),
      trackId: z.string().optional(),
      start: z.number().min(0).optional(),
      time: z.number().min(0).optional(),
      toIndex: z.number().int().min(0).optional(),
      locked: z.boolean().optional(),
      muted: z.boolean().optional(),
      hidden: z.boolean().optional(),
      expectedVersion,
    }),
    handler: (a, ctx) =>
      mutate(
        ctx,
        `Edit compound clip (${a.op})`,
        (c) => {
          if (a.op === "rename") {
            if (!a.name) throw new EditError("INVALID_ARGUMENT", "Pass name to rename a compound clip");
            renameSequence(c, a.sequenceId, a.name);
            return { renamed: a.name.trim() };
          }
          return inSequence(c, a.sequenceId, (sub) => {
            switch (a.op) {
              case "move": {
                if (!a.elementId || a.start === undefined) throw new EditError("INVALID_ARGUMENT", "move requires elementId and start");
                return moveElement(sub, requireElement(sub.draft, a.elementId), { start: a.start, trackId: a.trackId, snap: false });
              }
              case "reorder": {
                if (!a.elementId || a.toIndex === undefined) throw new EditError("INVALID_ARGUMENT", "reorder requires elementId and toIndex");
                reorderMain(sub, requireElement(sub.draft, a.elementId), a.toIndex);
                return { reordered: a.elementId, toIndex: a.toIndex };
              }
              case "trimStart": {
                if (!a.elementId || a.time === undefined) throw new EditError("INVALID_ARGUMENT", "trimStart requires elementId and time");
                return { delta: trimStartTo(sub, requireElement(sub.draft, a.elementId), a.time) };
              }
              case "trimEnd": {
                if (!a.elementId || a.time === undefined) throw new EditError("INVALID_ARGUMENT", "trimEnd requires elementId and time");
                return { delta: trimEndTo(sub, requireElement(sub.draft, a.elementId), a.time) };
              }
              case "roll": {
                if (!a.elementId || a.time === undefined) throw new EditError("INVALID_ARGUMENT", "roll requires elementId (the clip before the cut) and time (where the cut goes)");
                const el = requireElement(sub.draft, a.elementId);
                return { delta: rollEdit(sub, el, a.time - (el.start + el.duration)) };
              }
              case "split": {
                if (!a.elementId || a.time === undefined) throw new EditError("INVALID_ARGUMENT", "split requires elementId and time");
                const created = splitElement(sub, requireElement(sub.draft, a.elementId), a.time);
                return { createdId: created?.id ?? null };
              }
              case "duplicate": {
                if (!a.elementId) throw new EditError("INVALID_ARGUMENT", "duplicate requires elementId");
                const dup = duplicateElement(sub, requireElement(sub.draft, a.elementId));
                return { elementId: dup.id };
              }
              case "delete": {
                const ids = a.elementIds ?? (a.elementId ? [a.elementId] : []);
                if (!ids.length) throw new EditError("INVALID_ARGUMENT", "delete requires elementId or elementIds");
                deleteElements(sub, ids);
                return { deleted: ids };
              }
              case "setTrackFlags": {
                const track = sub.draft.tracks.find((t) => t.id === a.trackId);
                if (!track) throw new EditError("TRACK_NOT_FOUND", `No track "${a.trackId}" in sequence`);
                if (a.locked !== undefined) track.locked = a.locked;
                if (a.muted !== undefined) track.muted = a.muted;
                if (a.hidden !== undefined) track.hidden = a.hidden;
                return { trackId: track.id };
              }
            }
          });
        },
        { expectedVersion: a.expectedVersion, skipFinalize: true },
        (res) => ({ sequenceId: a.sequenceId, ...res, durationSeconds: ctx.host.project.sequences?.[a.sequenceId]?.durationSeconds ?? 0 }),
      ),
  }),
];
