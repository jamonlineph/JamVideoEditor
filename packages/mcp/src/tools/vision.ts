import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  AspectRatioSchema,
  EditError,
  addMediaAssets,
  addMediaToTimeline,
  addSticker,
  applyEffect,
  captionText,
  EFFECTS_CATALOG,
  baselineFit,
  canvasPixelSize,
  croppedSize,
  getCatalogItem,
  reframeElement,
  requireElement,
  setCanvas,
  setKeyframe,
  setStabilization,
  setSmooth,
  smoothNeeds,
  smoothProblem,
  pictureMediaId,
  assertUnlocked,
  DEFAULT_STABILIZE_STRENGTH,
  sourceToCanvas,
  splitAt,
  stackTwoSpeakers,
  timelineTimeOfSource,
  trimElement,
  type Element,
  type MediaAsset,
  type VideoElement,
} from "@jamcut/core";
import { detectBoundaries, estimateSmooth, smoothVideo, frameSignatures, listVoices, shotsFrom, stabilizeVideo, synthesize, twoSpeakerSplit, type Box, type JobInfo, type SubjectFrame } from "@jamcut/engine";
import { defineTool, type ToolContext } from "../defineTool.js";
import { expectedVersion, hexColor, mutate, resolveElementId, round, transformInput } from "./common.js";

const box = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.001).max(1), h: z.number().min(0.001).max(1) });
const roundBox = (b: Box) => ({ x: round(b.x, 4), y: round(b.y, 4), w: round(b.w, 4), h: round(b.h, 4) });

function jobView(job: JobInfo) {
  return { jobId: job.id, kind: job.kind, status: job.status, progress: round(job.progress, 3), ...(job.message ? { message: job.message } : {}), ...(job.error ? { error: job.error } : {}), ...(job.result ? { result: job.result } : {}) };
}

/** Import a generated file (cutout, mask) as a media asset, reusing an existing one for the same path. */
async function generatedAsset(ctx: ToolContext, file: string, name: string): Promise<{ asset: MediaAsset; isNew: boolean }> {
  const existing = Object.values(ctx.host.project.media).find((m) => m.path === file);
  if (existing) return { asset: existing, isNew: false };
  const probe = await ctx.host.prober(file);
  return { asset: { id: ctx.host.ids("med"), name, path: file, importedAt: ctx.host.now(), ...probe }, isNew: true };
}

const target = {
  elementId: z.string().optional().describe("Analyze this clip's source window; times are timeline seconds"),
  mediaId: z.string().optional().describe("Analyze a whole media file; times are source seconds"),
};

/** Signatures for an element (its source window) or a whole media file, plus a time mapper. */
async function analyze(ctx: ToolContext, a: { elementId?: string; mediaId?: string }) {
  const project = ctx.host.project;
  let media: MediaAsset;
  let el: Element | undefined;
  if (a.elementId) {
    el = requireElement(project, a.elementId);
    if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}; shot detection needs a video clip`);
    media = project.media[el.mediaId];
  } else if (a.mediaId) {
    media = project.media[a.mediaId];
    if (!media) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${a.mediaId}"`);
  } else throw new EditError("INVALID_ARGUMENT", "Provide elementId or mediaId");
  if (media.kind !== "video") throw new EditError("UNSUPPORTED_MEDIA", `${media.name} is not a video`);
  const video = el?.type === "video" ? el : undefined;
  if (video && video.speed.mode !== "constant") throw new EditError("INVALID_ARGUMENT", "Shot detection on clips with speed curves is not supported; use mediaId for source times");
  const sig = await frameSignatures(media.path, media.fps ?? 30, video ? { startSeconds: video.sourceInSourceSeconds, durationSeconds: video.sourceDurationSourceSeconds } : {});
  const boundaries = detectBoundaries(sig);
  const map = (t: number) => (video ? timelineTimeOfSource(video, Math.min(t, video.sourceInSourceSeconds + video.sourceDurationSourceSeconds)) ?? t : t);
  return { sig, boundaries, map, timeBase: video ? "timeline" : "source", media, el: video };
}

const SUBJECT_EFFECTS = EFFECTS_CATALOG.filter((e) => e.data.requiresSubjectMask).map((e) => e.id) as [string, ...string[]];

