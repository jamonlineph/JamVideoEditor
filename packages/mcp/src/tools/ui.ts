import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ACTION_GROUPS, buildAudioPlan, changeShortcut, compositionDuration, EditError, resetShortcut, SHORTCUT_MAPS, shortcutKeys, shortcutProblem, type Action } from "@jamcut/core";
import { decodePcm, MIX_SAMPLE_RATE, renderAudioMix, speechAvailable, visionAvailable, whisperAvailable, writeWav } from "@jamcut/engine";
import { defineTool, type ToolContext } from "../defineTool.js";
import { round } from "./common.js";

const ACTIONS = Object.keys(SHORTCUT_MAPS.edits.keys) as [Action, ...Action[]];

const playbackMixes = new Map<string, Promise<void>>();

/** Tools the desktop app uses for playback and drawing (agents can use them too). */
export const uiTools = [
  defineTool({
    name: "previewAudio",
    title: "Preview audio",
    category: "audio",
    description: "Render the timeline's audio mix (volumes, fades, ducking, speed) to a cached WAV. Omit the range for the whole timeline.",
    input: z.object({ startSeconds: z.number().min(0).optional(), durationSeconds: z.number().positive().max(8).optional() }),
    readOnly: true,
    handler: async (a, ctx) => {
      const host = ctx.host;
      const dir = path.join(host.projectDirPath, "cache", "playback");
      fs.mkdirSync(dir, { recursive: true });
      const { project } = host;
      const { version } = host.session;
      const windowed = a.startSeconds !== undefined || a.durationSeconds !== undefined;
      const end = compositionDuration(project);
      const startSeconds = Math.min(end, Math.round((a.startSeconds ?? 0) * MIX_SAMPLE_RATE) / MIX_SAMPLE_RATE);
      const endSeconds = windowed ? Math.min(end, startSeconds + (a.durationSeconds ?? 4)) : end;
      const plan = buildAudioPlan(project);
      const files = [...new Set(plan.map((clip) => clip.path))].map((source) => {
        const stat = fs.statSync(source, { throwIfNoEntry: false });
        return [source, stat?.size, stat?.mtimeMs];
      });
      const key = createHash("sha256").update(JSON.stringify([plan, files, startSeconds, endSeconds])).digest("hex");
      const prefix = windowed ? "window-" : "mix-";
      const file = path.join(dir, `${prefix}${key}.wav`);
      if (!fs.existsSync(file)) {
        let pending = playbackMixes.get(file);
        if (!pending) {
          pending = renderAudioMix(project, {
            startSeconds, endSeconds, playbackWindow: windowed,
            ...(windowed ? { concurrency: 2 } : {}),
          }).then((mix) => {
            const tmp = `${file}.part`;
            try {
              writeWav(tmp, mix.samples, mix.sampleRate, 2);
              fs.renameSync(tmp, file);
            } finally {
              fs.rmSync(tmp, { force: true });
            }
            // Bound the on-disk window cache independently of legacy full-timeline mixes.
            const old = fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith(".wav"))
              .map((f) => path.join(dir, f)).filter((f) => f !== file)
              .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(windowed ? 23 : 3);
            for (const f of old) fs.rmSync(f, { force: true });
          }).finally(() => playbackMixes.delete(file));
          playbackMixes.set(file, pending);
        }
        await pending;
      } else {
        const now = new Date();
        fs.utimesSync(file, now, now);
      }
      const seconds = (fs.statSync(file).size - 44) / (MIX_SAMPLE_RATE * 2 * 4);
      return { path: file, projectId: project.id, version, startSeconds, durationSeconds: round(seconds, 3) };
    },
  }),
  defineTool({
    name: "waveform",
    title: "Waveform",
    category: "audio",
    description: "Peak levels (0..1) of a media file's audio at pointsPerSecond, for drawing waveforms. Cached per media.",
    input: z.object({ mediaId: z.string(), pointsPerSecond: z.number().int().min(10).max(200).optional() }),
    readOnly: true,
    handler: async (a, ctx) => {
      const media = ctx.host.project.media[a.mediaId];
      if (!media) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${a.mediaId}"`);
      if (!media.hasAudio) return { mediaId: a.mediaId, pointsPerSecond: a.pointsPerSecond ?? 50, peaks: [] };
      const pps = a.pointsPerSecond ?? 50;
      const dir = path.join(ctx.host.projectDirPath, "cache", "waveforms");
      fs.mkdirSync(dir, { recursive: true });
      const key = createHash("sha1").update(`${media.path}|${media.sizeBytes}|${pps}`).digest("hex").slice(0, 16);
      const file = path.join(dir, `${key}.json`);
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
      const rate = 8000;
      const pcm = await decodePcm(media.path, { sampleRate: rate, channels: 1 });
      const step = Math.max(1, Math.round(rate / pps));
      const peaks: number[] = [];
      for (let i = 0; i < pcm.length; i += step) {
        let m = 0;
        for (let j = i; j < Math.min(pcm.length, i + step); j++) m = Math.max(m, Math.abs(pcm[j]));
        peaks.push(Math.round(Math.min(1, m) * 1000) / 1000);
      }
      const result = { mediaId: a.mediaId, pointsPerSecond: pps, peaks };
      fs.writeFileSync(file, JSON.stringify(result));
      return result;
    },
  }),
];

