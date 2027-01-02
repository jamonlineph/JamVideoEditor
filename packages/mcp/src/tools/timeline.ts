import { z } from "zod";
import {
  EditError,
  addAdjustmentLayer,
  addMediaFolder,
  addMediaToTimeline,
  addShape,
  addSticker,
  addText,
  EffectEasingSchema,
  addTransition,
  applyEffect,
  applyFilter,
  applyLut,
  assertCatalogId,
  convertToMain,
  copyElements,
  DEFAULT_FREEZE_SECONDS,
  freezeFrame,
  freezeSourceTime,
  pasteElements,
  type Clipboard,
  convertToOverlay,
  deleteElements,
  duplicateElements,
  groupElements,
  moveElements,
  nudgeElements,
  setLocked,
  ungroupElements,
  extractAudio,
  findCatalogItem,
  moveElement,
  moveToLayer,
  purgeUnusedMedia,
  relinkMedia,
  removeMedia,
  renameElement,
  reorderMain,
  replaceElementMedia,
  requireElement,
  requireMedia,
  setColorGrade,
  rollEdit,
  slipElement,
  splitAt,
  splitElement,
  trimElement,
  trimEndTo,
  trimStartTo,
  getCatalogItem,
  ColorGradeSchema,
  TextStyleSchema,
  type MediaAsset,
  type Project,
  type TextStyle,
  allElements,
} from "@jamcut/core";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { runFfmpeg, type EngineHost } from "@jamcut/engine";
import { defineTool, type ToolContext } from "../defineTool.js";
import { element, elementIdsOpt, expectedVersion, hexColor, mutate, pageInput, paginate, resolveElementId, resolveElementIds, round, transformInput, used } from "./common.js";

async function mediaFrom(ctx: ToolContext, a: { mediaId?: string; path?: string }): Promise<MediaAsset> {
  if (a.mediaId) return requireMedia(ctx.host.project, a.mediaId);
  if (a.path) return (await ctx.host.importMedia([a.path], { source: ctx.source })).assets[0];
  throw new EditError("INVALID_ARGUMENT", "Provide mediaId or path");
}

/** The clips that have another one after them on the main track. */
const cuts = (project: Project) => project.tracks.find((t) => t.kind === "main")!.elementIds.slice(0, -1);

function referencedMediaIds(ctx: ToolContext): Set<string> {
  const ids = new Set<string>();
  for (const el of allElements(ctx.host.project)) if ("mediaId" in el) ids.add(el.mediaId);
  return ids;
}