export const visionTools = [
  defineTool({
    name: "detectShots",
    title: "Detect shots",
    category: "timeline",
    description: "Find shots in footage: hard cuts and dissolves (frame-accurate), with shots that look alike grouped into camera angles (same `angle` number). elementId reports timeline times; mediaId reports source times.",
    input: z.object(target),
    readOnly: true,
    handler: async (a, ctx) => {
      const r = await analyze(ctx, a);
      const shots = shotsFrom(r.sig, r.boundaries).map((s) => {
        const x = r.map(s.start);
        const y = r.map(s.end);
        return { ...s, start: round(Math.min(x, y), 3), end: round(Math.max(x, y), 3) };
      });
      return {
        timeBase: r.timeBase,
        media: r.media.name,
        shotCount: shots.length,
        angleCount: new Set(shots.map((s) => s.angle)).size,
        shots,
        dissolves: r.boundaries.dissolves.map((d) => ({ start: round(r.map(d.start), 3), end: round(r.map(d.end), 3), score: d.score })),
      };
    },
  }),
  defineTool({
    name: "detectCuts",
    title: "Detect cuts",
    category: "timeline",
    description: "Hard cuts in footage (e.g. a pre-edited clip). With splitAtCuts and an elementId, the clip is split at every cut in one undo step so each shot can be trimmed, moved or reframed on its own.",
    input: z.object({ ...target, splitAtCuts: z.boolean().optional(), expectedVersion }),
    handler: async (a, ctx) => {
      const r = await analyze(ctx, a);
      const cuts = r.boundaries.cuts.map((c) => ({ time: round(r.map(c.time), 4), score: c.score })).sort((x, y) => x.time - y.time);
      if (!a.splitAtCuts) return { timeBase: r.timeBase, media: r.media.name, cuts };
      if (!r.el) throw new EditError("INVALID_ARGUMENT", "splitAtCuts needs an elementId on the timeline");
      if (!cuts.length) return { timeBase: r.timeBase, cuts, splits: 0 };
      const id = r.el.id;
      return mutate(ctx, `Split at ${cuts.length} detected cut${cuts.length > 1 ? "s" : ""}`, (c) => splitAt(c, { times: cuts.map((x) => x.time), elementIds: [id], snap: "projectFrame" }), { expectedVersion: a.expectedVersion }, (res) => ({ timeBase: r.timeBase, cuts, splits: res.splits }));
    },
  }),
  defineTool({
    name: "applyTextToSpeech",
    title: "Text to speech",
    category: "text",
    description: "Speak a title or caption (or `text`) with a system voice (macOS, Windows or eSpeak NG on Linux) and place it as a voiceover clip at the text's start (or `start`), in one undo step. A title's duration is extended to cover the speech when needed. Lists the installed voices if `voice` is unknown.",
    input: z.object({
      elementId: z.string().optional(),
      text: z.string().max(5000).optional(),
      start: z.number().min(0).optional(),
      voice: z.string().optional(),
      rate: z.number().min(80).max(400).optional().describe("Words per minute (default about 175)"),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const project = ctx.host.project;
      const textEl = a.elementId ? requireElement(project, a.elementId) : undefined;
      if (textEl && textEl.type !== "text" && textEl.type !== "caption") throw new EditError("INVALID_ELEMENT_TYPE", `${textEl.id} is a ${textEl.type}; pass a text element or \`text\``);
      const text = a.text ?? (textEl?.type === "text" ? textEl.text : textEl?.type === "caption" ? captionText(textEl) : undefined);
      if (!text?.trim()) throw new EditError("INVALID_ARGUMENT", "Provide a text element or `text`");
      const start = a.start ?? textEl?.start ?? ctx.host.appState.playheadSeconds;
      const hash = createHash("sha1").update(JSON.stringify([text, a.voice ?? "", a.rate ?? 0])).digest("hex").slice(0, 12);
      const file = await synthesize(text, path.join(ctx.host.projectDirPath, "cache", "tts", `tts-${hash}.m4a`), { voice: a.voice, rate: a.rate });
      const probe = await ctx.host.prober(file);
      const existing = Object.values(project.media).find((m) => m.path === file);
      const asset: MediaAsset = existing ?? { id: ctx.host.ids("med"), name: `Voice: ${text.slice(0, 32)}${text.length > 32 ? "…" : ""}`, path: file, importedAt: ctx.host.now(), ...probe };
      return mutate(ctx, "Text to speech", (c) => {
        if (!existing) addMediaAssets(c, [asset]);
        const el = addMediaToTimeline(c, c.draft.media[asset.id], { start, role: "tts" });
        if (textEl?.type === "text") {
          const t = c.draft.elements[textEl.id];
          const needed = el.start + el.duration - (t.start + t.duration);
          if (needed > 0) trimElement(c, t, "right", -needed);
        }
        return el;
      }, { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id, mediaId: asset.id, durationSeconds: round(el.duration, 3), voice: a.voice ?? "system default" }));
    },
  }),
  defineTool({
    name: "ttsVoices",
    title: "TTS voices",
    category: "text",
    description: "Voices installed on this computer for applyTextToSpeech, optionally filtered by locale prefix (e.g. en, es_ES).",
    input: z.object({ locale: z.string().optional() }),
    readOnly: true,
    handler: async (a) => {
      const voices = (await listVoices()).filter((v) => !a.locale || v.locale.startsWith(a.locale));
      return { count: voices.length, voices };
    },
  }),
  defineTool({
    name: "detectSubjects",
    title: "Detect subjects",
    category: "timeline",
    description: "Faces and people (on-device: Apple Vision on macOS, ONNX models elsewhere) sampled across a clip or media file, with the primary subject per sample (largest face, else person, else salient region). Boxes are normalized to the source frame, top-left origin.",
    input: z.object({ ...target, perSecond: z.number().min(0.2).max(10).optional(), from: z.number().min(0).optional(), to: z.number().min(0).optional() }),
    readOnly: true,
    handler: async (a, ctx) => {
      const r = await ctx.host.vision.subjects(a);
      const faces = r.frames.map((f) => f.faces.length);
      return {
        timeBase: r.timeBase,
        media: r.media.name,
        samples: r.frames.length,
        maxFaces: Math.max(0, ...faces),
        framesWithFaces: faces.filter((n) => n > 0).length,
        framesWithPeople: r.frames.filter((f) => f.people.length).length,
        frames: r.frames.map((f) => ({
          time: round(f.time, 3),
          faces: f.faces.map((d) => ({ box: roundBox(d.box), confidence: round(d.confidence, 3) })),
          people: f.people.map((d) => ({ box: roundBox(d.box), confidence: round(d.confidence, 3) })),
          ...(f.salient ? { salient: { box: roundBox(f.salient.box), confidence: round(f.salient.confidence, 3) } } : {}),
          ...(f.primary ? { primary: { x: round(f.primary.x, 4), y: round(f.primary.y, 4), kind: f.primary.kind } } : {}),
        })),
      };
    },
  }),
  defineTool({
    name: "autoReframe",
    title: "Auto reframe",
    category: "transform",
    description: "Keep subjects in frame (optionally after changing aspectRatio, e.g. 16:9 footage to 9:16): each main-track video clip is framed on its primary subject, either one static position or keyframes that follow it (smoothed, with a dead zone). When two speakers are too far apart for one frame, the clip becomes a stacked split screen with each panel on one person. One undo step.",
    input: z.object({
      aspectRatio: AspectRatioSchema.optional(),
      elementIds: z.array(z.string()).optional(),
      mode: z.enum(["follow", "static"]).optional(),
      splitTwoSpeakers: z.boolean().optional(),
      perSecond: z.number().min(0.5).max(10).optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const clips = ctx.host.vision.reframeTargets(a.elementIds);
      if (!clips.length) throw new EditError("INVALID_ARGUMENT", "No video clips to reframe");
      const analyses: { id: string; frames: SubjectFrame[] }[] = [];
      for (const clip of clips) analyses.push({ id: clip.id, frames: (await ctx.host.vision.subjects({ elementId: clip.id, perSecond: a.perSecond ?? 2 })).frames });
      const mode = a.mode ?? "follow";
      return mutate(ctx, `Auto reframe${a.aspectRatio ? ` to ${a.aspectRatio}` : ""}`, (c) => {
        if (a.aspectRatio) setCanvas(c, { aspectRatio: a.aspectRatio });
        const canvas = canvasPixelSize(c.draft.canvas);
        return analyses.map(({ id, frames }) => {
          const el = c.draft.elements[id] as VideoElement;
          const samples = frames.filter((f) => f.primary).map((f) => ({ time: f.time, x: f.primary!.x, y: f.primary!.y }));
          if (!samples.length) return { elementId: id, result: "skipped", reason: "no face, person or salient subject found" };
          if (a.splitTwoSpeakers !== false) {
            const media = c.draft.media[el.mediaId];
            const cover = baselineFit(canvas, croppedSize({ width: media.width ?? canvas.width, height: media.height ?? canvas.height }, el.crop), "cover");
            const split = twoSpeakerSplit(frames, Math.min(1, canvas.width / (cover.width * el.transform.scale)));
            if (split) {
              const r = stackTwoSpeakers(c, el, split.a, split.b);
              return { elementId: id, result: "stack2", panels: r.panelIds, speakersAt: [round(split.a, 3), round(split.b, 3)] };
            }
          }
          const r = reframeElement(c, el, samples, mode);
          const kinds = frames.map((f) => f.primary?.kind).filter(Boolean);
          return { elementId: id, result: r.keyframes ? "follow" : "static", keyframes: r.keyframes, x: round(r.x, 4), y: round(r.y, 4), subject: kinds.includes("face") ? "face" : kinds.includes("person") ? "person" : "salient region" };
        });
      }, { expectedVersion: a.expectedVersion }, (results) => ({ clips: results, canvas: ctx.host.project.canvas }));
    },
  }),
  defineTool({
    name: "trackObject",
    title: "Track object",
    category: "timeline",
    description: "Follow something through footage (Apple Vision tracking on macOS; patch matching elsewhere, which follows position but not size changes). Start from `box` (normalized source frame, top-left origin), or `target` face / person (largest at the start) / subject (most salient region). For anything else (\"the red mug\"), look at the first frame with captureSourceFrames and pass its box. With attachElementId (e.g. a sticker or text), that element gets x/y keyframes so it follows the object.",
    input: z.object({
      ...target,
      target: z.enum(["face", "person", "subject", "box"]).optional(),
      box: box.optional(),
      from: z.number().min(0).optional(),
      to: z.number().min(0).optional(),
      perSecond: z.number().min(2).max(30).optional(),
      attachElementId: z.string().optional(),
      offset: z.object({ x: z.number(), y: z.number() }).optional().describe("Canvas offset (normalized) from the object center for the attached element"),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      let start: Box | undefined = a.box;
      if (!start) {
        const kind = a.target ?? "subject";
        if (kind === "box") throw new EditError("INVALID_ARGUMENT", "target box needs `box`");
        const probe = await ctx.host.vision.subjects({ elementId: a.elementId, mediaId: a.mediaId, perSecond: 0.2, from: a.from, to: (a.from ?? 0) + 0.2 });
        const f = probe.frames[0];
        const pick = (list: { box: Box }[]) => [...list].sort((x, y) => y.box.w * y.box.h - x.box.w * x.box.h)[0]?.box;
        start = kind === "face" ? pick(f?.faces ?? []) : kind === "person" ? pick(f?.people ?? []) : f?.salient?.box ?? pick(f?.people ?? []) ?? pick(f?.faces ?? []);
        if (!start) throw new EditError("INVALID_ARGUMENT", `No ${kind} found at the start of the range; pass a box instead`);
      }
      const r = await ctx.host.vision.track({ elementId: a.elementId, mediaId: a.mediaId, box: start, perSecond: a.perSecond, from: a.from, to: a.to });
      const step = Math.max(1, Math.ceil(r.frames.length / 60));
      const summary = {
        timeBase: r.timeBase,
        lost: r.lost,
        samples: r.frames.length,
        startBox: roundBox(start),
        path: r.frames.filter((_, i) => i % step === 0).map((f) => ({ time: round(f.time, 3), box: roundBox(f.box), confidence: round(f.confidence, 2) })),
      };
      if (!a.attachElementId) return summary;
      if (!r.el || r.el.type !== "video") throw new EditError("INVALID_ARGUMENT", "attachElementId needs an elementId target on the timeline");
      const clipId = r.el.id;
      return mutate(ctx, "Attach to tracked object", (c) => {
        const clip = c.draft.elements[clipId] as VideoElement;
        const follower = requireElement(c.draft, a.attachElementId!);
        if (!("transform" in follower)) throw new EditError("INVALID_ELEMENT_TYPE", `${follower.id} (${follower.type}) cannot be positioned`);
        let n = 0;
        for (const f of r.frames) {
          if (f.time < follower.start - 1e-6 || f.time > follower.start + follower.duration + 1e-6) continue;
          const p = sourceToCanvas(c.draft, clip, f.box.x + f.box.w / 2, f.box.y + f.box.h / 2, f.time);
          setKeyframe(c, follower, { property: "x", time: f.time, value: p.x + (a.offset?.x ?? 0) });
          setKeyframe(c, follower, { property: "y", time: f.time, value: p.y + (a.offset?.y ?? 0) });
          n++;
        }
        if (!n) throw new EditError("INVALID_RANGE", `The tracked range does not overlap ${follower.id} on the timeline`);
        return n;
      }, { expectedVersion: a.expectedVersion }, (n) => ({ ...summary, attachedKeyframes: n }));
    },
  }),
  defineTool({
    name: "addStickerFromCutout",
    title: "Sticker from cutout",
    category: "timeline",
    description: "Cut a person or the main subject out of one frame (on-device: Apple Vision on macOS, ONNX models elsewhere) and add it as a sticker. By default it is placed where the subject was and at the same size, at the frame's time for 3 s. `point` (normalized source frame) picks one subject when there are several.",
    input: z.object({
      ...target,
      time: z.number().min(0).optional().describe("Timeline seconds for an element; source seconds for media"),
      kind: z.enum(["person", "subject"]).optional(),
      point: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
      start: z.number().min(0).optional(),
      duration: z.number().positive().max(600).optional(),
      transform: transformInput.optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const cut = await ctx.host.vision.cutout(a);
      const { asset, isNew } = await generatedAsset(ctx, cut.path, `Cutout: ${cut.media.name} @ ${cut.sourceSeconds.toFixed(2)}s`);
      const clip = cut.el?.type === "video" ? cut.el : undefined;
      const start = a.start ?? (clip ? timelineTimeOfSource(clip, cut.sourceSeconds) ?? clip.start : ctx.host.appState.playheadSeconds);
      return mutate(ctx, "Sticker from cutout", (c) => {
        if (isNew) addMediaAssets(c, [asset]);
        let placement: { x: number; y: number; scale: number } | undefined;
        if (clip && cut.box && !a.transform) {
          const el = c.draft.elements[clip.id] as VideoElement;
          const p = sourceToCanvas(c.draft, el, cut.box.x + cut.box.w / 2, cut.box.y + cut.box.h / 2, start);
          const canvas = canvasPixelSize(c.draft.canvas);
          const contain = baselineFit(canvas, { width: cut.width, height: cut.height }, "contain");
          placement = { x: p.x, y: p.y, scale: Math.max(0.05, (cut.box.w * p.pxPerSourceWidth) / contain.width) };
        }
        return addSticker(c, { cutoutMaskId: asset.id, start, duration: a.duration ?? 3, name: asset.name, transform: a.transform ?? placement ?? { scale: 0.5 } });
      }, { expectedVersion: a.expectedVersion }, (el) => ({ elementId: el.id, mediaId: asset.id, cutout: { width: cut.width, height: cut.height, ...(cut.box ? { sourceBox: roundBox(cut.box) } : {}) } }));
    },
  }),
  defineTool({
    name: "applySubjectEffect",
    title: "Subject effect",
    category: "color",
    description: "Effects that follow a person or the main subject frame by frame: background_blur, subject_glow, outline, inner_glow, subject_light_rays, subject_sparkles, scribble, subject_pulse, subject_shake, subject_float, clone_slide, color_echo, negative_flash or amplify (listCatalog kind effects, query subject, shows their params). Moving effects fill the place behind the subject. Change one later with applyEffect and its instanceId. Masks are computed on-device (Apple Vision on macOS; ONNX models elsewhere, on keyframes about 8 to 15 times a second with blending between) for the clip's source window (a background job; cached). One undo step when it lands.",
    input: z.object({
      elementId: z.string(),
      effectId: z.enum(SUBJECT_EFFECTS),
      kind: z.enum(["person", "subject"]).optional(),
      intensity: z.number().min(0).max(100).optional(),
      color: hexColor.optional(),
      radius: z.number().min(0).max(100).optional(),
      width: z.number().min(0).max(100).optional(),
      params: z.record(z.string(), z.union([z.number(), hexColor])).optional().describe("Any other setting of the effect"),
      waitSeconds: z.number().min(0).max(1800).optional(),
    }),
    handler: async (a, ctx) => {
      getCatalogItem("effects", a.effectId);
      const host = ctx.host;
      const el = requireElement(host.project, a.elementId);
      if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}; subject effects need a video clip`);
      const kind = a.kind ?? "person";
      const job = host.jobs.start("subject_effect", async (j) => {
        const mask = await host.vision.subjectMask(host.project.elements[el.id] as VideoElement, kind, j);
        const { asset, isNew } = await generatedAsset(ctx, mask.path, `Subject mask (${kind}): ${host.project.media[el.mediaId].name}`);
        const params: Record<string, number | string> = { ...a.params, maskStartSourceSeconds: mask.startSourceSeconds };
        if (a.color) params.color = a.color;
        if (a.radius !== undefined) params.radius = a.radius;
        if (a.width !== undefined) params.width = a.width;
        const res = host.mutate(`Subject effect ${a.effectId}`, ctx.source, (c) => {
          if (isNew) addMediaAssets(c, [asset]);
          return applyEffect(c, c.draft.elements[el.id], { effectId: a.effectId, intensity: a.intensity ?? 100, params, subjectMaskId: asset.id });
        });
        return { elementId: el.id, effect: res.result, maskMediaId: asset.id, maskFrames: mask.frames, version: res.version, undoLabel: res.label };
      }, { projectId: host.projectId });
      return jobView(await host.jobs.wait(job.id, (a.waitSeconds ?? 120) * 1000));
    },
  }),
  defineTool({
    name: "stabilizeClip",
    title: "Stabilize clip",
    category: "color",
    description: "Smooth out camera shake in a video clip. Runs FFmpeg's two-pass vid.stab (deshake where vid.stab is missing) on the clip's source as a background job, then draws the clip from the stabilized copy (one undo step; audio and timing are unchanged). strength 0..100 (default 50) trades smoothness for crop. off: true goes back to the original.",
    input: z.object({
      elementId: z.string().optional(),
      strength: z.number().min(0).max(100).optional(),
      off: z.boolean().optional(),
      waitSeconds: z.number().min(0).max(1800).optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const host = ctx.host;
      const id = a.elementId ?? host.appState.selection.elementIds[0];
      if (!id) throw new EditError("INVALID_ARGUMENT", "Select a video clip or pass elementId");
      const el = requireElement(host.project, id);
      if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}; stabilization needs a video clip`);
      if (a.off) return mutate(ctx, "Stabilize off", (c) => setStabilization(c, c.draft.elements[id], undefined), { expectedVersion: a.expectedVersion }, () => ({ elementId: id, stabilized: false }));
      if (a.expectedVersion !== undefined && a.expectedVersion !== host.session.version) throw new EditError("VERSION_CONFLICT", `Project changed (version ${host.session.version}, expected ${a.expectedVersion}); re-read and retry`, { currentVersion: host.session.version });
      const strength = a.strength ?? DEFAULT_STABILIZE_STRENGTH;
      const media = host.project.media[el.mediaId];
      const job = host.jobs.start("stabilize", async (j) => {
        const out = await stabilizeVideo(media, strength, path.join(host.projectDirPath, "cache", "stabilized"), j);
        const { asset, isNew } = await generatedAsset(ctx, out.path, `Stabilized: ${media.name}`);
        const current = host.project.elements[id];
        if (!current || current.type !== "video") throw new EditError("ELEMENT_NOT_FOUND", `The clip ${id} was deleted while it was being stabilized`);
        const res = host.mutate(`Stabilize ${media.name}`, ctx.source, (c) => {
          if (isNew) addMediaAssets(c, [asset]);
          setStabilization(c, c.draft.elements[id], { strength, mediaId: asset.id });
        });
        return { elementId: id, stabilizedMediaId: asset.id, strength, method: out.method, cached: out.cached, version: res.version, undoLabel: res.label };
      }, { projectId: host.projectId });
      return jobView(await host.jobs.wait(job.id, (a.waitSeconds ?? 120) * 1000));
    },
  }),
  defineTool({
    name: "smoothSlowMotion",
    title: "Smooth slow motion",
    category: "transform",
    description: "Make a slowed-down video clip play smoothly: new frames are made from the movement between the old ones, for the part of the source that plays below 1x. A slow background job (a few frames a second at 1080p); the clip plays as before until it lands as one undo step. estimate: true only reports about how many seconds and bytes it takes here. off: true goes back to the original frames. Run it again after making the clip slower or longer. Stabilizing afterwards removes it.",
    input: z.object({
      elementId: z.string().optional(),
      estimate: z.boolean().optional(),
      off: z.boolean().optional(),
      waitSeconds: z.number().min(0).max(1800).optional(),
      expectedVersion,
    }),
    handler: async (a, ctx) => {
      const host = ctx.host;
      const id = resolveElementId(ctx, a.elementId);
      const el = requireElement(host.project, id);
      if (el.type !== "video") throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is a ${el.type}; smooth slow motion needs a video clip`);
      if (a.off) return mutate(ctx, "Smooth slow motion off", (c) => setSmooth(c, c.draft.elements[id], undefined), { expectedVersion: a.expectedVersion }, () => ({ elementId: id, smooth: false }));
      if (a.expectedVersion !== undefined && a.expectedVersion !== host.session.version) throw new EditError("VERSION_CONFLICT", `Project changed (version ${host.session.version}, expected ${a.expectedVersion}); re-read and retry`, { currentVersion: host.session.version });
      const media = host.project.media[pictureMediaId(el)];
      const needs = smoothNeeds(host.project, el);
      const problem = smoothProblem(el, needs, media);
      if (problem || !needs) throw new EditError("INVALID_ARGUMENT", problem ?? "Nothing to smooth");
      if (a.estimate) return { elementId: id, fps: needs.fps, ...(await estimateSmooth(media, needs)) };
      assertUnlocked(host.project, el);
      const job = host.jobs.start("smooth", async (j) => {
        const out = await smoothVideo(media, needs, path.join(host.projectDirPath, "cache", "smooth"), j);
        const { asset, isNew } = await generatedAsset(ctx, out.path, `Smooth: ${host.project.media[el.mediaId]?.name ?? media.name}`);
        const current = host.project.elements[id];
        if (!current || current.type !== "video") throw new EditError("ELEMENT_NOT_FOUND", `The clip ${id} was deleted while its frames were being made`);
        if (pictureMediaId(current) !== media.id) throw new EditError("INVALID_ARGUMENT", "The clip got another picture while its frames were being made; try again");
        const res = host.mutate("Smooth slow motion", ctx.source, (c) => {
          if (isNew) addMediaAssets(c, [asset]);
          setSmooth(c, c.draft.elements[id], { mediaId: asset.id, fromSourceSeconds: needs.fromSourceSeconds, toSourceSeconds: needs.toSourceSeconds, fps: needs.fps });
        });
        return { elementId: id, smoothMediaId: asset.id, fps: needs.fps, cached: out.cached, version: res.version, undoLabel: res.label };
      }, { projectId: host.projectId });
      return jobView(await host.jobs.wait(job.id, (a.waitSeconds ?? 120) * 1000));
    },
  }),
  defineTool({
    name: "jobStatus",
    title: "Job status",
    category: "project",
    description: "Status, progress and result of any background job by id (stabilizeClip, applySubjectEffect, ...). waitSeconds blocks until it finishes or the wait elapses.",
    input: z.object({ jobId: z.string(), waitSeconds: z.number().min(0).max(600).optional() }),
    readOnly: true,
    handler: async (a, ctx) => jobView(a.waitSeconds ? await ctx.host.jobs.wait(a.jobId, a.waitSeconds * 1000) : ctx.host.jobs.get(a.jobId)),
  }),
];
