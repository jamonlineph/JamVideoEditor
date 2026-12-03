import { z } from "zod";
import { EditError, createMulticam, deleteElements, mainTrack, requireElement, switchAngle, type Element } from "@jamcut/core";
import { syncRecordings, type JobInfo } from "@jamcut/engine";
import { defineTool, type ToolContext } from "../defineTool.js";
import { expectedVersion, mutate, round } from "./common.js";

/** Above this, an audio match is clear enough to trust without a look. */
const RELIABLE = 2.5;

function jobView(job: JobInfo) {
  return { jobId: job.id, kind: job.kind, status: job.status, progress: round(job.progress, 3), ...(job.message ? { message: job.message } : {}), ...(job.error ? { error: job.error } : {}), ...(job.result ? { result: job.result } : {}) };
}

function mediaFor(ctx: ToolContext, mediaId: string) {
  const media = ctx.host.project.media[mediaId];
  if (!media) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${mediaId}"`);
  return media;
}

/** Offsets of each file on the first file's clock, by matching their sound. */
async function sync(ctx: ToolContext, mediaIds: string[], signal?: AbortSignal) {
  const files = mediaIds.map((id) => {
    const m = mediaFor(ctx, id);
    if (!m.hasAudio) throw new EditError("UNSUPPORTED_MEDIA", `${m.name} has no audio, so it cannot be synced by sound; pass its offsetSeconds`);
    return m.path;
  });
  const offsets = await syncRecordings(files, { signal });
  return mediaIds.map((mediaId, i) => {
    const { offsetSeconds, confidence } = offsets[i];
    return { mediaId, name: ctx.host.project.media[mediaId].name, offsetSeconds: round(offsetSeconds, 4), confidence: i === 0 ? null : round(confidence, 2), reliable: i === 0 || confidence >= RELIABLE };
  });
}

function unreliableWarning(rows: { name: string; reliable: boolean }[]) {
  const weak = rows.filter((r) => !r.reliable).map((r) => r.name);
  return weak.length ? [`The sound match is weak for ${weak.join(", ")}: check the sync by eye and pass offsetSeconds if it is off.`] : [];
}

const angleInput = z.object({
  mediaId: z.string(),
  offsetSeconds: z.number().optional().describe("Clock time of the file's first frame. Omit on every angle to sync by sound."),
  label: z.string().max(40).optional(),
});