export const timelineTools = [
  defineTool({
    name: "importToMediaPanel",
    title: "Import to media panel",
    category: "timeline",
    description: "Import files into the project's media panel without placing them (probes duration, size, fps, codecs). Re-importing a path returns the existing media id.",
    input: z.object({ paths: z.array(z.string()).min(1), folderId: z.string().optional() }),
    handler: async (a, ctx) => {
      const r = await ctx.host.importMedia(a.paths, { folderId: a.folderId, source: ctx.source });
      return { ok: true, version: ctx.host.session.version, media: r.assets, addedIds: r.added, existingIds: r.existing };
    },
  }),
  defineTool({
    name: "mediaPanel",
    title: "Media panel",
    category: "timeline",
    description: "List imported media with the media-bin filters (all/video/audio/images, unreferencedOnly, folder) and sorting.",
    input: z.object({
      filter: z.enum(["all", "video", "audio", "images"]).optional(),
      unreferencedOnly: z.boolean().optional(),
      folderId: z.string().optional(),
      sort: z.enum(["name", "date_imported", "date_created", "type", "duration"]).optional(),
      ...pageInput,
    }),
    readOnly: true,
    handler: (a, ctx) => {
      const used = referencedMediaIds(ctx);
      const kind = { all: undefined, video: "video", audio: "audio", images: "image" }[a.filter ?? "all"];
      const items = Object.values(ctx.host.project.media)
        .filter((m) => (!kind || m.kind === kind) && (!a.unreferencedOnly || !used.has(m.id)) && (!a.folderId || m.folderId === a.folderId))
        .sort((x, y) => {
          switch (a.sort ?? "date_imported") {
            case "name":
              return x.name.localeCompare(y.name);
            case "date_created":
              return (x.createdAt ?? 0) - (y.createdAt ?? 0);
            case "type":
              return x.kind.localeCompare(y.kind) || x.name.localeCompare(y.name);
            case "duration":
              return (x.durationSourceSeconds ?? 0) - (y.durationSourceSeconds ?? 0);
            default:
              return x.importedAt - y.importedAt;
          }
        })
        .map((m) => ({ ...m, referenced: used.has(m.id) }));
      return { folders: ctx.host.project.mediaFolders, ...paginate(items, a.offset, a.limit) };
    },
  }),
  defineTool({
    name: "createMediaFolder",
    title: "Create media folder",
    category: "timeline",
    description: "Create a folder in the media panel hierarchy.",
    input: z.object({ name: z.string().min(1), parentId: z.string().optional(), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Create media folder", (c) => addMediaFolder(c, a.name, a.parentId), { expectedVersion: a.expectedVersion, skipFinalize: true }, (f) => ({ folder: f })),
  }),
  defineTool({
    name: "addMediaPanelItemsToTimeline",
    title: "Add media panel items to timeline",
    category: "timeline",
    description: "Place imported media on the timeline in order. Video/images go on the main track (appended, at index, or inserted at atTime); audio goes on a music lane. asOverlay places visuals on overlay lanes at atTime.",
    input: z.object({
      mediaIds: z.array(z.string()).min(1),
      atTime: z.number().min(0).optional(),
      index: z.number().int().min(0).optional(),
      asOverlay: z.boolean().optional(),
      expectedVersion,
    }),
    handler: (a, ctx) =>
      mutate(ctx, `Add ${a.mediaIds.length} item${a.mediaIds.length > 1 ? "s" : ""} to timeline`, (c) => {
        const ids: string[] = [];
        let cursor = a.atTime;
        let index = a.index;
        for (const mid of a.mediaIds) {
          const el = addMediaToTimeline(c, requireMedia(c.draft, mid), { start: cursor, index, asOverlay: a.asOverlay });
          ids.push(el.id);
          if (index !== undefined) index++;
          if (cursor !== undefined) cursor += el.duration;
        }
        return ids;
      }, { expectedVersion: a.expectedVersion }, (ids) => ({ elementIds: ids })),
  }),
  defineTool({
    name: "addMedia",
    title: "Add media",
    category: "timeline",
    description: "Import (by path) or reuse (by mediaId) a media file and add it to the timeline. Video/images default to the main track; audio to a lane chosen by role (music, sfx, voiceover).",
    input: z.object({
      path: z.string().optional(),
      mediaId: z.string().optional(),
      start: z.number().min(0).optional().describe("Timeline time; on the main track a time inside a clip splits it and inserts there"),
      index: z.number().int().min(0).optional().describe("Main-track position"),
      asOverlay: z.boolean().optional(),
      trackId: z.string().optional(),
      role: z.enum(["music", "sfx", "voiceover"]).optional(),
      sourceInSourceSeconds: z.number().min(0).optional(),
      sourceDurationSourceSeconds: z.number().positive().optional(),
      durationSeconds: z.number().positive().optional().describe("Image duration, or a cap for video/audio"),
      transform: transformInput.optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const media = await mediaFrom(ctx, a);
      const sound = a.path && path.relative(ctx.host.paths.brand, a.path).split(path.sep).join("/");
      if (sound && /^(music|sfx)\//.test(sound)) used(ctx, "sounds", sound);
      return mutate(ctx, `Add ${media.name}`, (c) => addMediaToTimeline(c, c.draft.media[media.id], { ...a, transform: a.transform }), { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id, mediaId: media.id }));
    },
  }),
  defineTool({
    name: "addClips",
    title: "Add clips",
    category: "timeline",
    description: "Add several media files to the timeline in one undo step: videos and images after each other on the main track, audio on a music lane. Each can be limited to a range of its source; the files are not cut, so the clips can be extended later.",
    input: z.object({
      clips: z.array(z.object({
        mediaId: z.string().optional(),
        path: z.string().optional(),
        sourceInSourceSeconds: z.number().min(0).optional(),
        sourceDurationSourceSeconds: z.number().positive().optional(),
      })).min(1),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const clips: { media: MediaAsset; range: { sourceInSourceSeconds?: number; sourceDurationSourceSeconds?: number } }[] = [];
      for (const { mediaId, path: file, ...range } of a.clips) clips.push({ media: await mediaFrom(ctx, { mediaId, path: file }), range });
      return mutate(ctx, clips.length === 1 ? `Add ${clips[0].media.name}` : `Add ${clips.length} clips`, (c) => clips.map(({ media, range }) => addMediaToTimeline(c, c.draft.media[media.id], range).id), { expectedVersion: a.expectedVersion }, (elementIds) => ({ elementIds }));
    },
  }),
  defineTool({
    name: "addOverlay",
    title: "Add overlay",
    category: "timeline",
    description: "Add a video or image as an overlay (B-roll / picture-in-picture) on a free lane at `start`. Default transform: contain at 0.6 scale, centered.",
    input: z.object({
      path: z.string().optional(),
      mediaId: z.string().optional(),
      start: z.number().min(0),
      durationSeconds: z.number().positive().optional(),
      sourceInSourceSeconds: z.number().min(0).optional(),
      transform: transformInput.optional(),
      trackId: z.string().optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const media = await mediaFrom(ctx, a);
      if (media.kind === "audio") throw new EditError("UNSUPPORTED_MEDIA", "Overlays must be video or images; use addMedia for audio");
      return mutate(ctx, `Add overlay ${media.name}`, (c) => addMediaToTimeline(c, c.draft.media[media.id], { ...a, asOverlay: true }), { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id, trackId: ctx.host.project.elements[el.id].trackId }));
    },
  }),
  defineTool({
    name: "addAdjustmentLayer",
    title: "Add adjustment layer",
    category: "timeline",
    description: "Add an adjustment layer that grades everything below it over [start, start+duration). Optionally set a filter, LUT, effect or grade in the same step.",
    input: z.object({
      start: z.number().min(0),
      duration: z.number().positive(),
      name: z.string().optional(),
      filterId: z.string().optional(),
      lutId: z.string().optional(),
      effectId: z.string().optional(),
      grade: ColorGradeSchema.partial().optional().describe("Partial color grade, e.g. {contrast: 20}"),
      expectedVersion,
    }),
    handler: (a, ctx) => {
      if (a.filterId) assertCatalogId("filters", a.filterId);
      if (a.lutId) assertCatalogId("luts", a.lutId);
      if (a.effectId && (getCatalogItem("effects", a.effectId).data as { requiresSubjectMask: boolean }).requiresSubjectMask) throw new EditError("INVALID_ARGUMENT", `"${a.effectId}" follows a subject, so it needs a video clip (applySubjectEffect)`);
      const result = mutate(ctx, "Add adjustment layer", (c) => {
        const el = addAdjustmentLayer(c, a);
        if (a.filterId) applyFilter(c, el, a.filterId);
        if (a.lutId) applyLut(c, el, { id: a.lutId, intensity: 100 });
        if (a.effectId) applyEffect(c, el, { effectId: a.effectId });
        if (a.grade) setColorGrade(c, el, a.grade);
        return el;
      }, { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id }));
      if (a.filterId) used(ctx, "filters", a.filterId);
      if (a.lutId) used(ctx, "luts", a.lutId);
      if (a.effectId) used(ctx, "effects", a.effectId);
      return result;
    },
  }),
  defineTool({
    name: "addShape",
    title: "Add shape",
    category: "timeline",
    description: "Add a rectangle, ellipse, line or gradient scrim. widthNorm/heightNorm are fractions of canvas width/height.",
    input: z.object({
      shape: z.enum(["rectangle", "ellipse", "line", "scrim"]),
      start: z.number().min(0),
      duration: z.number().positive(),
      widthNorm: z.number().positive().max(4).optional(),
      heightNorm: z.number().positive().max(4).optional(),
      fillColor: hexColor.optional(),
      gradientToColor: hexColor.optional(),
      strokeColor: hexColor.optional(),
      strokeWidth: z.number().min(0).max(0.2).optional(),
      cornerRadius: z.number().min(0).max(1).optional(),
      opacity: z.number().min(0).max(1).optional(),
      transform: transformInput.optional(),
      expectedVersion,
    }),
    handler: (a, ctx) => {
      const def = findCatalogItem("shapes", a.shape)?.data as { defaultSize: { widthNorm: number; heightNorm: number } } | undefined;
      return mutate(ctx, `Add ${a.shape}`, (c) =>
        addShape(c, {
          ...a,
          widthNorm: a.widthNorm ?? def?.defaultSize.widthNorm ?? 0.5,
          heightNorm: a.heightNorm ?? def?.defaultSize.heightNorm ?? 0.2,
          fillColor: a.fillColor ?? (a.shape === "scrim" ? "#00000000" : "#FFFFFF"),
          ...(a.shape === "scrim" && !a.gradientToColor ? { gradientToColor: "#000000B3" } : {}),
        }), { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id }));
    },
  }),
  defineTool({
    name: "addText",
    title: "Add text",
    category: "timeline",
    description: "Add a text element. Optionally start from a text preset (listCatalog kind textPresets) and/or override style fields.",
    input: z.object({
      text: z.string().min(1),
      start: z.number().min(0),
      duration: z.number().positive(),
      presetId: z.string().optional(),
      style: TextStyleSchema.partial().optional().describe("Partial TextStyle (fontFamily, fontWeight, fontSizeNorm, color, strokeColor, backgroundColor, align, ...)"),
      transform: transformInput.optional(),
      expectedVersion,
    }),
    handler: (a, ctx) => {
      const preset = a.presetId ? (getCatalogItem("textPresets", a.presetId).data as { style: Partial<TextStyle> }).style : {};
      const style: Partial<TextStyle> = { ...preset, ...a.style };
      if (a.presetId) used(ctx, "textPresets", a.presetId);
      return mutate(ctx, "Add text", (c) => addText(c, { ...a, style }), { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id, trackId: ctx.host.project.elements[el.id].trackId }));
    },
  }),
  defineTool({
    name: "addSticker",
    title: "Add sticker",
    category: "timeline",
    description: "Add a vector sticker from the catalog (listCatalog kind stickers).",
    input: z.object({ stickerId: z.string(), start: z.number().min(0), duration: z.number().positive(), transform: transformInput.optional(), expectedVersion }),
    handler: (a, ctx) => {
      assertCatalogId("stickers", a.stickerId);
      return used(ctx, "stickers", a.stickerId, mutate(ctx, "Add sticker", (c) => addSticker(c, a), { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id })));
    },
  }),
  defineTool({
    name: "addTransition",
    title: "Add transition",
    category: "timeline",
    description: "Add/replace the transition at the cut after a main-track clip. Centered on the cut and never longer than the shorter clip; where a clip has no spare footage past the cut its edge frame is held. type \"none\" removes it. params adjust the settings listCatalog shows for that transition, such as angle (0 right, 90 down, 180 left, 270 up) or softness; changing one keeps the rest.",
    input: z.object({ fromElementId: z.string().optional(), everyCut: z.boolean().optional().describe("Instead of fromElementId: every cut on the main track, as one undo step"), type: z.string(), durationSeconds: z.number().positive().max(5).optional(), params: z.record(z.string(), z.number()).optional(), easing: EffectEasingSchema.nullable().optional().describe("spring and overshoot swing past the end; null for the default"), expectedVersion }),
    handler: (a, ctx) => {
      const item = findCatalogItem("transitions", a.type);
      if (!item) assertCatalogId("transitions", a.type);
      const dur = a.durationSeconds ?? (item!.data as { defaultDurationSeconds: number }).defaultDurationSeconds ?? 0.5;
      if (!a.fromElementId === !a.everyCut) throw new EditError("INVALID_ARGUMENT", "Pass fromElementId or everyCut");
      const from = a.everyCut ? cuts(ctx.host.project) : [a.fromElementId!];
      if (!from.length) throw new EditError("INVALID_ARGUMENT", "The main track has no cut between two clips");
      return used(ctx, "transitions", a.type, mutate(
        ctx,
        a.type === "none" ? "Remove transition" : `Add ${item!.name} transition`,
        (c) => from.flatMap((id) => {
          try {
            return [addTransition(c, { fromElementId: id, type: a.type, durationSeconds: dur || 0.5, params: a.params, easing: a.easing })];
          } catch (e) {
            // One cut between very short clips must not stop the rest.
            if (!a.everyCut || !(e instanceof EditError) || e.code !== "INVALID_RANGE") throw e;
            c.warn("Cuts between very short clips were left as they are");
            return [];
          }
        }),
        { expectedVersion: a.expectedVersion },
        (made) => (a.everyCut ? { transitions: made } : { transition: made[0] }),
      ));
    },
  }),
  defineTool({
    name: "split",
    title: "Split",
    category: "timeline",
    description: "Split one element at a timeline time (default: the playhead). The left part keeps the id; the right part's id is returned.",
    input: z.object({ elementId: z.string().optional(), time: z.number().min(0).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      const t = a.time ?? ctx.host.appState.playheadSeconds;
      return mutate(ctx, "Split", (c) => {
        const r = splitElement(c, requireElement(c.draft, id), t);
        if (!r) throw new EditError("INVALID_RANGE", `Cannot split ${id} at ${t}s (outside the element or within one frame of an edge)`);
        return r.id;
      }, { expectedVersion: a.expectedVersion }, (rightId) => ({ leftId: id, rightId }));
    },
  }),
  defineTool({
    name: "splitAt",
    title: "Split at many times",
    category: "timeline",
    description: "Split at up to 1,000 timeline times in one undo step. Default scope: main track. snap: projectFrame (default), sourceFrameCeil or none.",
    input: z.object({
      times: z.array(z.number().min(0)).min(1).max(1000),
      snap: z.enum(["projectFrame", "sourceFrameCeil", "none"]).optional(),
      elementIds: z.array(z.string()).optional(),
      trackIds: z.array(z.string()).optional(),
      allTracks: z.boolean().optional(),
      expectedVersion,
    }),
    handler: (a, ctx) => mutate(ctx, `Split at ${a.times.length} time${a.times.length > 1 ? "s" : ""}`, (c) => splitAt(c, a), { expectedVersion: a.expectedVersion }, (r) => ({ splits: r.splits, skipped: r.skipped })),
  }),
  defineTool({
    name: "trim",
    title: "Trim",
    category: "timeline",
    description: "Trim an element edge by deltaSeconds: positive shortens, negative extends (clamped to source media). Main-track trims ripple downstream clips.",
    input: z.object({ elementId: z.string().optional(), side: z.enum(["left", "right"]), deltaSeconds: z.number(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, `Trim ${a.side}`, (c) => trimElement(c, requireElement(c.draft, id), a.side, a.deltaSeconds), { expectedVersion: a.expectedVersion }, (removed) => ({ removedSeconds: round(removed), element: ctx.host.project.elements[id] && { start: ctx.host.project.elements[id].start, duration: ctx.host.project.elements[id].duration } }));
    },
  }),
  defineTool({
    name: "trimStart",
    title: "Trim start",
    category: "timeline",
    description: "Trim the head so content begins at timeline time `time` (removes [start, time)).",
    input: z.object({ elementId: z.string().optional(), time: z.number().min(0), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Trim start", (c) => trimStartTo(c, requireElement(c.draft, id), a.time), { expectedVersion: a.expectedVersion }, (removed) => ({ removedSeconds: round(removed) }));
    },
  }),
  defineTool({
    name: "trimEnd",
    title: "Trim end",
    category: "timeline",
    description: "Trim (or extend) the tail so the element ends at timeline time `time`.",
    input: z.object({ elementId: z.string().optional(), time: z.number().min(0), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Trim end", (c) => trimEndTo(c, requireElement(c.draft, id), a.time), { expectedVersion: a.expectedVersion }, (removed) => ({ removedSeconds: round(removed) }));
    },
  }),
  defineTool({
    name: "rollEdit",
    title: "Roll edit",
    category: "timeline",
    description: "Move the cut after a clip by deltaSeconds (positive = later): the clip gets longer by what the next one loses, so the total length and everything else stay. Limited by the footage both clips have to spare.",
    input: z.object({ elementId: z.string().optional().describe("The clip before the cut"), deltaSeconds: z.number(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Roll edit", (c) => rollEdit(c, requireElement(c.draft, id), a.deltaSeconds), { expectedVersion: a.expectedVersion }, (d) => ({ appliedDeltaSeconds: round(d) }));
    },
  }),
  defineTool({
    name: "slipClip",
    title: "Slip clip",
    category: "timeline",
    description: "Shift which part of the source plays without moving the clip on the timeline (deltaSourceSeconds; clamped to the media).",
    input: z.object({ elementId: z.string().optional(), deltaSourceSeconds: z.number(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Slip", (c) => slipElement(c, requireElement(c.draft, id), a.deltaSourceSeconds), { expectedVersion: a.expectedVersion }, (d) => ({ appliedDeltaSourceSeconds: round(d) }));
    },
  }),
  defineTool({
    name: "move",
    title: "Move",
    category: "timeline",
    description: "Move an element to a new start time and/or track. Main-track clips are reordered to the slot at `start`. Snaps to edges/markers/beats when snapping is on (override with snap).",
    input: z.object({ elementId: z.string().optional(), start: z.number().min(0).optional(), trackId: z.string().optional(), snap: z.boolean().optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Move", (c) => moveElement(c, requireElement(c.draft, id), { ...a, playheadSeconds: ctx.host.appState.playheadSeconds }), { expectedVersion: a.expectedVersion }, (r) => ({ snapped: r.snapped, start: ctx.host.project.elements[id]?.start, trackId: ctx.host.project.elements[id]?.trackId }));
    },
  }),
  defineTool({
    name: "moveElements",
    title: "Move together",
    category: "timeline",
    description: "Move several elements (default: the selection) by the same amount, as one undo step: deltaSeconds along the timeline, and dx, dy on the picture in parts of its width and height. They keep their distances. With the magnet on, main-track clips move as one run to the nearest gap and the rest go as far as they did.",
    input: z.object({
      elementIds: z.array(z.string()).min(1).optional(),
      deltaSeconds: z.number().optional(),
      dx: z.number().min(-10).max(10).optional(),
      dy: z.number().min(-10).max(10).optional(),
      time: z.number().min(0).optional().describe("Where animated positions get their keyframe (default: the playhead)"),
      expectedVersion,
    }),
    handler: (a, ctx) => {
      const ids = selectedIds(ctx, a.elementIds);
      if (a.deltaSeconds === undefined && a.dx === undefined && a.dy === undefined) throw new EditError("INVALID_ARGUMENT", "Pass deltaSeconds, dx or dy");
      return mutate(ctx, `Move ${ids.length} element${ids.length > 1 ? "s" : ""}`, (c) => {
        if (a.dx || a.dy) nudgeElements(c, ids, { x: a.dx ?? 0, y: a.dy ?? 0 }, a.time ?? ctx.host.appState.playheadSeconds);
        return a.deltaSeconds === undefined ? 0 : moveElements(c, ids, a.deltaSeconds);
      }, { expectedVersion: a.expectedVersion }, (moved) => ({ movedSeconds: round(moved) }));
    },
  }),
  defineTool({
    name: "groupClips",
    title: "Group clips",
    category: "timeline",
    description: "Put at least two elements (default: the selection) in one group, so the app selects, moves and deletes them together. Groups they were in join it whole. Tools that take elementIds still change only the elements you pass; the groupId is in each element's summary.",
    input: z.object({ elementIds: z.array(z.string()).optional(), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Group clips", (c) => groupElements(c, selectedIds(ctx, a.elementIds)), { expectedVersion: a.expectedVersion }, (groupId) => ({ groupId, elementIds: Object.values(ctx.host.project.elements).filter((el) => el.groupId === groupId).map((el) => el.id) })),
  }),
  defineTool({
    name: "ungroupClips",
    title: "Ungroup clips",
    category: "timeline",
    description: "Take apart the groups that these elements (default: the selection) are in. The elements stay where they are.",
    input: z.object({ elementIds: z.array(z.string()).optional(), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Ungroup clips", (c) => ungroupElements(c, selectedIds(ctx, a.elementIds)), { expectedVersion: a.expectedVersion }, (elementIds) => ({ elementIds })),
  }),
  defineTool({
    name: "setClipLock",
    title: "Lock clips",
    category: "timeline",
    description: "Lock or unlock single elements (default: the selection). Nothing can change or delete a locked element, and it keeps its time when other clips move; on the main track it still slides to stay without gaps. Edits to it fail with ELEMENT_LOCKED. Lock a whole track with setTrackFlags.",
    input: z.object({ elementIds: z.array(z.string()).optional(), locked: z.boolean(), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, a.locked ? "Lock clips" : "Unlock clips", (c) => setLocked(c, selectedIds(ctx, a.elementIds), a.locked), { expectedVersion: a.expectedVersion }),
  }),
  defineTool({
    name: "moveToLayer",
    title: "Move to layer",
    category: "timeline",
    description: "Move a free-track element to another lane: a specific trackId, or direction up/down/top/bottom in the stack.",
    input: z.object({ elementId: z.string().optional(), trackId: z.string().optional(), direction: z.enum(["up", "down", "top", "bottom"]).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Move to layer", (c) => moveToLayer(c, requireElement(c.draft, id), a).id, { expectedVersion: a.expectedVersion }, () => ({ trackId: ctx.host.project.elements[id].trackId, trackIndex: ctx.host.project.tracks.findIndex((t) => t.id === ctx.host.project.elements[id].trackId) }));
    },
  }),
  defineTool({
    name: "reorderClip",
    title: "Reorder clip",
    category: "timeline",
    description: "Move a main-track clip to a new index; the magnetic track re-flows.",
    input: z.object({ elementId: z.string().optional(), toIndex: z.number().int().min(0), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Reorder clip", (c) => reorderMain(c, requireElement(c.draft, id), a.toIndex), { expectedVersion: a.expectedVersion });
    },
  }),
  defineTool({
    name: "convertToOverlay",
    title: "Convert to overlay",
    category: "timeline",
    description: "Move a main-track clip to an overlay lane at the same time (or `start`); the main track closes the gap.",
    input: z.object({ elementId: z.string().optional(), start: z.number().min(0).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Convert to overlay", (c) => convertToOverlay(c, requireElement(c.draft, id), { start: a.start }), { expectedVersion: a.expectedVersion }, () => ({ trackId: ctx.host.project.elements[id].trackId }));
    },
  }),
  defineTool({
    name: "convertToMain",
    title: "Convert to main",
    category: "timeline",
    description: "Move an overlay video/image onto the main track (at index, or the slot nearest its start). Its transform resets to full-frame cover.",
    input: z.object({ elementId: z.string().optional(), index: z.number().int().min(0).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Convert to main", (c) => convertToMain(c, requireElement(c.draft, id), { index: a.index }), { expectedVersion: a.expectedVersion });
    },
  }),
  defineTool({
    name: "duplicate",
    title: "Duplicate",
    category: "timeline",
    description: "Duplicate an element (main clips: inserted right after; others: placed after the original). Several elementIds are copied as a run that keeps its distances; copies of a group are a new group.",
    input: z.object({ elementId: z.string().optional(), elementIds: elementIdsOpt, expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Duplicate", (c) => duplicateElements(c, resolveElementIds(ctx, a)), { expectedVersion: a.expectedVersion }, (ids) => ({ elementId: ids[0], elementIds: ids })),
  }),
  defineTool({
    name: "freezeFrame",
    title: "Freeze frame",
    category: "timeline",
    description: "Hold a main-track video's frame at a time (default: the playhead) for durationSeconds (default 2). The clip is split there and a still of that exact frame (speed and reverse included) is inserted, keeping the clip's look. Everything after moves later.",
    input: z.object({
      elementId: z.string().optional().describe("Video clip. Defaults to the selection, then the main clip under the playhead."),
      atSeconds: z.number().min(0).optional(),
      durationSeconds: z.number().positive().max(60).optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const project = ctx.host.project;
      if (a.expectedVersion !== undefined && a.expectedVersion !== ctx.host.session.version)
        throw new EditError("VERSION_CONFLICT", `Project changed (version ${ctx.host.session.version}, expected ${a.expectedVersion}); re-read and retry`, { currentVersion: ctx.host.session.version });
      const at = a.atSeconds ?? ctx.host.appState.playheadSeconds;
      const id = a.elementId
        ?? ctx.host.appState.selection.elementIds.find((sel) => project.elements[sel]?.type === "video")
        ?? project.tracks[0].elementIds.find((mid) => { const el = project.elements[mid]; return el.start <= at && at < el.start + el.duration; });
      if (!id) throw new EditError("INVALID_ARGUMENT", "Select a video clip or put the playhead over one");
      const el = requireElement(project, id);
      if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `Freeze frame needs a video clip; ${el.id} is ${el.type}`);
      const media = requireMedia(project, el.mediaId);
      const sourceSeconds = freezeSourceTime(project, el, at);
      // One folder per (media, time) keeps the file name readable in the media panel.
      const hash = createHash("sha1").update(JSON.stringify([media.path, sourceSeconds.toFixed(4)])).digest("hex").slice(0, 12);
      const dir = path.join(ctx.host.paths.projects, project.id, "stills", hash);
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${path.parse(media.name).name} freeze ${sourceSeconds.toFixed(2)}s.png`);
      if (!fs.existsSync(file)) {
        const tmp = `${file}.tmp.png`;
        await runFfmpeg(["-y", "-ss", sourceSeconds.toFixed(4), "-i", media.path, "-frames:v", "1", "-update", "1", tmp]);
        fs.renameSync(tmp, file);
      }
      const still = (await ctx.host.importMedia([file], { source: ctx.source })).assets[0];
      return mutate(
        ctx,
        "Freeze frame",
        (c) => {
          const target = requireElement(c.draft, id);
          if (target.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${id} is no longer a video clip`);
          return freezeFrame(c, target, at, c.draft.media[still.id], a.durationSeconds ?? DEFAULT_FREEZE_SECONDS).id;
        },
        {},
        (imageId) => ({ elementId: imageId, mediaId: still.id, sourceSeconds: round(sourceSeconds, 3) }),
      );
    },
  }),
  defineTool({
    name: "copyElements",
    title: "Copy",
    category: "timeline",
    description: "Copy elements (default: the selection) to the engine clipboard, shared by the app and agents. With cut: true they are also deleted (one undo step). Paste with pasteElements, in this or another project.",
    input: z.object({ elementIds: z.array(z.string()).optional(), cut: z.boolean().optional(), expectedVersion }),
    handler: (a, ctx) => {
      const ids = a.elementIds ?? ctx.host.appState.selection.elementIds;
      const clip = copyElements(ctx.host.project, ids);
      clipboards.set(ctx.host, clip);
      const info = { count: clip.items.length, durationSeconds: round(clipboardSpan(clip)) };
      if (!a.cut) return { ok: true, ...info };
      const n = clip.items.length;
      return { ...mutate(ctx, `Cut ${n} element${n > 1 ? "s" : ""}`, (c) => deleteElements(c, clip.items.map((i) => i.element.id)), { expectedVersion: a.expectedVersion }), ...info };
    },
  }),
  defineTool({
    name: "pasteElements",
    title: "Paste",
    category: "timeline",
    description: "Paste the clipboard at a time (default: the playhead). Main clips are inserted there as a run (splitting a clip if needed); other elements keep their spacing and go to free lanes. Media from another project comes along.",
    input: z.object({ atSeconds: z.number().min(0).optional(), expectedVersion }),
    handler: (a, ctx) => {
      const clip = clipboards.get(ctx.host);
      if (!clip) throw new EditError("INVALID_ARGUMENT", "The clipboard is empty: copy something first");
      const at = a.atSeconds ?? ctx.host.appState.playheadSeconds;
      const n = clip.items.length;
      return mutate(ctx, `Paste ${n} element${n > 1 ? "s" : ""}`, (c) => pasteElements(c, clip, at), { expectedVersion: a.expectedVersion }, (ids) => ({ elementIds: ids }));
    },
  }),
  defineTool({
    name: "delete",
    title: "Delete",
    category: "timeline",
    description: "Delete elements (default: the selection). Main-track deletions ripple when the magnet is on. Undoable.",
    input: z.object({ elementIds: z.array(z.string()).optional(), expectedVersion }),
    destructive: true,
    handler: (a, ctx) => {
      const ids = a.elementIds ?? ctx.host.appState.selection.elementIds;
      if (!ids.length) throw new EditError("INVALID_ARGUMENT", "elementIds is required (nothing is selected)");
      return mutate(ctx, `Delete ${ids.length} element${ids.length > 1 ? "s" : ""}`, (c) => deleteElements(c, ids), { expectedVersion: a.expectedVersion });
    },
  }),
  defineTool({
    name: "extractAudio",
    title: "Extract audio",
    category: "timeline",
    description: "Detach a video's audio into a linked audio element on an audio lane (the video's own audio is muted).",
    input: z.object({ elementId: z.string().optional(), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Extract audio", (c) => extractAudio(c, requireElement(c.draft, id)).id, { expectedVersion: a.expectedVersion }, (audioId) => ({ audioElementId: audioId }));
    },
  }),
  defineTool({
    name: "replaceElementMedia",
    title: "Replace media",
    category: "timeline",
    description: "Swap the media under an element (drag-to-replace), keeping its timeline slot, transform, color and effects.",
    input: z.object({ elementId: z.string().optional(), mediaId: z.string().optional(), path: z.string().optional(), expectedVersion }),
    handler: async (a, ctx) => {
      const id = element(ctx, a.elementId).id;
      const media = await mediaFrom(ctx, a);
      return mutate(ctx, `Replace media with ${media.name}`, (c) => replaceElementMedia(c, requireElement(c.draft, id), c.draft.media[media.id]), { expectedVersion: a.expectedVersion }, () => ({ mediaId: media.id }));
    },
  }),
  defineTool({
    name: "removeMedia",
    title: "Remove media",
    category: "timeline",
    description: "Remove an unused media asset from the project's media panel (one undo step).",
    input: z.object({ mediaId: z.string(), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Remove media", (c) => removeMedia(c, a.mediaId), { expectedVersion: a.expectedVersion, skipFinalize: true }, () => ({ removed: a.mediaId })),
  }),
  defineTool({
    name: "purgeUnusedMedia",
    title: "Purge unused media",
    category: "timeline",
    description: "Remove all media assets not currently used on the timeline or inside compound clips (one undo step).",
    input: z.object({ expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Purge unused media", (c) => purgeUnusedMedia(c), { expectedVersion: a.expectedVersion, skipFinalize: true }, (removed) => ({ removed, count: removed.length })),
  }),
  defineTool({
    name: "relinkMedia",
    title: "Relink media",
    category: "timeline",
    description: "Point a missing/moved media asset to a new file path (one undo step).",
    input: z.object({ mediaId: z.string(), path: z.string().min(1), expectedVersion }),
    handler: (a, ctx) => mutate(ctx, "Relink media", (c) => relinkMedia(c, a.mediaId, a.path), { expectedVersion: a.expectedVersion, skipFinalize: true }, (asset) => ({ media: asset })),
  }),
  defineTool({
    name: "renameElement",
    title: "Rename clip",
    category: "timeline",
    description: "Set or clear the display name of a timeline clip (one undo step).",
    input: z.object({ elementId: z.string().optional(), name: z.string().max(120), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, "Rename clip", (c) => renameElement(c, id, a.name), { expectedVersion: a.expectedVersion, skipFinalize: true }, (el) => ({ elementId: el.id, name: el.name }));
    },
  }),
];

/** The elements passed, else the selection. */
function selectedIds(ctx: ToolContext, ids?: string[]): string[] {
  const found = [...new Set(ids ?? ctx.host.appState.selection.elementIds)];
  if (!found.length) throw new EditError("INVALID_ARGUMENT", "elementIds is required (nothing is selected)");
  return found;
}

const clipboards = new WeakMap<EngineHost, Clipboard>();

function clipboardSpan(clip: Clipboard): number {
  return Math.max(...clip.items.map((i) => i.element.start + i.element.duration)) - clip.origin;
}