function workspaceFile(ctx: ToolContext, file: string): string {
  const inside = path.relative(ctx.host.paths.root, file);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside) || !fs.existsSync(file)) throw new EditError("INVALID_ARGUMENT", `No such file in the workspace: ${file}`);
  return file;
}

export const voiceoverTools = [
  defineTool({
    name: "deviceFeatures",
    title: "Device features",
    category: "discovery",
    description: "Where the editor is open (android, browser or desktop) and what that device offers through its app: share (the Android share sheet), save (copy to the device's shared folders). Empty when no editor is open. checkLink also tries the link between the editor and the app, from the editor's page and from a page of another site, and reports which got through (only the editor should).",
    input: z.object({ checkLink: z.boolean().optional() }),
    readOnly: true,
    handler: async (a, ctx) => {
      if (!ctx.host.uiConnected) return { device: null, features: [] };
      const found = (await ctx.host.requestUi("deviceFeatures", {})) as { device: string; features: string[] };
      if (!a.checkLink) return found;
      return { ...found, link: ((await ctx.host.requestUi("checkDeviceLink", {})) as { result: { editor: boolean; other: boolean } }).result };
    },
  }),
  defineTool({
    name: "shareFile",
    title: "Share file",
    category: "export",
    description: "Open Android's share sheet with a file from the workspace, such as a finished export; the person picks the app. Needs the JamCut app for Android (deviceFeatures lists share).",
    input: z.object({ path: z.string() }),
    handler: async (a, ctx) => {
      await ctx.host.requestUi("shareFile", { path: workspaceFile(ctx, a.path) });
      return { ok: true };
    },
  }),
  defineTool({
    name: "saveToDevice",
    title: "Save to device",
    category: "export",
    description: "Copy a file from the workspace to the device's Movies, Music, Pictures or Downloads folder. Needs the JamCut app for Android (deviceFeatures lists save).",
    input: z.object({ path: z.string() }),
    handler: async (a, ctx) => ({ folder: ((await ctx.host.requestUi("saveToDevice", { path: workspaceFile(ctx, a.path) }, 900_000)) as { result: string }).result }),
  }),
  defineTool({
    name: "startVoiceoverRecording",
    title: "Start voiceover recording",
    category: "audio",
    description: "Start recording a voiceover in the desktop app (microphone), after a pre-roll countdown, from the playhead or `start`. The teleprompter scrolls while recording if it is open. Needs the desktop app open.",
    input: z.object({ start: z.number().min(0).optional(), preRollSeconds: z.number().int().min(0).max(10).optional() }),
    handler: async (a, ctx) => ({ ok: true, ...((await ctx.host.requestUi("startRecording", { start: a.start, preRollSeconds: a.preRollSeconds ?? 3 }, 20_000)) as Record<string, unknown>) }),
  }),
  defineTool({
    name: "stopVoiceoverRecording",
    title: "Stop voiceover recording",
    category: "audio",
    description: "Stop the voiceover recording; the take is imported and placed on a voiceover lane where recording started (one undo step).",
    input: z.object({}),
    handler: async (_a, ctx) => ({ ok: true, ...((await ctx.host.requestUi("stopRecording", {}, 60_000)) as Record<string, unknown>) }),
  }),
  defineTool({
    name: "getSettings",
    title: "Get settings",
    category: "project",
    description: "App settings: shortcut map and its keys by action (shortcuts), default caption style, silence and padding defaults, Whisper language, and which optional features this computer supports (features: transcription, speech, vision).",
    input: z.object({}),
    readOnly: true,
    handler: async (_a, ctx) => {
      const s = ctx.host.settings;
      const features = {
        // whisper.cpp when installed, else Whisper base as ONNX (comes with the app).
        transcription: true,
        speech: await speechAvailable(),
        vision: visionAvailable(),
      };
      return { shortcutMap: s.shortcutMap, shortcuts: shortcutKeys(s.shortcutMap, s.shortcutChanges), defaultCaptionStyle: s.defaultCaptionStyle, minSilenceSeconds: s.minSilenceSeconds, cutPaddingSeconds: s.cutPaddingSeconds, language: s.language, workspace: ctx.host.paths.root, features };
    },
  }),
  defineTool({
    name: "updateSettings",
    title: "Update settings",
    category: "project",
    description: "Change app settings: shortcutMap (edits, capcut, premiere, finalcut, resolve), defaultCaptionStyle, minSilenceSeconds, cutPaddingSeconds, language.",
    input: z.object({
      shortcutMap: z.enum(["edits", "capcut", "premiere", "finalcut", "resolve"]).optional(),
      defaultCaptionStyle: z.string().optional(),
      minSilenceSeconds: z.number().min(0.05).max(5).optional(),
      cutPaddingSeconds: z.number().min(0).max(1).optional(),
      language: z.string().optional(),
    }),
    handler: (a, ctx) => {
      const patch = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
      const s = ctx.host.updateSettings(patch);
      return { ok: true, shortcutMap: s.shortcutMap, defaultCaptionStyle: s.defaultCaptionStyle };
    },
  }),
  defineTool({
    name: "setShortcut",
    title: "Set a keyboard shortcut",
    category: "project",
    description: "Put an action on another key in the current shortcut layout. Keys are written like \"Meta+Shift+z\" (Meta is Ctrl, or Cmd on a Mac), \"Alt+g\", \"s\", \"Space\" or \"ArrowLeft\"; an empty key leaves the action without one. Fails when the browser or system keeps the key for itself, and when another action has it, unless replace is true (that action is then left without a key).",
    input: z.object({ action: z.enum(ACTIONS), key: z.string().max(40), replace: z.boolean().optional() }),
    handler: (a, ctx) => {
      const { shortcutMap: map, shortcutChanges: changes } = ctx.host.settings;
      const problem = a.key ? shortcutProblem(map, changes, a.action, a.key) : null;
      if (problem?.kind === "invalid") throw new EditError("INVALID_ARGUMENT", `"${a.key}" is not a key this can use`);
      if (problem?.kind === "reserved") throw new EditError("INVALID_ARGUMENT", `The system or the editor already uses ${a.key}`);
      if (problem?.kind === "taken" && !a.replace) throw new EditError("INVALID_ARGUMENT", `${a.key} is already used for "${ACTION_GROUPS.flatMap((g) => g.actions).find(([id]) => id === problem.by)![1]}" (${problem.by})`, { takenBy: problem.by });
      const s = ctx.host.updateSettings({ shortcutChanges: changeShortcut(map, changes, a.action, a.key) });
      return { ok: true, shortcutMap: map, shortcuts: shortcutKeys(map, s.shortcutChanges) };
    },
  }),
  defineTool({
    name: "resetShortcuts",
    title: "Reset keyboard shortcuts",
    category: "project",
    description: "Put one action, or every action when none is named, back on the keys of the current shortcut layout.",
    input: z.object({ action: z.enum(ACTIONS).optional() }),
    handler: (a, ctx) => {
      const { shortcutMap: map, shortcutChanges: changes } = ctx.host.settings;
      const s = ctx.host.updateSettings({ shortcutChanges: resetShortcut(map, changes, a.action) });
      return { ok: true, shortcutMap: map, shortcuts: shortcutKeys(map, s.shortcutChanges) };
    },
  }),
];