export const multicamTools = [
  defineTool({
    name: "syncByAudio",
    title: "Sync by audio",
    category: "timeline",
    description: "Line up recordings of the same event (camera angles, a separate recorder) by matching their sound. Returns each file's offsetSeconds on the first file's clock (negative: it started earlier) with a confidence (about 1 = no match, above 2.5 is reliable). Runs as a background job; waitSeconds (default 120) blocks for the result.",
    input: z.object({
      mediaIds: z.array(z.string()).min(2).max(17),
      waitSeconds: z.number().min(0).max(1800).optional(),
    }),
    readOnly: true,
    handler: async (a, ctx) => {
      a.mediaIds.forEach((id) => mediaFor(ctx, id));
      const job = ctx.host.jobs.start("syncByAudio", async (j) => {
        j.progress(0, "Matching sound");
        const files = await sync(ctx, a.mediaIds, j.signal);
        return { files, warnings: unreliableWarning(files) };
      }, { projectId: ctx.host.projectId });
      return jobView(await ctx.host.jobs.wait(job.id, (a.waitSeconds ?? 120) * 1000));
    },
  }),
  defineTool({
    name: "createMulticam",
    title: "Create multicam clip",
    category: "timeline",
    description: "Make a multicam clip from 2-16 synced camera angles: the first angle goes on the main track (its own sound muted) with one shared audio track under it, over the stretch every angle covers. Cut between angles with switchAngle. Give angles (mediaIds, with offsetSeconds from syncByAudio) or elementIds (clips to replace, in angle order). Without offsets the angles (and audio) are synced by sound first, as a background job (waitSeconds, default 120). audio: a separate recording to hear throughout (default: the first angle's sound).",
    input: z.object({
      name: z.string().max(80).optional(),
      angles: z.array(angleInput).min(2).max(16).optional(),
      elementIds: z.array(z.string()).min(2).max(16).optional().describe("Video clips to turn into angles; they are replaced by the multicam clip"),
      audio: z.object({ mediaId: z.string(), offsetSeconds: z.number().optional() }).optional(),
      waitSeconds: z.number().min(0).max(1800).optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const host = ctx.host;
      const project = host.project;
      let angles = a.angles;
      let replace: string[] = [];
      let index: number | undefined;
      if (a.elementIds) {
        if (angles) throw new EditError("INVALID_ARGUMENT", "Pass angles or elementIds, not both");
        const els = a.elementIds.map((id) => requireElement(project, id));
        for (const el of els) if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}; angles must be video clips`);
        angles = els.map((el) => ({ mediaId: (el as Extract<Element, { type: "video" }>).mediaId }));
        const main = mainTrack(project).elementIds;
        const positions = a.elementIds.map((id) => main.indexOf(id)).filter((i) => i >= 0);
        if (positions.length) index = Math.min(...positions);
        replace = els.flatMap((el) => (el.type === "video" && el.linkedAudioId && project.elements[el.linkedAudioId] ? [el.id, el.linkedAudioId] : [el.id]));
      }
      if (!angles) throw new EditError("INVALID_ARGUMENT", "Pass angles or elementIds");
      if (new Set(angles.map((x) => x.mediaId)).size !== angles.length) throw new EditError("INVALID_ARGUMENT", "Each angle must be a different file");
      angles.forEach((x) => mediaFor(ctx, x.mediaId));
      if (a.audio) mediaFor(ctx, a.audio.mediaId);
      const given = angles.filter((x) => x.offsetSeconds !== undefined).length;
      if (given && given !== angles.length) throw new EditError("INVALID_ARGUMENT", "Give offsetSeconds for every angle or for none (to sync by sound)");
      if (given && a.audio && a.audio.offsetSeconds === undefined) throw new EditError("INVALID_ARGUMENT", "The angles have offsets, so the audio needs offsetSeconds too");
      if (a.expectedVersion !== undefined && a.expectedVersion !== host.session.version) throw new EditError("VERSION_CONFLICT", `Project changed (version ${host.session.version}, expected ${a.expectedVersion}); re-read and retry`, { currentVersion: host.session.version });

      const build = (offsets: number[], audioOffset: number | undefined, warnings: string[]) => {
        const res = mutate(ctx, "Create multicam", (c) => {
          if (replace.length) deleteElements(c, replace.filter((id) => c.draft.elements[id]));
          return createMulticam(c, {
            name: a.name,
            angles: angles!.map((x, i) => ({ mediaId: x.mediaId, offsetSeconds: offsets[i], ...(x.label ? { label: x.label } : {}) })),
            ...(a.audio ? { audio: { mediaId: a.audio.mediaId, offsetSeconds: audioOffset! } } : {}),
            ...(index !== undefined ? { index } : {}),
          });
        }, {}, (r) => ({ ...r, angles: angles!.map((x, i) => ({ mediaId: x.mediaId, offsetSeconds: round(offsets[i], 4) })) }));
        return warnings.length ? { ...res, warnings: [...((res as { warnings?: string[] }).warnings ?? []), ...warnings] } : res;
      };

      if (given) return build(angles.map((x) => x.offsetSeconds!), a.audio?.offsetSeconds, []);
      const ids = [...angles.map((x) => x.mediaId), ...(a.audio && !angles.some((x) => x.mediaId === a.audio!.mediaId) ? [a.audio.mediaId] : [])];
      const job = host.jobs.start("createMulticam", async (j) => {
        j.progress(0, "Syncing by sound");
        const rows = await sync(ctx, ids, j.signal);
        const at = (id: string) => rows.find((r) => r.mediaId === id)!.offsetSeconds;
        return build(angles!.map((x) => at(x.mediaId)), a.audio ? at(a.audio.mediaId) : undefined, unreliableWarning(rows));
      }, { projectId: host.projectId });
      return jobView(await host.jobs.wait(job.id, (a.waitSeconds ?? 120) * 1000));
    },
  }),
  defineTool({
    name: "switchAngle",
    title: "Switch angle",
    category: "timeline",
    description: "Cut a multicam clip to another camera angle at timeSeconds (default: the playhead), keeping sync. With untilSeconds only that stretch changes; otherwise the rest of that piece does. elementId defaults to the multicam piece under the time.",
    input: z.object({
      angle: z.number().int().min(0).describe("Angle index (0 = first) as listed in the project's multicams"),
      timeSeconds: z.number().min(0).optional(),
      untilSeconds: z.number().min(0).optional(),
      elementId: z.string().optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const project = ctx.host.project;
      const time = a.timeSeconds ?? ctx.host.appState.playheadSeconds;
      const id = a.elementId ?? mainTrack(project).elementIds.find((eid) => {
        const el = project.elements[eid];
        return el?.type === "video" && el.multicam && time >= el.start - 1e-6 && time < el.start + el.duration - 1e-6;
      });
      if (!id) throw new EditError("ELEMENT_NOT_FOUND", `No multicam clip at ${round(time, 3)} s; pass elementId`);
      const el = requireElement(project, id);
      if (el.type !== "video" || !el.multicam) throw new EditError("INVALID_ELEMENT_TYPE", `${id} is not part of a multicam clip`);
      return mutate(ctx, "Switch angle", (c) => switchAngle(c, c.draft.elements[id], a.angle, time, a.untilSeconds), { expectedVersion: a.expectedVersion }, (ids) => ({ elementIds: ids }));
    },
  }),
];
