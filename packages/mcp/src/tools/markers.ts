import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { addMarker, chapterText, removeMarker, updateMarker } from "@jamcut/core";
import { expandHome, uniquePath } from "@jamcut/engine";
import { defineTool } from "../defineTool.js";
import { expectedVersion, mutate } from "./common.js";

const markerColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #RRGGBB");
const markerKind = z.enum(["note", "chapter"]).describe("note: a reminder for you; chapter: becomes a YouTube chapter");

export const markerTools = [
  defineTool({
    name: "listMarkers",
    title: "List markers",
    category: "timeline",
    description: "Named markers and chapters on the timeline, sorted by time.",
    input: z.object({ kind: markerKind.optional() }),
    readOnly: true,
    handler: (a, ctx) => ({ markers: ctx.host.project.markers.filter((m) => !a.kind || m.kind === a.kind) }),
  }),
  defineTool({
    name: "addMarker",
    title: "Add marker",
    category: "timeline",
    description: "Add a named marker or chapter at a time (default: the playhead). A marker already at that time is updated instead.",
    input: z.object({ timeSeconds: z.number().min(0).optional(), name: z.string().max(100).optional(), kind: markerKind.optional(), color: markerColor.optional(), expectedVersion }),
    handler: (a, ctx) =>
      mutate(ctx, a.kind === "chapter" ? "Add chapter" : "Add marker", (c) => addMarker(c, { ...a, timeSeconds: a.timeSeconds ?? ctx.host.appState.playheadSeconds }).id, { expectedVersion: a.expectedVersion, skipFinalize: true }, (id) => ({ marker: ctx.host.project.markers.find((m) => m.id === id) })),
  }),
  defineTool({
    name: "updateMarker",
    title: "Update marker",
    category: "timeline",
    description: "Rename, move, recolor (null clears) or change the kind of a marker.",
    input: z.object({ markerId: z.string(), timeSeconds: z.number().min(0).optional(), name: z.string().max(100).optional(), kind: markerKind.optional(), color: markerColor.nullable().optional(), expectedVersion }),
    handler: (a, ctx) =>
      mutate(ctx, "Edit marker", (c) => updateMarker(c, a.markerId, a).id, { expectedVersion: a.expectedVersion, skipFinalize: true }, (id) => ({ marker: ctx.host.project.markers.find((m) => m.id === id) })),
  }),
  defineTool({
    name: "removeMarker",
    title: "Remove marker",
    category: "timeline",
    description: "Remove a named marker or chapter by id.",
    input: z.object({ markerId: z.string(), expectedVersion }),
    destructive: true,
    handler: (a, ctx) => mutate(ctx, "Remove marker", (c) => removeMarker(c, a.markerId), { expectedVersion: a.expectedVersion, skipFinalize: true }),
  }),
  defineTool({
    name: "exportChapters",
    title: "Export chapters",
    category: "export",
    description: "YouTube chapter text from chapter markers (\"0:00 Intro\" per line), ready to paste into a video description, with warnings for YouTube's rules (first at 0:00, at least 3, each at least 10 s). With save: true it is also written to a .txt file next to exports.",
    input: z.object({ save: z.boolean().optional(), outputDir: z.string().optional() }),
    handler: (a, ctx) => {
      const project = ctx.host.project;
      const result = chapterText(project);
      if (!a.save || !result.text) return { ok: true, ...result };
      const dir = path.resolve(expandHome(a.outputDir ?? (project.exportSettings.outputDir || ctx.host.paths.outbox)));
      fs.mkdirSync(dir, { recursive: true });
      const base = `${project.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "video"} chapters`;
      const file = uniquePath(dir, base, "txt");
      fs.writeFileSync(file, result.text + "\n");
      return { ok: true, ...result, path: file };
    },
  }),
];
