import { z } from "zod";
import { EditError, breakApartCompound, createCompound, requireSequence, sequenceUsers } from "@jamcut/core";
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
];
