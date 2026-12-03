import { z } from "zod";
import { EditError, allElements, speakerName } from "@jamcut/core";
import { defineTool, type ToolContext } from "../defineTool.js";
import { round } from "./common.js";
import { jobView, mediaTargets } from "./transcript.js";

/** Given media, a clip's media, or every timeline clip with sound (any track, inside compound clips too). */
function speechMedia(ctx: ToolContext, a: { mediaIds?: string[]; elementId?: string }): string[] {
  if (a.mediaIds?.length || a.elementId) return mediaTargets(ctx, a);
  const project = ctx.host.project;
  const ids = new Set<string>();
  for (const el of allElements(project)) if ((el.type === "video" || el.type === "audio") && project.media[el.mediaId]?.hasAudio) ids.add(el.mediaId);
  if (!ids.size) throw new EditError("INVALID_ARGUMENT", "No clip with sound on the timeline; pass mediaIds");
  return [...ids];
}

export const speakerTools = [
  defineTool({
    name: "diarizeSpeakers",
    title: "Find speakers",
    category: "text",
    description:
      "Work out who speaks when (speaker diarization), on this computer: voices are compared with a speaker-embedding model (WeSpeaker CAM++, about 29 MB, downloaded once on first use) and grouped. The same person gets the same number across all the files given. Transcript words get a speaker, so get_transcript shows [Speaker 1] lines and generated captions break at speaker changes. Default: every clip with sound on the timeline. Pass numSpeakers when you know how many people talk: it is more reliable than the automatic count. Returns a job; waitSeconds (default 300) blocks until done.",
    input: z.object({
      mediaIds: z.array(z.string()).optional(),
      elementId: z.string().optional(),
      numSpeakers: z.number().int().min(1).max(20).optional(),
      threshold: z.number().min(0).max(1).optional().describe("How alike two voices must be to count as one person (0 to 1, default 0.4). Raise it to split more, lower it to merge more."),
      waitSeconds: z.number().min(0).max(1800).optional(),
    }),
    handler: async (a, ctx) => {
      const job = ctx.host.speakers.start(speechMedia(ctx, a), { numSpeakers: a.numSpeakers, threshold: a.threshold });
      return jobView(await ctx.host.jobs.wait(job.id, (a.waitSeconds ?? 300) * 1000));
    },
  }),
  defineTool({
    name: "getSpeakers",
    title: "Get speakers",
    category: "text",
    description: "The speakers found by diarizeSpeakers: each speaker's name, how long they talk, and (with mediaId) their turns in that file in source seconds.",
    input: z.object({ mediaId: z.string().optional() }),
    readOnly: true,
    handler: (a, ctx) => {
      const maps = ctx.host.speakers.maps();
      const names = ctx.host.speakers.names();
      const talk = new Map<number, number>();
      for (const m of Object.values(maps)) for (const t of m.turns) talk.set(t.speaker, (talk.get(t.speaker) ?? 0) + t.end - t.start);
      const speakers = [...talk.entries()].sort((x, y) => x[0] - y[0]).map(([speaker, seconds]) => ({ speaker, name: speakerName(names, speaker), talkSeconds: round(seconds, 1) }));
      const media = Object.values(maps).map((m) => ({ mediaId: m.mediaId, name: ctx.host.project.media[m.mediaId]?.name, turns: m.turns.length }));
      if (!a.mediaId) return { speakers, media };
      const map = maps[a.mediaId];
      return { speakers, mediaId: a.mediaId, turns: (map?.turns ?? []).map((t) => ({ speaker: t.speaker, name: speakerName(names, t.speaker), start: round(t.start, 2), end: round(t.end, 2) })) };
    },
  }),
  defineTool({
    name: "renameSpeaker",
    title: "Rename speaker",
    category: "text",
    description: "Give a speaker a name (\"Speaker 2\" becomes \"Maria\") in the transcript and captions of this project. An empty name goes back to the number.",
    input: z.object({ speaker: z.number().int().min(1), name: z.string().max(40) }),
    handler: (a, ctx) => {
      const names = ctx.host.speakers.rename(a.speaker, a.name);
      return { speaker: a.speaker, name: speakerName(names, a.speaker) };
    },
  }),
];
